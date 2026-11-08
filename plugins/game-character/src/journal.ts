/**
 * The write journal: one durable row per accepted write request, keyed by
 * (scope, business key), where `scope` names the authenticated subject. It binds
 * the key to a full request fingerprint, so a retry of the same request replays the
 * stored outcome while a different request reusing the key is refused — and one
 * person's key can no longer be squatted by another person's request. A row left
 * unfinished by a crash is recoverable: the caller sees `GAME_CONFLICT` and the next
 * run of the same key resumes.
 *
 * 写入日志：每个被接受的写请求一行，按（作用域，业务键）索引，`scope` 标识认证主体。它把键绑定到完整请求指纹，
 * 因此同一请求的重试会重放已存结果，而复用该键的不同请求会被拒绝——某个人的键也不会再被别人的请求抢占。
 * 崩溃留下的未完成行可恢复：调用方看到 `GAME_CONFLICT`，同键的下一次执行会继续。
 *
 * @module @veren/game-character/journal
 */

import { randomUUID } from 'node:crypto'
import type { DataSource, EntityManager, Repository } from '@veren/orm'
import { JournalSchema, type JournalEntity } from './entities.ts'
import { refuse } from './errors.ts'

/** The status of one journaled request. 一条已记录请求的状态。 */
export type JournalStatus = 'pending' | 'done'

/** One journal row as callers read it. 调用方读到的一行日志。 */
export interface JournalRow {
  readonly id: string
  /** The authenticated subject that owns the key; '' is the shared legacy scope. 拥有该键的认证主体；'' 为共享的历史作用域。 */
  readonly scope: string
  readonly businessKey: string
  readonly fingerprint: string
  readonly kind: string
  readonly status: JournalStatus
  readonly resultJson: string
}

/** Map one row onto the public shape. 把行映射为公开形状。 */
function toJournal(row: JournalEntity): JournalRow {
  return {
    id: row.id, scope: row.scope, businessKey: row.business_key, fingerprint: row.fingerprint,
    kind: row.kind, status: row.status as JournalStatus, resultJson: row.result_json,
  }
}

/** Refuse a key that another full request already claimed. 拒绝已被另一个完整请求占用的键。 */
function mismatch(businessKey: string, scope: string, expected: string, received: string): Error {
  return refuse('GAME_IDEMPOTENCY_MISMATCH', `key ${businessKey} was already used for a different request`, {
    businessKey, scope, expected, received,
  })
}

/** The journal over one character data source. 建在角色数据源上的写入日志。 */
export class WriteJournal {
  /**
   * @param source - the data source carrying the journal table.
   * @param now - the clock, injectable for tests.
   * @param newId - the id factory, injectable for tests.
   */
  constructor(
    readonly source: DataSource,
    readonly now: () => number = Date.now,
    readonly newId: (prefix: string) => string = prefix => `${prefix}_${randomUUID()}`,
  ) {}

  /** The journal repository outside a transaction. 事务外的日志仓储。 */
  private repo(): Repository<JournalEntity> {
    return this.source.manager.getRepository(JournalSchema)
  }

  /**
   * Read the journal row for one key, refusing a key reused by a different request.
   * @param businessKey - the caller's idempotency key.
   * @param fingerprint - the full request fingerprint.
   * @param scope - the authenticated subject the key belongs to.
   * @returns the finished row to replay, or undefined when the key is new or pending.
   */
  async lookup(businessKey: string, fingerprint: string, scope = ''): Promise<JournalRow | undefined> {
    const row = await this.repo().findOneBy({ scope, business_key: businessKey })
    if (row === undefined) return undefined
    if (row.fingerprint !== fingerprint) throw mismatch(businessKey, scope, row.fingerprint, fingerprint)
    if (row.status !== 'done') {
      throw refuse('GAME_CONFLICT', `key ${businessKey} is still in progress from an interrupted attempt`, { businessKey, scope })
    }
    return toJournal(row)
  }

  /**
   * Reserve one key inside the caller's transaction, or take over a pending row.
   * @param manager - the transaction that also moves the business rows.
   * @param businessKey - the caller's idempotency key.
   * @param fingerprint - the full request fingerprint.
   * @param kind - the business operation name.
   * @param scope - the authenticated subject the key belongs to.
   * @returns the reserved row.
   */
  async reserve(
    manager: EntityManager, businessKey: string, fingerprint: string, kind: string, scope = '',
  ): Promise<JournalRow> {
    const repo = manager.getRepository(JournalSchema)
    const existing = await repo.findOneBy({ scope, business_key: businessKey })
    if (existing === undefined) return await this.insertNew(repo, businessKey, fingerprint, kind, scope)
    return await this.takeOver(repo, existing, businessKey, scope, fingerprint)
  }

  /** Insert a fresh reservation; a concurrent winner makes this row conflict instead of overwrite. 插入新预留；并发赢家会让本行冲突而非覆盖。 */
  private async insertNew(
    repo: Repository<JournalEntity>, businessKey: string, fingerprint: string, kind: string, scope: string,
  ): Promise<JournalRow> {
    const now = this.now()
    const row: JournalEntity = {
      id: this.newId('journal'), scope, business_key: businessKey, fingerprint, kind,
      status: 'pending', result_json: '', create_time: now, update_time: now,
    }
    await repo.insert({ ...row })
    return toJournal(row)
  }

  /** Take over the pending row of the same full request with a conditional update. 用条件更新接管同一完整请求的未完成行。 */
  private async takeOver(
    repo: Repository<JournalEntity>, existing: JournalEntity, businessKey: string, scope: string, fingerprint: string,
  ): Promise<JournalRow> {
    if (existing.fingerprint !== fingerprint) throw mismatch(businessKey, scope, existing.fingerprint, fingerprint)
    const result = await repo.update({ id: existing.id, fingerprint }, { status: 'pending', update_time: this.now() })
    if ((result.affected ?? 0) === 0) {
      throw refuse('GAME_CONFLICT', `key ${businessKey} changed while it was being resumed`, { businessKey, scope })
    }
    return toJournal({ ...existing, status: 'pending', update_time: this.now() })
  }

  /** Mark one reservation as finished with its serialized outcome. 把一次预留标记为完成并记录序列化结果。 */
  async finish(manager: EntityManager, businessKey: string, resultJson: string, scope = ''): Promise<void> {
    const repo = manager.getRepository(JournalSchema)
    const result = await repo.update(
      { scope, business_key: businessKey, status: 'pending' },
      { status: 'done', result_json: resultJson, update_time: this.now() },
    )
    if ((result.affected ?? 0) > 0) return
    const row = await repo.findOneBy({ scope, business_key: businessKey })
    if (row === undefined) throw refuse('GAME_NOT_FOUND', `no journal row for ${businessKey}`, { businessKey, scope })
    throw refuse('GAME_CONFLICT', `key ${businessKey} was not pending when it finished`, { businessKey, scope })
  }

  /**
   * List every pending reservation, used by the recovery path.
   * @param scope - the subject to recover, or undefined for every subject.
   */
  async pending(scope?: string): Promise<readonly JournalRow[]> {
    const repo = this.repo()
    const rows = scope === undefined ? await repo.findBy({ status: 'pending' }) : await repo.findBy({ status: 'pending', scope })
    return rows.map(toJournal).sort((left, right) => left.businessKey.localeCompare(right.businessKey))
  }
}
