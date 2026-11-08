/**
 * The delivery outbox: a business effect is written in the same transaction as
 * the state change that caused it, then delivered later by a replayer. Because
 * one row is unique per (kind, reference), a crash between "run completed" and
 * "reward paid" leaves exactly one pending row, and replay pays it once.
 *
 * 投递 outbox：业务效果与引发它的状态变更写在同一事务里，随后由重放器投递。因为一行按 (kind, reference) 唯一，
 * "运行完成"与"奖励发放"之间崩溃只会留下恰好一条待投递行，重放只付一次。
 *
 * @module @veren/game-kernel/outbox
 */

import { randomUUID } from 'node:crypto'
import type { DataSource, EntityManager } from '@veren/orm'
import { OutboxSchema, type OutboxEntity } from './entities.ts'
import type { OutboxRow } from './types.ts'

/** Map one outbox row onto the public shape. 把 outbox 行映射为公开形状。 */
function toOutbox(row: OutboxEntity): OutboxRow {
  return {
    id: row.id, kind: row.kind, reference: row.reference,
    payload: parsePayload(row.payload_json), status: row.status as OutboxRow['status'],
    attempts: Number(row.attempts), lastError: row.last_error,
    createTime: Number(row.create_time), updateTime: Number(row.update_time),
  }
}

/** Parse one payload, tolerating a legacy empty value. 解析载荷，容忍历史空值。 */
function parsePayload(text: string): Readonly<Record<string, string>> {
  if (text.trim() === '') return {}
  try {
    const parsed: unknown = JSON.parse(text)
    if (typeof parsed !== 'object' || parsed === null) return {}
    const result: Record<string, string> = {}
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) result[key] = String(value)
    return result
  } catch {
    return {}
  }
}

/** The outbox over one kernel data source. 建在一个内核数据源上的 outbox。 */
export class OutboxBook {
  /**
   * @param source - the kernel data source that carries the outbox table.
   * @param now - the clock, injectable for tests.
   * @param newId - the id factory, injectable for tests.
   */
  constructor(
    readonly source: DataSource,
    readonly now: () => number = Date.now,
    readonly newId: (prefix: string) => string = prefix => `${prefix}_${randomUUID()}`,
  ) {}

  /**
   * Write one pending delivery inside the caller's transaction; a repeated
   * (kind, reference) keeps the first row.
   * @param manager - the transaction that also moves the run or goal.
   * @param kind - the effect kind, e.g. `character.settle`.
   * @param reference - the business reference, e.g. the run id.
   * @param payload - the machine-readable facts the replay needs.
   * @returns the row that now exists.
   */
  async enqueue(
    manager: EntityManager, kind: string, reference: string, payload: Readonly<Record<string, string>>,
  ): Promise<OutboxRow> {
    const repo = manager.getRepository(OutboxSchema)
    const existing = await repo.findOneBy({ kind, reference })
    if (existing !== undefined) return toOutbox(existing)
    const now = this.now()
    const row: OutboxEntity = {
      id: this.newId('outbox'), kind, reference, payload_json: JSON.stringify(payload),
      status: 'pending', attempts: 0, last_error: '', create_time: now, update_time: now,
    }
    await repo.save(row)
    return toOutbox(row)
  }

  /** List every pending delivery, oldest first. 列出全部待投递效果，早的在前。 */
  async pending(): Promise<readonly OutboxRow[]> {
    const rows = await this.source.manager.getRepository(OutboxSchema).findBy({ status: 'pending' })
    return rows.map(toOutbox).sort((left, right) => left.createTime - right.createTime)
  }

  /**
   * Cancel every pending delivery for one reference inside the caller's transaction,
   * so a player stop and the terminal run state commit together and replay never
   * delivers the effect. A already-delivered row is never touched.
   * 在调用方事务内取消某个引用的全部待投递行，使玩家停止与运行终态一起提交，重放绝不投递该效果。
   * 已投递的行绝不被改动。
   * @param manager - the transaction that also stops the run.
   * @param reference - the business reference, e.g. the run id.
   * @param reason - why the deliveries were cancelled.
   * @returns how many rows this call cancelled.
   */
  async cancelWithin(manager: EntityManager, reference: string, reason: string): Promise<number> {
    const update = await manager.update(OutboxSchema, { reference, status: 'pending' }, {
      status: 'cancelled', last_error: reason, update_time: this.now(),
    })
    return update.affected ?? 0
  }

  /** List every delivery for one reference; used by tests and diagnostics. 列出某个引用的全部投递。 */
  async of(reference: string): Promise<readonly OutboxRow[]> {
    const rows = await this.source.manager.getRepository(OutboxSchema).findBy({ reference })
    return rows.map(toOutbox)
  }

  /** Mark one delivery as delivered. 把一条投递标记为已投递。 */
  async markDelivered(id: string): Promise<void> {
    await this.patch(id, 'delivered', '')
  }

  /** Record one failed delivery attempt and keep the row pending. 记录一次投递失败并保持待投递。 */
  async markFailed(id: string, reason: string): Promise<void> {
    const row = await this.source.manager.getRepository(OutboxSchema).findOneBy({ id })
    if (row === undefined) return
    await this.source.manager.getRepository(OutboxSchema).save({
      ...row, attempts: Number(row.attempts) + 1, last_error: reason, update_time: this.now(),
    })
  }

  /** Mark one delivery as permanently failed, so replay stops retrying it. 标记为永久失败，重放不再重试。 */
  async markAbandoned(id: string, reason: string): Promise<void> {
    const row = await this.source.manager.getRepository(OutboxSchema).findOneBy({ id })
    if (row === undefined) return
    await this.source.manager.getRepository(OutboxSchema).save({
      ...row, status: 'failed', attempts: Number(row.attempts) + 1, last_error: reason, update_time: this.now(),
    })
  }

  /** Write one status change. 写入一个状态变更。 */
  private async patch(id: string, status: OutboxRow['status'], lastError: string): Promise<void> {
    const repo = this.source.manager.getRepository(OutboxSchema)
    const row = await repo.findOneBy({ id })
    if (row === undefined) return
    await repo.save({ ...row, status, last_error: lastError, update_time: this.now() })
  }
}
