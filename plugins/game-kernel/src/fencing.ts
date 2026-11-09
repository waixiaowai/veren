/**
 * Fenced run writes: every worker-facing mutation proves which attempt and session
 * it owns, and a terminal write additionally needs a live lease.
 *
 * Ownership stops a stale worker after a reclaim; the lease check is only on terminal
 * writes, because a run whose worker died still has to be verified and settled by the
 * pump once its lease lapses. Requiring a live lease for *every* write would deadlock
 * that takeover. Claiming lives here too: a reclaim is what makes an older attempt stale.
 *
 * 带围栏的运行写入：每个面向执行者的变更都证明自己拥有哪个尝试号与会话；终局写入还要求有效租约。
 *
 * 所有权在重领后挡住过期执行者；租约检查只加在终局写上，因为执行者已死但租约未过期时，运行仍需由泵在其租约失效后
 * 验收并结算。若要求**每次**写都持有效租约，这一接管会死锁。领取逻辑也在此：正是重领让旧尝试失效。
 *
 * @module @veren/game-kernel/fencing
 */

import type { DataSource } from '@veren/orm'
import { GoalSchema, RunEventSchema, RunSchema, type RunEntity } from './entities.ts'
import { transactionWithin } from './kernel-transactions.ts'
import type { OutboxBook } from './outbox.ts'
import { toRun } from './rows.ts'
import { KernelError, assertTransition, isTerminal } from './states.ts'
import type { Delivery } from './types.ts'
import { backoffUntil, type KernelConfig, type RunRow, type RunState } from './types.ts'

/**
 * The ownership proof a caller presents when it mutates one run: a reclaim makes an
 * older attempt stale, and a lapsed lease blocks a terminal write.
 * 调用方变更一次运行时出示的所有权证明：重领让旧尝试失效，租约过期挡住终局写入。
 */
export interface RunFence {
  /** The attempt the caller was granted; a reclaim makes it stale. 调用方被授予的尝试号；被重领后即失效。 */
  readonly attempt: number
  /** The session the caller owns; empty when the caller never reached one. 调用方拥有的会话；未拿到会话时为空。 */
  readonly sessionId: string
}

/**
 * The ownership proof a run currently grants.
 * @param run - the run as it is now.
 * @returns the fence a caller must present to move it.
 */
export function fenceOf(run: RunRow): RunFence {  return { attempt: run.attempt, sessionId: run.sessionId }
}

/**
 * Refuse a mutation whose attempt, session or lease no longer belongs to the caller.
 * @param row - the current persisted run.
 * @param fence - the ownership proof the caller holds.
 * @param now - the clock used to judge the lease.
 * @param requireLiveLease - whether a lapsed lease must refuse this mutation.
 */
function assertFence(row: RunEntity, fence: RunFence, now: number, requireLiveLease: boolean): void {
  if (Number(row.attempt) !== fence.attempt) {
    throw new KernelError(
      'GAME_FENCE_STALE',
      `run ${row.id} is at attempt ${String(row.attempt)}; attempt ${String(fence.attempt)} no longer owns it`,
    )
  }
  if (fence.sessionId !== '' && row.session_id !== '' && row.session_id !== fence.sessionId) {
    throw new KernelError('GAME_FENCE_STALE', `run ${row.id} is owned by session ${row.session_id}, not ${fence.sessionId}`)
  }
  if (requireLiveLease && Number(row.lease_until) !== 0 && Number(row.lease_until) <= now) {
    throw new KernelError(
      'GAME_LEASE_EXPIRED',
      `run ${row.id} lease expired at ${String(row.lease_until)}; it must be reclaimed before it can move again`,
    )
  }
}

/** Fenced run writes and claiming over one data source. 建在一个数据源上的带围栏运行写入与领取。 */
export class RunWrites {
  /**
   * @param source - the data source that carries the run tables.
   * @param config - lease, attempt and backoff limits.
   * @param now - the clock, injectable for tests.
   * @param newId - the id factory, injectable for tests.
   * @param outbox - the delivery outbox written in the same transaction as a terminal move.
   */
  constructor(
    readonly source: DataSource,
    readonly config: KernelConfig,
    readonly now: () => number,
    readonly newId: (prefix: string) => string,
    readonly outbox: OutboxBook,
  ) {}

  /** Record that a real session now owns this run. 记录真实会话已接手该运行。 */
  async markDispatched(runId: string, sessionId: string, fence: RunFence): Promise<RunRow> {
    return await this.move(runId, 'dispatched', { session_id: sessionId, lease_until: this.now() + this.config.leaseMs }, undefined, fence)
  }

  /** Record that the session reported work in progress. 记录会话报告工作进行中。 */
  async markObserving(runId: string, fence: RunFence): Promise<RunRow> {
    return await this.move(runId, 'observing', { lease_until: this.now() + this.config.leaseMs }, undefined, fence)
  }

  /** Record that observation ended and verification began. 记录观察结束、进入验收。 */
  async markVerifying(runId: string, fence: RunFence): Promise<RunRow> {
    return await this.move(runId, 'verifying', {}, undefined, fence)
  }

  /**
   * Extend one live run's lease, refusing a run that is already terminal.
   * @param runId - the run whose worker is still alive.
   * @param fence - the ownership proof the caller holds; omitted by pure maintenance reads.
   * @returns the run with its lease extended.
   */
  async renewLease(runId: string, fence?: RunFence): Promise<RunRow> {
    return await transactionWithin(this.source, async manager => {
      const runs = manager.getRepository(RunSchema)
      const row = await runs.findOneBy({ id: runId })
      if (row === undefined) throw new KernelError('GAME_NOT_FOUND', `no run ${runId}`)
      if (isTerminal(row.state as RunState)) throw new KernelError('GAME_RUN_TERMINAL', `run ${runId} is ${row.state}`)
      if (!['leased', 'dispatched', 'observing', 'verifying'].includes(row.state)) {
        throw new KernelError('GAME_INVALID_TRANSITION', `run ${runId} is ${row.state} and holds no lease`)
      }
      if (fence !== undefined) assertFence(row, fence, this.now(), false)
      const now = this.now()
      const next: RunEntity = { ...row, lease_until: now + this.config.leaseMs, update_time: now }
      await runs.save(next)
      await manager.getRepository(RunEventSchema).save({
        id: this.newId('runevent'), run_id: runId, kind: 'run.renewed',
        payload: `lease until ${String(next.lease_until)}`, create_time: now,
      })
      return toRun(next)
    })
  }

  /**
   * Complete once, carrying the observed evidence and the delivery outbox row.
   * @param runId - the run.
   * @param evidence - the per-check evidence lines.
   * @param delivery - the effect kind and payload to deliver exactly once.
   * @param fence - the attempt and session this caller owns.
   * @returns the completed run.
   */
  async complete(
    runId: string, evidence: readonly string[], delivery: Delivery, fence: RunFence,
  ): Promise<RunRow> {
    return await transactionWithin(this.source, async manager => {
      const runs = manager.getRepository(RunSchema)
      const row = await runs.findOneBy({ id: runId })
      if (row === undefined) throw new KernelError('GAME_NOT_FOUND', `no run ${runId}`)
      if (row.state === 'completed') return toRun(row)
      if (isTerminal(row.state as RunState)) throw new KernelError('GAME_RUN_TERMINAL', `run ${runId} is ${row.state}`)
      assertTransition(row.state as RunState, 'completed')
      assertFence(row, fence, this.now(), true)
      const now = this.now()
      const next: RunEntity = { ...row, state: 'completed', evidence_json: evidence, lease_until: 0, update_time: now }
      await runs.save(next)
      const goals = manager.getRepository(GoalSchema)
      const goal = await goals.findOneBy({ id: row.goal_id })
      if (goal !== undefined && goal.status === 'active') await goals.save({ ...goal, status: 'completed', update_time: now })
      await manager.getRepository(RunEventSchema).save({
        id: this.newId('runevent'), run_id: runId, kind: 'run.completed',
        payload: JSON.stringify({ evidence }), create_time: now,
      })
      await this.outbox.enqueue(manager, delivery.kind, runId, delivery.payload)
      return toRun(next)
    })
  }

  /**
   * Fail one run with a recorded reason without writing a delivery row.
   * @param runId - the run.
   * @param reason - the recorded refusal reason.
   * @param fence - the attempt and session this caller owns.
   * @returns the failed run.
   */
  async fail(runId: string, reason: string, fence: RunFence): Promise<RunRow> {
    return await this.move(runId, 'failed', { last_error: reason, lease_until: 0 }, undefined, fence, true)
  }

  /**
   * Fail one run and write its failure delivery row in the same transaction, so a
   * failed verdict still leaves exactly one settlement fact for the replayer.
   * 在同一事务内使运行失败并写入其失败投递行，因此失败结论也会给重放器留下恰好一条结算事实。
   * @param runId - the run.
   * @param reason - the recorded refusal reason.
   * @param delivery - the effect row the replayer settles; its payload must say passed=false.
   * @param fence - the attempt and session this caller owns.
   * @returns the failed run.
   */
  async failWithDelivery(runId: string, reason: string, delivery: Delivery, fence: RunFence): Promise<RunRow> {
    return await this.move(runId, 'failed', { last_error: reason, lease_until: 0 }, delivery, fence, true)
  }

  /** Park one run until input, approval or a dependency arrives. 让运行等待输入、批准或依赖。 */
  async wait(runId: string, reason: string): Promise<RunRow> {
    return await this.move(runId, 'waiting', { last_error: reason, lease_until: 0 })
  }

  /**
   * Stop one run explicitly and cancel its pending deliveries in the same transaction,
   * so a stopped run can never settle later. Repeating a stop returns the row unchanged.
   * 显式停止一次运行并在同一事务内取消其待投递行，因此被停止的运行绝不可能稍后结算。重复停止原样返回。
   * @param runId - the run to stop.
   * @param reason - why the player stopped it.
   * @returns the stopped run, or the already-stopped row.
   */
  async stop(runId: string, reason: string): Promise<RunRow> {
    const row = await this.source.manager.getRepository(RunSchema).findOneBy({ id: runId })
    if (row === undefined) throw new KernelError('GAME_NOT_FOUND', `no run ${runId}`)
    if (row.state === 'stopped') return toRun(row)
    if (isTerminal(row.state as RunState)) throw new KernelError('GAME_RUN_TERMINAL', `run ${runId} is ${row.state}`)
    return await this.move(runId, 'stopped', { last_error: reason, lease_until: 0 }, undefined, undefined, false, true)
  }

  /**
   * Cancel every pending delivery of one reference without moving its run, used for a
   * completed run whose reward has not been replayed yet when the goal is stopped.
   * 不移动运行而取消某个引用的全部待投递行；用于目标停止时已完成但奖励尚未重放的运行。
   * @param reference - the delivery reference, normally the run id.
   * @param reason - why the deliveries were cancelled.
   * @returns how many rows were cancelled.
   */
  async cancelDeliveries(reference: string, reason: string): Promise<number> {
    return await transactionWithin(this.source, async manager => await this.outbox.cancelWithin(manager, reference, reason))
  }

  /**
   * Park one run for another attempt after its session disappeared, honouring a persisted backoff.
   * @param runId - the run to retry.
   * @param reason - the recorded reason.
   * @param fence - the ownership proof the caller holds, when it has one.
   * @returns the retryable run.
   */
  async retry(runId: string, reason: string, fence?: RunFence): Promise<RunRow> {
    const row = await this.source.manager.getRepository(RunSchema).findOneBy({ id: runId })
    const until = backoffUntil(this.now(), row === undefined ? 1 : Number(row.attempt), this.config)
    return await this.move(runId, 'retryable', { last_error: reason, lease_until: 0, next_attempt_at: until }, undefined, fence)
  }

  /**
   * Move one run and append its event in the same transaction.
   * @param runId - the run.
   * @param to - the requested state.
   * @param patch - the fields recorded with the transition.
   * @param delivery - the effect row to enqueue with this move, when any.
   * @param fence - the ownership proof the caller must still hold, when the move is worker-facing.
   * @param requireLiveLease - whether a lapsed lease must refuse this move as well.
   * @param cancelDeliveries - whether to cancel this run's pending deliveries in the same transaction.
   * @returns the moved run.
   */
  async move(
    runId: string, to: RunState, patch: Partial<RunEntity>, delivery?: Delivery, fence?: RunFence,
    requireLiveLease = false, cancelDeliveries = false,
  ): Promise<RunRow> {
    return await transactionWithin(this.source, async manager => {
      const runs = manager.getRepository(RunSchema)
      const row = await runs.findOneBy({ id: runId })
      if (row === undefined) throw new KernelError('GAME_NOT_FOUND', `no run ${runId}`)
      const from = row.state as RunState
      if (isTerminal(from)) throw new KernelError('GAME_RUN_TERMINAL', `run ${runId} is ${from}`)
      assertTransition(from, to)
      if (fence !== undefined) assertFence(row, fence, this.now(), requireLiveLease)
      const now = this.now()
      const next: RunEntity = { ...row, ...patch, state: to, update_time: now }
      await runs.save(next)
      await manager.getRepository(RunEventSchema).save({
        id: this.newId('runevent'), run_id: runId, kind: `run.${to}`,
        payload: patch.last_error ?? '', create_time: now,
      })
      if (delivery !== undefined) await this.outbox.enqueue(manager, delivery.kind, runId, delivery.payload)
      if (cancelDeliveries) await this.outbox.cancelWithin(manager, runId, patch.last_error ?? to)
      return toRun(next)
    })
  }
}
