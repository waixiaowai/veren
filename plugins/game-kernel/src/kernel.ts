/**
 * The game kernel façade: goals and runs are the only scheduling truth, and every move
 * is a persisted, append-only fact.
 *
 * Nothing here calls a model. `tick` claims one eligible run, snapshots the
 * workspace, resolves the run's execution plan through injected seams, asks the
 * worker to start real execution and confirms the dispatch. Observation and
 * verification are separate transitions driven by real host events. A restart
 * loses only in-memory promises, never the queue: an expired lease is reclaimed
 * as a new attempt, and a retryable run honours its persisted backoff.
 *
 * The mechanics live next to this façade: `goals.ts` persists goals, `reads.ts` reads
 * runs and facts, `fencing.ts` claims runs and performs ownership-guarded writes, and
 * `scheduling.ts` orders dispatch and verification. This class keeps the public API.
 *
 * Terminal writes (`complete`/`fail*`) require a live lease; every other move proves
 * ownership (attempt + session) only. Requiring a live lease for *every* write would
 * block the pump's takeover of a stalled run, because that run's lease has necessarily
 * lapsed by then — the entry point and the reproof are in `fencing.ts`.
 *
 * 游戏内核门面：目标与运行是唯一调度真相，每次移动都是持久、只追加的事实。
 *
 * 这里不调用模型。`tick` 领取一个满足条件的运行、取工作区快照、经注入接缝解析执行计划、请执行者启动真实运行并
 * 确认投递；观察与验收由真实宿主事件驱动，是独立转移。重启只丢进程内 Promise，不丢队列：过期租约按新尝试重领，
 * 重试运行遵守持久退避。
 *
 * 机制位于门面旁边：`goals.ts` 持久化目标，`reads.ts` 读取运行与事实，`fencing.ts` 领取运行并执行带所有权
 * 围栏的写入，`scheduling.ts` 编排派发与验收。本类保持公开 API。
 *
 * 终局写（`complete`/`fail*`）要求有效租约；其它转移只证明所有权（尝试号 + 会话）。若要求**每次**写都持有效
 * 租约，泵对停滞运行的接管会被阻断——那时该运行的租约必然已失效；入口与复核都在 `fencing.ts`。
 *
 * @module @veren/game-kernel/kernel
 */

import { randomUUID } from 'node:crypto'
import type { DataSource } from '@veren/orm'
import type {
  CreateGoalInput, Delivery, DeliveryFactory, Planner, TickResult,
} from './types.ts'
import { RunWrites } from './fencing.ts'
import { GoalBook } from './goals.ts'
import { OutboxBook } from './outbox.ts'
import { RunReads } from './reads.ts'
import { RunScheduler } from './scheduling.ts'
import { KernelError } from './states.ts'
import { installTransactionGuard } from './kernel-transactions.ts'
import {
  DEFAULT_KERNEL_CONFIG,
  type GoalRow, type KernelConfig, type RunRow, type RunState, type Verifier, type Worker,
} from './types.ts'
import type { RunFence } from './fencing.ts'

// The kernel owns these contract types; the re-exports keep the module's published
// surface unchanged for callers importing them from `./kernel.ts`.
// 内核拥有这些契约类型；重新导出使从 `./kernel.ts` 引入的调用方面保持不变。
export type {
  CreateGoalInput, Delivery, DeliveryFactory, Planner, PlannerInput, TickResult, VerifyVerdict,
} from './types.ts'
export { fenceOf } from './fencing.ts'
export type { RunFence } from './fencing.ts'

/** The kernel over one data source. 建在一个数据源上的内核。 */
export class GameKernel {
  /** The delivery outbox over the same connection. 同一连接上的投递 outbox。 */
  readonly outbox: OutboxBook

  private readonly goals: GoalBook
  private readonly reads: RunReads
  private readonly writes: RunWrites
  private readonly scheduler: RunScheduler

  /**
   * @param source - the data source that carries the kernel entities.
   * @param config - lease, attempt and backoff limits.
   * @param now - the clock, injectable for tests.
   * @param newId - the id factory, injectable for tests.
   */
  constructor(
    readonly source: DataSource,
    readonly config: KernelConfig = DEFAULT_KERNEL_CONFIG,
    readonly now: () => number = Date.now,
    readonly newId: (prefix: string) => string = prefix => `${prefix}_${randomUUID()}`,
  ) {
    installTransactionGuard(source)
    this.outbox = new OutboxBook(source, now, newId)
    this.goals = new GoalBook(source, now, newId)
    this.reads = new RunReads(source, now, newId)
    this.writes = new RunWrites(source, config, now, newId, this.outbox)
    this.scheduler = new RunScheduler(source, this.writes, this.goals, this.reads, config, now, newId)
  }

  /** Create one draft goal. 创建一个草稿目标。 */
  async createGoal(input: CreateGoalInput): Promise<GoalRow> {
    return await this.goals.create(input)
  }

  /** Read one goal, or undefined. 读一个目标。 */
  async goal(goalId: string): Promise<GoalRow | undefined> {
    return await this.goals.read(goalId)
  }

  /** Activate one goal and create one queued run, idempotently. 幂等地激活目标并创建一个排队运行。 */
  async activateGoal(goalId: string): Promise<RunRow> {
    return await this.goals.activate(goalId)
  }

  /**
   * Stop one goal and every run it still has: a non-terminal run becomes `stopped`,
   * every pending delivery of the goal's runs is marked `cancelled` (including a
   * completed run whose reward has not been replayed yet), and a repeated stop is
   * idempotent. This is a player abort, not a failure: nothing is settled.
   * 停止一个目标及其全部运行：未终局运行变 `stopped`，该目标所有运行的待投递行标记 `cancelled`
   * （含已完成但奖励尚未重放的运行），重复停止幂等。这是玩家中止而非失败：不写任何结算。
   * @param goalId - the goal to stop.
   * @param reason - why the player stopped it.
   * @returns the stopped goal.
   */
  async stopGoal(goalId: string, reason: string): Promise<GoalRow> {
    const goal = await this.goals.read(goalId)
    if (goal === undefined) throw new KernelError('GAME_NOT_FOUND', `no goal ${goalId}`)
    const runs = await this.reads.ofGoal(goalId)
    if (goal.status === 'completed' && !await this.hasPendingDelivery(runs)) {
      throw new KernelError('GAME_GOAL_COMPLETED', `goal ${goalId} already delivered its work; it cannot be stopped`)
    }
    const stopped = await this.goals.setStopped(goalId)
    for (const run of runs) {
      if (['completed', 'stopped', 'failed'].includes(run.state)) {
        await this.writes.cancelDeliveries(run.id, reason)
        continue
      }
      try {
        await this.writes.stop(run.id, reason)
      } catch (error: unknown) {
        if (!(error instanceof KernelError) || error.code !== 'GAME_RUN_TERMINAL') throw error
      }
    }
    return stopped
  }

  /** Whether one of these runs still has a delivery that a stop could cancel. 这些运行中是否仍有停止可取消的待投递效果。 */
  private async hasPendingDelivery(runs: readonly RunRow[]): Promise<boolean> {
    const references = new Set(runs.map(run => run.id))
    return (await this.outbox.pending()).some(row => references.has(row.reference))
  }

  /** Read one run, or undefined. 读一次运行。 */
  async run(runId: string): Promise<RunRow | undefined> {
    return await this.reads.read(runId)
  }

  /** List one goal's runs, oldest first. 列一个目标运行。 */
  async runsOf(goalId: string): Promise<readonly RunRow[]> {
    return await this.reads.ofGoal(goalId)
  }

  /** List every run in the given states. 列出处于给定状态的运行。 */
  async runsIn(states: readonly RunState[]): Promise<readonly RunRow[]> {
    return await this.reads.inStates(states)
  }

  /** Read the run a host session belongs to, when it is one of ours. 读某个宿主会话所属的运行。 */
  async runBySession(sessionId: string): Promise<RunRow | undefined> {
    return await this.reads.bySession(sessionId)
  }

  /** List one run's append-only events. 列一次运行的只追加事件。 */
  async eventsOf(runId: string): Promise<readonly { readonly kind: string; readonly createTime: number }[]> {
    return await this.reads.eventsOf(runId)
  }

  /** Append one fact about a run that must survive a restart. 追加一条必须扛住重启的运行事实。 */
  async recordFact(runId: string, kind: string, payload: string): Promise<void> {
    await this.reads.recordFact(runId, kind, payload)
  }

  /** Read the last fact of one kind for a run, whether or not the process restarted. 读取某类运行事实的最后一条（跨重启）。 */
  async lastFact(runId: string, kind: string): Promise<Readonly<Record<string, unknown>> | undefined> {
    return await this.reads.lastFact(runId, kind)
  }

  /** Claim one eligible run, incrementing its attempt and granting a lease. 领取一个可运行，递增尝试并授予租约。 */
  async claimNextEligible(): Promise<RunRow | undefined> {
    return await this.scheduler.claimNextEligible()
  }

  /** Claim one run, plan it, snapshot the workspace, dispatch it and confirm it. 领取、计划、快照、派发并确认一次运行。 */
  async tick(worker: Worker, planner: Planner): Promise<TickResult> {
    return await this.scheduler.tick(worker, planner)
  }

  /** Record that a real session now owns this run. 记录真实会话已接手该运行。 */
  async markDispatched(runId: string, sessionId: string, fence: RunFence): Promise<RunRow> {
    return await this.writes.markDispatched(runId, sessionId, fence)
  }

  /** Record that the session reported work in progress. 记录会话报告工作进行中。 */
  async markObserving(runId: string, fence: RunFence): Promise<RunRow> {
    return await this.writes.markObserving(runId, fence)
  }

  /** Record that observation ended and verification began. 记录观察结束、进入验收。 */
  async markVerifying(runId: string, fence: RunFence): Promise<RunRow> {
    return await this.writes.markVerifying(runId, fence)
  }

  /**
   * Extend one live run's lease, refusing a run that is already terminal.
   * @param runId - the run whose worker is still alive.
   * @param fence - the ownership proof the caller holds; omitted by pure maintenance reads.
   * @returns the run with its lease extended.
   */
  async renewLease(runId: string, fence?: RunFence): Promise<RunRow> {
    return await this.writes.renewLease(runId, fence)
  }

  /**
   * Complete once, carrying the observed evidence and the delivery outbox row.
   * @param runId - the run.
   * @param evidence - the per-check evidence lines.
   * @param delivery - the effect kind and payload to deliver exactly once.
   * @param fence - the attempt and session this caller owns.
   * @returns the completed run.
   */
  async complete(runId: string, evidence: readonly string[], delivery: Delivery, fence: RunFence): Promise<RunRow> {
    return await this.writes.complete(runId, evidence, delivery, fence)
  }

  /**
   * Fail one run with a recorded reason without writing a delivery row.
   * @param runId - the run.
   * @param reason - the recorded refusal reason.
   * @param fence - the attempt and session this caller owns.
   * @returns the failed run.
   */
  async fail(runId: string, reason: string, fence: RunFence): Promise<RunRow> {
    const run = await this.writes.fail(runId, reason, fence)
    await this.scheduler.afterFailure(run.goalId, this.config.maxAttempts)
    return run
  }

  /**
   * Fail one run and write its failure delivery row in the same transaction.
   * @param runId - the run.
   * @param reason - the recorded refusal reason.
   * @param delivery - the effect row the replayer settles; its payload must say passed=false.
   * @param fence - the attempt and session this caller owns.
   * @returns the failed run.
   */
  async failWithDelivery(runId: string, reason: string, delivery: Delivery, fence: RunFence): Promise<RunRow> {
    const run = await this.writes.failWithDelivery(runId, reason, delivery, fence)
    await this.scheduler.afterFailure(run.goalId, this.config.maxAttempts)
    return run
  }

  /** Park one run until input, approval or a dependency arrives. 让运行等待输入、批准或依赖。 */
  async wait(runId: string, reason: string): Promise<RunRow> {
    return await this.writes.wait(runId, reason)
  }

  /** Stop one run explicitly. 显式停止一次运行。 */
  async stop(runId: string, reason: string): Promise<RunRow> {
    return await this.writes.stop(runId, reason)
  }

  /** Park one run for another attempt after its session disappeared, honouring a persisted backoff. 会话消失后让运行转入重试并写入持久退避。 */
  async retry(runId: string, reason: string, fence?: RunFence): Promise<RunRow> {
    return await this.writes.retry(runId, reason, fence)
  }

  /** Fail every retryable run that already spent its attempts. 把已耗尽尝试次数的重试运行显式判失败。 */
  async reapExhausted(): Promise<number> {
    return await this.scheduler.reapExhausted()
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
    return await this.scheduler.verify(runId, verifier, delivery, fence)
  }
}
