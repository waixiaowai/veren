/**
 * Scheduling orchestration: claim one run, plan and snapshot it, hand it to the real
 * worker, and settle a verification verdict into a terminal move. The persisted
 * transitions themselves belong to the fenced writes; this module decides the order.
 *
 * 调度编排：领取一个运行、计划并快照它、交给真实执行者，并把验收结论落成终局转移。持久转移本身属于带围栏的
 * 写入；本模块只决定顺序。
 *
 * @module @veren/game-kernel/scheduling
 */

import type { DataSource, EntityManager } from '@veren/orm'
import type { GoalBook } from './goals.ts'
import type { RunReads } from './reads.ts'
import { GoalSchema, RunEventSchema, RunSchema, type GoalEntity, type RunEntity } from './entities.ts'
import { toRun } from './rows.ts'
import { KernelError } from './states.ts'
import { transactionWithin } from './kernel-transactions.ts'
import { snapshotWorkspace } from './snapshot.ts'
import type { RunFence, RunWrites } from './fencing.ts'
import { fenceOf } from './fencing.ts'
import type { DeliveryFactory, Planner, TickResult } from './types.ts'
import {
  type Delivery, type GoalRow, type KernelConfig, type RunPlan, type RunRow, type StopConditions, type Verifier,
  type Worker, type WorkspaceSnapshot,
} from './types.ts'

/** The dispatch and verification orchestration over one data source. 建在一个数据源上的派发与验收编排。 */
export class RunScheduler {
  /**
   * @param source - the data source that carries the run tables.
   * @param writes - the fenced run writes.
   * @param goals - the goal book.
   * @param reads - the run reads.
   * @param config - lease, attempt and backoff limits.
   * @param now - the clock, injectable for tests.
   * @param newId - the id factory, injectable for tests.
   */
  constructor(
    readonly source: DataSource,
    readonly writes: RunWrites,
    readonly goals: GoalBook,
    readonly reads: RunReads,
    readonly config: KernelConfig,
    readonly now: () => number,
    readonly newId: (prefix: string) => string,
  ) {}

  /**
   * Claim one eligible run with a conditional update, so two connections racing for
   * the same queued row never both lease it: the loser moves on to the next candidate.
   * 用条件更新领取一个可运行，两个连接争抢同一排队行时绝不会都租到它：输家继续尝试下一个候选。
   * @returns the leased run, or undefined when nothing is claimable.
   */
  async claimNextEligible(): Promise<RunRow | undefined> {
    return await transactionWithin(this.source, async manager => {
      const now = this.now()
      const runs = manager.getRepository(RunSchema)
      const goals = manager.getRepository(GoalSchema)
      const candidates = (await runs.find())
        .filter(row => this.eligible(row, now))
        .sort((left, right) => Number(left.create_time) - Number(right.create_time))
      for (const row of candidates) {
        const goal = await goals.findOneBy({ id: row.goal_id })
        if (goal === undefined || goal.status !== 'active') continue
        if (await this.exhausted(manager, goal)) {
          await goals.save({ ...goal, status: 'failed', update_time: now })
          continue
        }
        const claimed = await this.claim(manager, row, now)
        if (claimed !== undefined) return claimed
      }
      return undefined
    })
  }

  /** Whether one row may be claimed now. 某行现在是否可领取。 */
  private eligible(row: RunEntity, now: number): boolean {
    const attempt = Number(row.attempt)
    if (row.state === 'leased' || row.state === 'dispatched' || row.state === 'observing') {
      return Number(row.lease_until) <= now && attempt < this.config.maxAttempts
    }
    if (row.state === 'queued') return attempt < this.config.maxAttempts
    if (row.state === 'retryable') return attempt < this.config.maxAttempts && Number(row.next_attempt_at) <= now
    return false
  }

  /** Whether a goal already started its maximum number of runs; a retryable run has not spent its slot. 目标是否已启动允许的最多运行数；仍可重试的运行未花掉配额。 */
  private async exhausted(manager: EntityManager, goal: GoalEntity): Promise<boolean> {
    const conditions = JSON.parse(goal.stop_conditions_json) as StopConditions
    if (conditions.maxRuns <= 0) return false
    const runs = await manager.getRepository(RunSchema).findBy({ goal_id: goal.id })
    const inFlight = runs.filter(run => ['queued', 'leased', 'dispatched', 'observing', 'verifying', 'retryable'].includes(run.state))
    if (inFlight.length > 0) return false
    return runs.length >= conditions.maxRuns
  }

  /** Claim one candidate with a conditional update and append its lease fact. 用条件更新领取一个候选并追加其租约事实。 */
  private async claim(manager: EntityManager, row: RunEntity, now: number): Promise<RunRow | undefined> {
    const attempt = Number(row.attempt) + 1
    const update = await manager.update(RunSchema, {
      id: row.id, state: row.state, attempt: row.attempt, lease_until: row.lease_until,
    }, { state: 'leased', attempt, lease_until: now + this.config.leaseMs, next_attempt_at: 0, update_time: now })
    if (update.affected !== 1) return undefined
    await manager.getRepository(RunEventSchema).save({
      id: this.newId('runevent'), run_id: row.id, kind: 'run.leased',
      payload: `attempt ${String(attempt)}`, create_time: now,
    })
    return toRun({ ...row, state: 'leased', attempt, lease_until: now + this.config.leaseMs, next_attempt_at: 0, update_time: now })
  }

  /**
   * Claim one run, plan it, snapshot the workspace, dispatch it and confirm it.
   * @param worker - the real execution seam.
   * @param planner - the planning seam; its acceptance and plan are persisted with the run.
   * @returns what the tick did.
   */
  async tick(worker: Worker, planner: Planner): Promise<TickResult> {
    const run = await this.claimNextEligible()
    if (run === undefined) return { kind: 'idle' }
    const goal = await this.goals.read(run.goalId)
    if (goal === undefined) throw new KernelError('GAME_NOT_FOUND', `no goal ${run.goalId}`)
    try {
      const workspace = goal.workspace.trim() === '' ? '' : goal.workspace
      const plan = await planner.plan({ goal, run, workspace })
      const snapshot = workspace === '' ? undefined : await snapshotWorkspace(workspace)
      const planned = await this.recordPlan(run.id, plan.acceptance, plan.plan, snapshot)
      const { sessionId, recovery } = await worker.dispatch({ run: planned, goal })
      const dispatched = await this.writes.markDispatched(run.id, sessionId, fenceOf(run))
      if (recovery !== undefined) await this.reads.recordFact(run.id, 'run.session', JSON.stringify(recovery))
      return { kind: 'dispatched', run: dispatched }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      await this.settleDispatchFailure(run, goal, message)
      return { kind: 'failed', runId: run.id, error: message }
    }
  }

  /**
   * Park or fail one run whose dispatch threw, under the attempt it was claimed with.
   * A reclaim during dispatch owns the run now, so a stale attempt must not move it. The
   * exhausted attempt writes its `passed=false` settlement delivery in the same transaction,
   * so the character's business is released exactly once instead of being left taken forever.
   * 把派发抛出异常的运行转入重试或失败，并使用它被领取时的尝试号。派发期间被重领的运行已归新尝试所有，
   * 因此过期尝试不得再移动它。耗尽的尝试在同一事务内写出 `passed=false` 结算投递，使角色业务恰好释放一次，
   * 而不是永远停在已接取。
   */
  private async settleDispatchFailure(run: RunRow, goal: GoalRow, message: string): Promise<void> {
    const fence = fenceOf(run)
    try {
      if (run.attempt >= this.config.maxAttempts) {
        await this.writes.failWithDelivery(run.id, message, exhaustedDeliveryOf(goal, run.id, message), fence)
      } else {
        await this.writes.retry(run.id, message, fence)
      }
    } catch (error: unknown) {
      if (!(error instanceof KernelError) || error.code !== 'GAME_FENCE_STALE') throw error
    }
  }

  /**
   * Persist what the run must be verified against, before any work happens.
   * @param runId - the run being planned.
   * @param acceptance - the acceptance items resolved by the planner.
   * @param plan - the execution plan handed to the worker.
   * @param snapshot - the pre-dispatch workspace snapshot, when the goal has a workspace.
   * @returns the planned run.
   */
  private async recordPlan(
    runId: string, acceptance: readonly string[], plan: RunPlan, snapshot: WorkspaceSnapshot | undefined,
  ): Promise<RunRow> {
    return await transactionWithin(this.source, async manager => {
      const runs = manager.getRepository(RunSchema)
      const row = await runs.findOneBy({ id: runId })
      if (row === undefined) throw new KernelError('GAME_NOT_FOUND', `no run ${runId}`)
      await this.goals.saveAcceptance(manager, row.goal_id, acceptance)
      const next: RunEntity = {
        ...row, plan_json: JSON.stringify(plan), snapshot_json: snapshot === undefined ? '' : JSON.stringify(snapshot), update_time: this.now(),
      }
      await runs.save(next)
      await manager.getRepository(RunEventSchema).save({
        id: this.newId('runevent'), run_id: runId, kind: 'run.planned',
        payload: `${plan.fingerprint} budget=${String(plan.tokenBudget)}`, create_time: this.now(),
      })
      return toRun(next)
    })
  }

  /**
   * Verify one run through the injected verifier, then complete or fail it with a
   * delivery row built from the verdict that was actually reached.
   * @param runId - the run to verify.
   * @param verifier - the deterministic acceptance seam.
   * @param delivery - builds the delivery row from the real verdict; called before it is written.
   * @param fence - the attempt and session that own the run while verification decides.
   * @returns whether it passed and the moved run.
   */
  async verify(
    runId: string, verifier: Verifier, delivery: DeliveryFactory, fence: RunFence,
  ): Promise<{ readonly passed: boolean; readonly run: RunRow }> {
    const run = await this.reads.read(runId)
    if (run === undefined) throw new KernelError('GAME_NOT_FOUND', `no run ${runId}`)
    const goal = await this.goals.read(run.goalId)
    if (goal === undefined) throw new KernelError('GAME_NOT_FOUND', `no goal ${run.goalId}`)
    const result = await this.judged(verifier, { run, goal })
    const stopped = await this.stoppedSince(runId)
    if (stopped !== undefined) return { passed: false, run: stopped }
    const row = delivery({ runId, passed: result.passed, evidence: result.evidence })
    try {
      if (result.passed) return { passed: true, run: await this.writes.complete(runId, result.evidence, row, fence) }
      const failed = await this.writes.failWithDelivery(runId, `verification failed: ${result.evidence.join('; ')}`, row, fence)
      await this.afterFailure(failed.goalId, this.config.maxAttempts)
      return { passed: false, run: failed }
    } catch (error: unknown) {
      if (!(error instanceof KernelError) || error.code !== 'GAME_RUN_TERMINAL') throw error
      const current = await this.reads.read(runId)
      if (current === undefined || current.state !== 'stopped') throw error
      return { passed: false, run: current }
    }
  }

  /**
   * Judge one run, turning a verifier that throws into a failed verdict, so a broken
   * verifier can never leave a run pending and retried forever: the failure becomes one
   * terminal run state and one failure delivery row on the normal path.
   * 裁决一次运行；把抛异常的验收器变成失败结论，因此坏验收器绝不会让运行永久挂起并不断重试：
   * 失败在常规路径上变成一个终局运行状态与一条失败投递行。
   * @param verifier - the acceptance seam.
   * @param input - the run and its goal.
   * @returns the verdict; a thrown verifier becomes `passed: false` with the reason as evidence.
   */
  private async judged(
    verifier: Verifier, input: { readonly run: RunRow; readonly goal: GoalRow },
  ): Promise<{ readonly passed: boolean; readonly evidence: readonly string[] }> {
    try {
      return await verifier.verify(input, input.run.snapshot)
    } catch (error: unknown) {
      const reason = `verifier threw: ${error instanceof Error ? error.message : String(error)}`
      return { passed: false, evidence: [reason] }
    }
  }

  /** The run when a player stop won the race before the verdict was written. 当玩家停止在结论写出前赢得竞态时返回该运行。 */
  private async stoppedSince(runId: string): Promise<RunRow | undefined> {
    const current = await this.reads.read(runId)
    return current === undefined || current.state !== 'stopped' ? undefined : current
  }

  /**
   * Fail every retryable run that already spent its attempts, writing its `passed=false`
   * settlement delivery in the same transaction so the failed business is released once.
   * 把已耗尽尝试次数的重试运行判失败，并在同一事务内写出它的 `passed=false` 结算投递，使失败业务恰好释放一次。
   * @returns how many runs were failed.
   */
  async reapExhausted(): Promise<number> {
    let failed = 0
    for (const row of await this.reads.inStates(['retryable'])) {
      if (row.attempt < this.config.maxAttempts) continue
      const goal = await this.goals.read(row.goalId)
      const reason = `attempts exhausted (${String(Number(row.attempt))}/${String(this.config.maxAttempts)})`
      const delivery = goal === undefined ? undefined : exhaustedDeliveryOf(goal, row.id, reason)
      await this.writes.failWithDelivery(row.id, reason, delivery ?? { kind: 'character.settle', payload: { runId: row.id, goalId: row.goalId, passed: 'false', evidence: reason } }, fenceOf(row))
      await this.afterFailure(row.goalId, this.config.maxAttempts)
      failed += 1
    }
    return failed
  }

  /**
   * Close one active goal after a failure, when its threshold or budget is reached.
   * @param goalId - the goal whose run just failed.
   * @param maxAttempts - the attempt cap the kernel enforces.
   */
  async afterFailure(goalId: string, maxAttempts: number): Promise<void> {
    await this.goals.closeIfFailed(goalId, await this.reads.ofGoal(goalId), maxAttempts)
  }
}
/** Build the failure settlement delivery for one exhausted run from its goal metadata. 从目标元数据构造耗尽运行的失败结算投递。 */
function exhaustedDeliveryOf(goal: GoalRow, runId: string, reason: string): Delivery {
  return {
    kind: 'character.settle',
    payload: {
      runId, goalId: goal.id, worker: goal.createdBy,
      questId: goal.metadata['questId'] ?? '', contractId: goal.metadata['contractId'] ?? '',
      projectId: goal.metadata['projectId'] ?? '', workspace: goal.workspace,
      passed: 'false', evidence: reason,
    },
  }
}