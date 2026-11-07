/**
 * The game wallet: non-negative integer balances, balanced double-entry
 * transactions and one unique business key per transaction, so a retried reward
 * or purchase can never pay twice.
 *
 * The rules come from `@veren/economy-domain`: amounts are validated integers,
 * balances never go below zero, and every transaction's debits equal its credits.
 *
 * 游戏钱包：非负整数余额、平衡的复式交易、每笔交易一个唯一业务键，因此重试的奖励或购买绝不会付两次。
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

/** The system accounts every deployment owns. 每个部署都有的系统账户。 */
export const SYSTEM_ACCOUNTS = {
  /** Where new VC enters circulation. 新 VC 进入流通的账户。 */
  issuance: 'system:issuance',
  /** The reward pool quests pay from. 委托报酬的奖励池。 */
  treasury: 'system:treasury',
  /** Where fees and consumed value leave circulation. 费用与消耗离开流通的账户。 */
  recycle: 'system:recycle',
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
    const row: WalletAccountEntity = { id: ownerId, available: 0 }
    await repo.save(row)
    return row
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

  /** Read one account balance inside a transaction. 在事务内读一个账户余额。 */
  private async balanceIn(manager: EntityManager, ownerId: string): Promise<WalletView> {
    const row = await manager.getRepository(WalletAccountSchema).findOneBy({ id: ownerId })
    return { ownerId, available: row === undefined ? 0 : Number(row.available) }
  }

  /** Apply the two-sided transfer and append its entries. 应用双边转账并追加分录。 */
  private async applyTransfer(manager: EntityManager, transfer: WalletTransfer): Promise<WalletView> {
    const accounts = manager.getRepository(WalletAccountSchema)
    const from = await accounts.findOneBy({ id: transfer.from }) ?? { id: transfer.from, available: 0 }
    const to = await accounts.findOneBy({ id: transfer.to }) ?? { id: transfer.to, available: 0 }
    this.assertFunded(transfer, from)
    const legs: EntryLeg[] = [
      { direction: 'debit', amount: transfer.amount },
      { direction: 'credit', amount: transfer.amount },
    ]
    if (!transactionBalanced(legs)) throw new Error('unbalanced transfer')
    const now = this.now()
    await accounts.save({ ...from, available: Number(from.available) - transfer.amount })
    await accounts.save({ ...to, available: Number(to.available) + transfer.amount })
    await this.recordTransaction(manager, transfer, now)
    return { ownerId: transfer.to, available: Number(to.available) + transfer.amount }
  }

  /** Refuse an underfunded payment; issuance is the mint side and may go negative. 拒绝余额不足的支付；发行侧是铸造方，可为负。 */
  private assertFunded(transfer: WalletTransfer, from: { readonly available: number | string }): void {
    if (transfer.from === SYSTEM_ACCOUNTS.issuance) return
    assertBalances({ available: Number(from.available), held: 0 })
    if (Number(from.available) < transfer.amount) throw new Error('insufficient funds')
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
