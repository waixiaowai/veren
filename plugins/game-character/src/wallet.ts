/**
 * The game wallet: non-negative integer balances, balanced double-entry
 * transactions and one unique business key per transaction, so a retried reward
 * or purchase can never pay twice. Every balance write is a version-guarded
 * conditional update, so two independent connections racing on one account end
 * with exactly one applied movement and the other re-reads or is refused.
 *
 * The rules come from `@veren/economy-domain`: amounts are validated integers,
 * balances never go below zero, and every transaction's debits equal its credits.
 *
 * 游戏钱包：非负整数余额、平衡的复式交易、每笔交易一个唯一业务键，因此重试的奖励或购买绝不会付两次。
 * 每次余额写入都是带版本守卫的条件更新，因此两个独立连接争抢同一账户时，恰好一次变动生效，另一次重读或被拒绝。
 *
 * 规则来自 `@veren/economy-domain`：金额是校验过的整数、余额永不为负、每笔交易借贷相等。
 *
 * @module @veren/game-character/wallet
 */

import { randomUUID } from 'node:crypto'
import type { DataSource, EntityManager } from '@veren/orm'
import { assertAmount, assertBalances, transactionBalanced, type EntryLeg } from '@veren/economy-domain'
import {
  WalletAccountSchema, WalletEntrySchema, WalletTransactionSchema,
  type WalletAccountEntity,
} from './entities.ts'
import { refuse } from './errors.ts'
import { isRetryableLockError, retryOnLock } from './retry-policy.ts'

/** How many times a balance write re-reads and retries after losing the CAS race. 余额写入输掉 CAS 竞争后重读重试的次数。 */
const BALANCE_RETRIES = 5

/** The system accounts every deployment owns. 每个部署都有的系统账户。 */
export const SYSTEM_ACCOUNTS = {
  /** Where new VC enters circulation. 新 VC 进入流通的账户。 */
  issuance: 'system:issuance',
  /** The reward pool quests pay from. 委托报酬的奖励池。 */
  treasury: 'system:treasury',
  /** Where fees and consumed value leave circulation. 费用与消耗离开流通的账户。 */
  recycle: 'system:recycle',
  /** The pass-through account plugin sales use: buyer pays in, author is paid out. 插件销售使用的过路账户：买方付入、作者被付出。 */
  plugins: 'system:plugins',
} as const

/** One wallet movement request. 一次钱包变动请求。 */
export interface WalletTransfer {
  /** Idempotency key; a repeat returns the first transaction. 幂等键；重复返回第一笔交易。 */
  readonly businessKey: string
  readonly kind: string
  readonly referenceId: string
  readonly amount: number
  readonly from: string
  readonly to: string
}

/** One public wallet view. 一个公开钱包视图。 */
export interface WalletView {
  readonly ownerId: string
  readonly available: number
}

/** The wallet over one data source. 建在一个数据源上的钱包。 */
export class GameWallet {
  /**
   * @param source - the data source carrying the wallet tables.
   * @param now - the clock, injectable for tests.
   * @param newId - the id factory, injectable for tests.
   */
  constructor(
    readonly source: DataSource,
    readonly now: () => number = Date.now,
    readonly newId: (prefix: string) => string = prefix => `${prefix}_${randomUUID()}`,
  ) {}

  /** Ensure one account exists and return its balance. 确保账户存在并返回余额。 */
  async ensure(ownerId: string): Promise<WalletAccountEntity> {
    if (ownerId.trim() === '') throw new Error('a wallet needs an owner id')
    const repo = this.source.manager.getRepository(WalletAccountSchema)
    const existing = await repo.findOneBy({ id: ownerId })
    if (existing !== undefined) return existing
    const row: WalletAccountEntity = { id: ownerId, available: 0, version: 0 }
    try {
      await repo.insert({ ...row })
      return row
    } catch (error) {
      // A concurrent reader may have created the row first; read it back instead of failing.
      // 并发的读取者可能先建好该行；改为读回而不是让读取失败。
      const raced = await repo.findOneBy({ id: ownerId })
      if (raced === undefined) throw error
      return raced
    }
  }

  /** Read one balance, zero when the account is new. 读一个余额；新账户为零。 */
  async balanceOf(ownerId: string): Promise<WalletView> {
    const row = await this.ensure(ownerId)
    return { ownerId, available: Number(row.available) }
  }

  /** Issue new VC to one account from the issuance account, idempotently. 从发行账户向一个账户发行新 VC（幂等）。 */
  async issue(ownerId: string, amount: number, businessKey: string, referenceId = ''): Promise<WalletView> {
    return await this.transfer({
      businessKey, kind: 'issue', referenceId, amount,
      from: SYSTEM_ACCOUNTS.issuance, to: ownerId,
    })
  }

  /** Move VC between two accounts, idempotently. 在两个账户间移动 VC（幂等）。 */
  async pay(from: string, to: string, amount: number, businessKey: string, referenceId = ''): Promise<WalletView> {
    return await this.transfer({ businessKey, kind: 'pay', referenceId, amount, from, to })
  }

  /** Recycle VC out of circulation into the recycle account. 把 VC 从流通回收到回收账户。 */
  async recycle(from: string, amount: number, businessKey: string, referenceId = ''): Promise<WalletView> {
    return await this.transfer({
      businessKey, kind: 'recycle', referenceId, amount, from, to: SYSTEM_ACCOUNTS.recycle,
    })
  }

  /**
   * Pay only when the business key is new; repeat calls return `applied: false`.
   * @param from - the payer.
   * @param to - the payee.
   * @param amount - the amount.
   * @param businessKey - the idempotency key.
   * @param referenceId - the business reference.
   * @returns whether this call applied the payment, and the payee's balance.
   */
  async payOnce(
    from: string, to: string, amount: number, businessKey: string, referenceId = '',
  ): Promise<{ readonly applied: boolean; readonly view: WalletView }> {
    const existing = await this.source.manager.getRepository(WalletTransactionSchema).findOneBy({ business_key: businessKey })
    if (existing !== undefined) return { applied: false, view: await this.balanceOf(to) }
    return { applied: true, view: await this.pay(from, to, amount, businessKey, referenceId) }
  }

  /** Read recent entries of one account. 读一个账户的最近分录。 */
  async history(ownerId: string, limit = 20): Promise<readonly { readonly businessKey: string; readonly amount: number; readonly direction: string }[]> {
    const entries = await this.source.manager.getRepository(WalletEntrySchema).findBy({ account_id: ownerId })
    const transactions = await this.source.manager.getRepository(WalletTransactionSchema).find()
    const byId = new Map(transactions.map(row => [row.id, row.business_key]))
    return entries
      .sort((left, right) => Number(right.create_time) - Number(left.create_time))
      .slice(0, limit)
      .map(row => ({
        businessKey: byId.get(row.transaction_id) ?? '',
        amount: Number(row.amount), direction: row.direction,
      }))
  }

  /**
   * Apply one balanced transfer inside a transaction, reusing an existing
   * transaction when the business key was already applied.
   * @param transfer - the requested movement.
   * @returns the receiving account's balance.
   */
  private async transfer(transfer: WalletTransfer): Promise<WalletView> {
    this.assertTransfer(transfer)
    try {
      return await retryOnLock(async () => await this.attemptTransfer(transfer))
    } catch (error) {
      if (error instanceof Error && isRetryableLockError(error)) {
        throw refuse('GAME_CONFLICT', `transfer ${transfer.businessKey} kept conflicting with another writer`, {
          businessKey: transfer.businessKey, reason: error.message,
        })
      }
      throw error
    }
  }

  /** One standalone transfer attempt inside its own transaction. 一次独立转账尝试，位于自己的事务内。 */
  private async attemptTransfer(transfer: WalletTransfer): Promise<WalletView> {
    return await this.source.manager.transaction(async manager => {
      const existing = await manager.getRepository(WalletTransactionSchema).findOneBy({ business_key: transfer.businessKey })
      if (existing !== undefined) return await this.balanceIn(manager, transfer.to)
      return await this.applyTransfer(manager, transfer)
    })
  }

  /** Refuse a malformed movement before opening a transaction. 开事务前拒绝畸形变动。 */
  private assertTransfer(transfer: WalletTransfer): void {
    if (transfer.from === transfer.to) throw new Error('a transfer needs two different accounts')
    assertAmount(transfer.amount, 'wallet.amount')
    if (transfer.amount <= 0) throw new Error('a transfer must move a positive amount')
  }

  /**
   * Apply a balanced transfer inside a caller's transaction, so the payment and
   * the business rows it pays for commit or roll back together. A business key
   * already used by a committed transfer is refused here rather than silently
   * skipped: the unique key belongs to that other transfer.
   * @param manager - the transaction the transfer must join.
   * @param transfer - the requested movement.
   * @returns the receiving account's balance.
   */
  async transferWithin(manager: EntityManager, transfer: WalletTransfer): Promise<WalletView> {
    this.assertTransfer(transfer)
    const existing = await manager.getRepository(WalletTransactionSchema).findOneBy({ business_key: transfer.businessKey })
    if (existing !== undefined) {
      throw new Error(`business key ${transfer.businessKey} was already used by transaction ${existing.id}`)
    }
    return await this.applyTransfer(manager, transfer)
  }

  /** Read one account balance inside a transaction. 在事务内读一个账户余额。 */
  private async balanceIn(manager: EntityManager, ownerId: string): Promise<WalletView> {
    const row = await manager.getRepository(WalletAccountSchema).findOneBy({ id: ownerId })
    return { ownerId, available: row === undefined ? 0 : Number(row.available) }
  }

  /** Apply the two-sided transfer and append its entries. 应用双边转账并追加分录。 */
  private async applyTransfer(manager: EntityManager, transfer: WalletTransfer): Promise<WalletView> {
    const legs: EntryLeg[] = [
      { direction: 'debit', amount: transfer.amount },
      { direction: 'credit', amount: transfer.amount },
    ]
    if (!transactionBalanced(legs)) throw new Error('unbalanced transfer')
    const mint = transfer.from === SYSTEM_ACCOUNTS.issuance
    await this.moveBalance(manager, transfer.from, -transfer.amount, mint)
    const available = await this.moveBalance(manager, transfer.to, transfer.amount, true)
    await this.recordTransaction(manager, transfer, this.now())
    return { ownerId: transfer.to, available }
  }

  /**
   * Move one account by a signed delta with a version-guarded conditional update.
   * The non-negative check runs inside the transaction against the latest balance;
   * a lost CAS race re-reads and retries, then fails as a conflict.
   * 以带版本守卫的条件更新移动一个账户的带符号增量。非负检查在事务内基于最新余额进行；
   * 输掉 CAS 竞争会重读重试，最终以冲突失败。
   */
  private async moveBalance(manager: EntityManager, ownerId: string, delta: number, allowNegative: boolean): Promise<number> {
    const repo = manager.getRepository(WalletAccountSchema)
    for (let attempt = 0; attempt < BALANCE_RETRIES; attempt++) {
      const current = await this.accountIn(manager, ownerId)
      const available = Number(current.available)
      if (!allowNegative) this.assertFunded(available, -delta)
      const next = available + delta
      const updated = await repo.update(
        { id: ownerId, version: Number(current.version) },
        { available: next, version: Number(current.version) + 1 },
      )
      if ((updated.affected ?? 0) > 0) return next
    }
    throw refuse('GAME_CONFLICT', `balance of ${ownerId} kept changing under a concurrent write`, { ownerId })
  }

  /** Read one account inside a transaction, creating it with version 0 when new. 事务内读账户；新账户以版本 0 创建。 */
  private async accountIn(manager: EntityManager, ownerId: string): Promise<WalletAccountEntity> {
    const repo = manager.getRepository(WalletAccountSchema)
    const existing = await repo.findOneBy({ id: ownerId })
    if (existing !== undefined) return existing
    const row: WalletAccountEntity = { id: ownerId, available: 0, version: 0 }
    try {
      await repo.insert({ ...row })
      return row
    } catch (error) {
      // A concurrent creator may have won the row; read it back instead of failing.
      // 并发的创建者可能已抢先建行；改为读回该行而不是让转账失败。
      const raced = await repo.findOneBy({ id: ownerId })
      if (raced === undefined) throw error
      return raced
    }
  }

  /** Refuse an underfunded payment; issuance is the mint side and may go negative. 拒绝余额不足的支付；发行侧是铸造方，可为负。 */
  private assertFunded(available: number, amount: number): void {
    assertBalances({ available, held: 0 })
    if (available < amount) {
      throw refuse('GAME_INSUFFICIENT_FUNDS', `insufficient funds: ${String(available)} available, ${String(amount)} required`, {
        available: String(available), amount: String(amount),
      })
    }
  }

  /** Write the transaction row and its two entries. 写交易行与两条分录。 */
  private async recordTransaction(manager: EntityManager, transfer: WalletTransfer, now: number): Promise<void> {
    const transactionId = this.newId('wtx')
    await manager.getRepository(WalletTransactionSchema).save({
      id: transactionId, business_key: transfer.businessKey, kind: transfer.kind,
      reference_id: transfer.referenceId, create_time: now,
    })
    const sides = [
      { accountId: transfer.from, direction: 'debit' },
      { accountId: transfer.to, direction: 'credit' },
    ]
    for (const side of sides) {
      await manager.getRepository(WalletEntrySchema).save({
        id: this.newId('wentry'), transaction_id: transactionId, account_id: side.accountId,
        direction: side.direction, amount: transfer.amount, create_time: now,
      })
    }
  }
}
