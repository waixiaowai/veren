/**
 * Atomic character writes: every payment and state change of one business action
 * commits inside a single transaction on the character database.
 * The transaction manager is handed to the wallet, so a payment that commits and a
 * delivery that fails roll back together instead of leaving half a trade behind.
 * A transient SQLite lock conflict is retried with the whole transaction, so two
 * independent connections racing for the same row still end with one winner.
 *
 * 原子角色写入：一个业务动作里的支付、库存与状态变更都在角色数据库的同一事务内提交。事务管理器交给钱包，
 * 因此提交成功的付款与失败的交付会一起回滚，不会留下半笔交易。瞬时 SQLite 锁冲突会整事务重试，
 * 因此两个独立连接争抢同一行时仍然只有一个赢家。
 *
 * @module @veren/game-character/tx
 */

import { AsyncLocalStorage } from 'node:async_hooks'
import type { DataSource, EntityManager } from '@veren/orm'
import { fingerprintOf, stableMap } from '@veren/game-domain'
import { stateWithin, type CharacterView } from './state-actions.ts'
import { WriteJournal, type JournalRow } from './journal.ts'
import type { GameWallet, WalletView } from './wallet.ts'
import type { IdentityBook } from './identity.ts'
import { refuse } from './errors.ts'
import { isRetryableLockError, retryOnLock } from './retry-policy.ts'

/** The outcome of one atomic action: whether it applied, and the stored result. 一次原子动作的结果：是否生效与已存结果。 */
export interface AtomicResult<T> {
  readonly applied: boolean
  readonly value: T
}

/** What one atomic action is keyed by. 一次原子动作的键。 */
export interface AtomicKey {
  /** The caller's idempotency key; empty means "no replay protection". 调用方幂等键；为空表示不做重放保护。 */
  readonly businessKey: string
  /** The operation name, part of the fingerprint. 操作名，是指纹的一部分。 */
  readonly kind: string
  /** Every other input of the request, part of the fingerprint. 请求的其余输入，是指纹的一部分。 */
  readonly parts: readonly string[]
  /** The authenticated subject owning the key; omitted keeps the shared legacy scope. 拥有该键的认证主体；省略则用共享的历史作用域。 */
  readonly scope?: string
}

/** Build the full request fingerprint a journal key is bound to. 构造日志键所绑定的完整请求指纹。 */
export function fingerprintOfRequest(key: AtomicKey): string {
  return fingerprintOf([key.kind, ...key.parts])
}

/** Whether a failed insert lost the race for one journal key. 判断失败的插入是否在同一条日志键上输掉竞争。 */
function isJournalRace(error: Error): boolean {
  return /UNIQUE constraint failed: game_write_journal/i.test(error.message)
}

/** The atomic writer over one character data source. 建在角色数据源上的原子写入器。 */
export class AtomicWriter {
  /** The async context marking one running write, so a nested attempt fails loud instead of deadlocking. 标记正在运行写入的异步上下文，使嵌套尝试明确失败而不是死锁。 */
  private readonly inside = new AsyncLocalStorage<boolean>()
  /** The tail of the write queue that keeps BEGIN from nesting on one connection. 保持 BEGIN 不在单条连接上嵌套的写入队列尾部。 */
  private writeTail: Promise<void> = Promise.resolve()

  /** The journal over the same connection. 同一连接上的写入日志。 */
  readonly journal: WriteJournal

  /**
   * @param source - the data source whose transactions wrap every business action.
   * @param wallet - the wallet that must join the same transaction.
   * @param now - the clock, injectable for tests.
   * @param identity - the host identity reader every action shares. 每个动作共享的宿主身份读取器。
   */
  constructor(
    readonly source: DataSource, readonly wallet: GameWallet, readonly now: () => number = Date.now,
    readonly identity?: IdentityBook,
  ) {
    this.journal = new WriteJournal(source, now)
  }

  /** The public character state of one person, with identity filled from the host. 某角色的公开状态，身份从宿主填充。 */
  async stateOf(personId: string): Promise<CharacterView> {
    return await stateWithin(this.source.manager, personId, this.identity)
  }
  /**
   * Run one business action atomically and replay its stored outcome on a retry.
   * @param key - the idempotency key, kind and request parts.
   * @param action - the work, which receives the transaction manager.
   * @returns whether this call applied the action, and the value.
   */
  async run<T>(key: AtomicKey, action: (manager: EntityManager) => Promise<T>): Promise<AtomicResult<T>> {
    if (this.inside.getStore() === true) {
      throw refuse('GAME_CONFLICT', 'a character write cannot nest another character write', { reason: 'nested-write' })
    }
    return await this.serialize(async () => await this.inside.run(true, async () => {
      if (key.businessKey === '') {
        const value = await this.source.manager.transaction(action)
        return { applied: true, value }
      }
      const fingerprint = fingerprintOfRequest(key)
      return await this.runJournaled(key, key.scope ?? '', fingerprint, action)
    }))
  }

  /** Run one write after the previous one settled; the single SQLite connection cannot nest BEGIN. 在上一次写入结束后运行本次写入；单条 SQLite 连接不能嵌套 BEGIN。 */
  private async serialize<T>(task: () => Promise<T>): Promise<T> {
    const previous = this.writeTail
    let release: () => void = () => {}
    this.writeTail = new Promise<void>(resolve => { release = resolve })
    await previous
    try {
      return await task()
    } finally {
      release()
    }
  }

  /** Run the journaled action through the shared lock-retry policy. 通过共享的锁重试策略执行带日志的动作。 */
  private async runJournaled<T>(
    key: AtomicKey, scope: string, fingerprint: string, action: (manager: EntityManager) => Promise<T>,
  ): Promise<AtomicResult<T>> {
    try {
      return await retryOnLock(async () => await this.attempt(key, scope, fingerprint, action))
    } catch (error) {
      if (!(error instanceof Error)) throw error
      if (!isRetryableLockError(error)) return await this.afterFailure(key, scope, fingerprint, error)
      throw refuse('GAME_CONFLICT', `write ${key.businessKey} kept conflicting with another writer`, {
        businessKey: key.businessKey, reason: error.message,
      })
    }
  }

  /** A non-lock failure may still have lost a same-key race; replay the winner instead of failing. 非锁失败可能输掉同键竞争；改为重放赢家结果而不是失败。 */
  private async afterFailure<T>(
    key: AtomicKey, scope: string, fingerprint: string, error: Error,
  ): Promise<AtomicResult<T>> {
    const replay = await this.journal.lookup(key.businessKey, fingerprint, scope)
    if (replay !== undefined) return { applied: false, value: JSON.parse(replay.resultJson) as T }
    if (isJournalRace(error)) {
      throw refuse('GAME_CONFLICT', `another writer still holds key ${key.businessKey}`, { businessKey: key.businessKey })
    }
    throw error
  }

  /** One attempt: replay a finished outcome or reserve, act and finish in one transaction. 一次尝试：重放已完成结果，或在同一事务内预留、执行、完成。 */
  private async attempt<T>(
    key: AtomicKey, scope: string, fingerprint: string, action: (manager: EntityManager) => Promise<T>,
  ): Promise<AtomicResult<T>> {
    const replay = await this.journal.lookup(key.businessKey, fingerprint, scope)
    if (replay !== undefined) return { applied: false, value: JSON.parse(replay.resultJson) as T }
    const value = await this.source.manager.transaction(async manager => {
      await this.journal.reserve(manager, key.businessKey, fingerprint, key.kind, scope)
      const applied = await action(manager)
      await this.journal.finish(manager, key.businessKey, JSON.stringify(applied), scope)
      return applied
    })
    return { applied: true, value }
  }

  /**
   * Move VC inside the caller's transaction. A repeat of the same business key
   * inside a different transaction is refused here, because the wallet's unique
   * key already belongs to the committed transfer.
   * @param manager - the transaction the payment must join.
   * @param from - the payer.
   * @param to - the payee.
   * @param amount - the amount in VC.
   * @param businessKey - the transfer's own idempotency key.
   * @param referenceId - the business reference.
   * @returns the payee's balance.
   */
  async payWithin(
    manager: EntityManager, from: string, to: string, amount: number, businessKey: string, referenceId: string,
  ): Promise<WalletView> {
    return await this.wallet.transferWithin(manager, { from, to, amount, businessKey, referenceId, kind: 'pay' })
  }

  /** Read one finished journal row, used by diagnostics and tests. 读取一行已完成日志，供诊断与测试使用。 */
  async completed(businessKey: string, scope = ''): Promise<JournalRow | undefined> {
    return await this.journal.lookup(businessKey, fingerprintOf([businessKey]), scope)
  }

  /** Describe the key parts of a mapped request for diagnostics. 为诊断描述请求键值。 */
  static mapParts(map: Readonly<Record<string, string | number>>): readonly string[] {
    return stableMap(map)
  }
}
