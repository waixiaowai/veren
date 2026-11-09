/**
 * Verification and settlement of one run: take the lease, compare the workspace with
 * the pre-dispatch snapshot, write the one delivery row, replay pending deliveries and
 * record the run's cost. Concurrent requests for one run join a single verification.
 *
 * Verification renews the lease before it decides, so an expired worker can never
 * write the terminal state while the pump takes over a stalled run.
 *
 * 单次运行的验收与结算：取得租约、把工作区与派发前快照比对、写出唯一一条投递行、重放待投递效果并记录运行成本。
 * 同一运行的并发请求共享同一次验收。
 *
 * 验收在裁决前续租，因此过期执行者绝不可能写出终态，而泵仍能接管停滞的运行。
 *
 * @module @veren/game-runner/verification
 */

import { brandString } from '@deepseek-ai/dsh-brand'
import type { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-projection'
import type { GameCharacterService } from '@veren/game-character'
import {
  KernelError, fenceOf, isTerminal,
  type Delivery, type GoalRow, type OutboxRow, type RunFence, type RunRow, type VerifyVerdict,
} from '@veren/game-kernel'
import { settlementPayload } from './settlement-bridge.ts'
import { FileVerifier } from './verifier.ts'

/** What one verification produced. 一次验收的结果。 */
export interface VerifyOutcome {
  readonly passed: boolean
  readonly run: RunRow
}

/** The token usage buckets a recording decision reads. 记录决策读取的 token 使用桶。 */
export interface TokenBuckets {
  readonly uncachedInputTokens: number
  readonly outputTokens: number
  readonly cacheReadTokens: number
  readonly cacheWriteTokens: number
}

/**
 * Read the host token buckets for one session; unknown stays zero.
 * @param ctx - the host context carrying sessions and projections.
 * @param sessionId - the session whose usage is read.
 * @returns the four token buckets the runner charges against a budget.
 */
export function readTokenBuckets(ctx: Context, sessionId: string): TokenBuckets {
  const empty: TokenBuckets = { uncachedInputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }
  if (sessionId === '') return empty
  const session = ctx.sessions.get(brandString<SessionId>(sessionId))
  if (session === undefined) return empty
  const values = ctx.get('sessionProjections')?.snapshot(session).values as Readonly<Record<string, unknown>> | undefined
  const value = values?.['tokenUsage']
  if (typeof value !== 'object' || value === null) return empty
  const record = value as Readonly<Record<string, unknown>>
  const read = (key: string): number => typeof record[key] === 'number' && Number.isSafeInteger(record[key]) ? record[key] as number : 0
  return {
    uncachedInputTokens: read('uncachedInputTokens'), outputTokens: read('outputTokens'),
    cacheReadTokens: read('cacheReadTokens'), cacheWriteTokens: read('cacheWriteTokens'),
  }
}

/** The kernel face verification reads and moves. 验收读取与移动的内核面。 */
export interface VerifyKernel {
  /** Read one run. 读取一次运行。 */
  run(runId: string): Promise<RunRow | undefined>
  /** Read one goal. 读取一个目标。 */
  goal(goalId: string): Promise<GoalRow | undefined>
  /** Record that observation began. 记录开始观察。 */
  markObserving(runId: string, fence: RunFence): Promise<RunRow>
  /** Record that verification began. 记录进入验收。 */
  markVerifying(runId: string, fence: RunFence): Promise<RunRow>
  /** Extend the lease the verifier works under. 续租验收所依赖的租约。 */
  renewLease(runId: string, fence?: RunFence): Promise<RunRow>
  /** Verify through the deterministic seam. 经确定性接缝验收。 */
  verify(runId: string, verifier: FileVerifier, delivery: (verdict: VerifyVerdict) => Delivery, fence: RunFence): Promise<VerifyOutcome>
  /** Fail with the failure delivery row. 带失败投递行判失败。 */
  failWithDelivery(runId: string, reason: string, delivery: Delivery, fence: RunFence): Promise<RunRow>
  /** The delivery outbox. 投递 outbox。 */
  readonly outbox: {
    pending(): Promise<readonly OutboxRow[]>
    markDelivered(id: string): Promise<void>
    markFailed(id: string, reason: string): Promise<void>
    markAbandoned(id: string, reason: string): Promise<void>
  }
}

/** The seams verification reads from the owning service. 验收从所属服务读取的接缝。 */
export interface VerifyPorts {
  /** The kernel, resolved on every use. 每次使用时解析的内核。 */
  readonly kernel: () => VerifyKernel
  /** The character service, when this deployment has one. 本部署的角色服务（若有）。 */
  readonly character: () => GameCharacterService | undefined
  /** The workspace fallback the verifier resolves acceptance paths against. 验收器解析路径所用的工作区回退。 */
  readonly settings: { readonly cwd: string }
  /** The runner's logger. 运行器日志。 */
  readonly logger: () => { warn(message: string): void }
  /** Release one run's resources after its verdict. 裁决后释放该运行的资源。 */
  readonly release: (runId: string) => void
  /** Run while the run scope is still alive, before release; test-case assertions execute here. 在运行作用域仍存活、释放之前执行；测试案例断言在此运行。 */
  readonly beforeRelease?: (outcome: VerifyOutcome) => Promise<void>
  /** Read one session's token buckets; unknown stays zero. 读取一个会话的 token 桶；未知为 0。 */
  readonly tokensOf: (sessionId: string) => TokenBuckets
}

/** One verification and settlement pass per run. 每次运行的一次验收与结算推进。 */
export class VerificationRunner {
  /** Verifications in flight by run, so concurrent requests share one. 按运行索引的进行中验收，并发请求共享同一次。 */
  private readonly inFlight = new Map<string, Promise<VerifyOutcome>>()
  /** The delivery pass in flight, so two replays cannot deliver one row twice. 进行中的投递推进，避免两次重放投递同一行。 */
  private replaying: Promise<number> | undefined

  /** @param ports - the seams one verification reads. 一次验收读取的接缝。 */
  constructor(private readonly ports: VerifyPorts) {}

  /** Verify one run; concurrent requests for the same run join the same verification. 验收一次运行；同一运行的并发请求共享同一次验收。 */
  async run(runId: string): Promise<VerifyOutcome> {
    const current = this.inFlight.get(runId)
    if (current !== undefined) return await current
    const task = this.joined(runId).finally(() => { this.inFlight.delete(runId) })
    this.inFlight.set(runId, task)
    return await task
  }

  /**
   * Verify one run, containing every failure so one bad run never stops a pump pass.
   * A run reclaimed by another attempt is already handled, not a failure.
   * @param runId - the run to verify.
   * @returns whether the pass may continue without retrying this run.
   */
  async contained(runId: string): Promise<boolean> {
    try {
      await this.run(runId)
      return true
    } catch (error: unknown) {
      if (error instanceof KernelError && error.code === 'GAME_FENCE_STALE') {
        this.ports.logger().warn(`game-runner: ${runId} is owned by another attempt now: ${error.message}`)
        return true
      }
      this.ports.logger().warn(`game-runner: verification of ${runId} failed: ${String(error)}`)
      return false
    }
  }

  /** Verify one run once: lease, snapshot verdict, delivery row, replay and release. 单次验收：租约、快照裁决、投递行、重放与释放。 */
  private async joined(runId: string): Promise<VerifyOutcome> {
    const kernel = this.ports.kernel()
    const current = await kernel.run(runId)
    if (current === undefined) throw new Error(`no run ${runId}`)
    if (isTerminal(current.state)) return { passed: current.state === 'completed', run: current }
    const owned = await this.begin(kernel, runId, current)
    if (owned === undefined) return { passed: false, run: (await kernel.run(runId)) ?? current }
    const goal = await kernel.goal(owned.goalId)
    const overBudget = await this.enforceTokenBudget(owned, goal)
    if (overBudget !== undefined) return overBudget
    const verdict = await kernel.verify(runId, new FileVerifier(this.ports.settings), value => this.deliveryOf(goal, value), fenceOf(owned))
    await this.recordMetrics(goal, verdict.run, verdict.passed)
    await this.replayOutbox()
    if (this.ports.beforeRelease !== undefined) await this.ports.beforeRelease(verdict)
    this.ports.release(verdict.run.id)
    return verdict
  }

  /**
   * Advance one run to verification and renew its lease. A player stop that won the
   * race is not a failure: it returns undefined and the caller reports the stopped run.
   * 把一次运行推进到验收并续租。竞态中胜出的玩家停止不是失败：返回 undefined，由调用方报告被停止的运行。
   * @param kernel - the kernel face.
   * @param runId - the run being verified.
   * @param current - the run as it was first read.
   * @returns the leased run, or undefined when a stop made it terminal first.
   */
  private async begin(kernel: VerifyKernel, runId: string, current: RunRow): Promise<RunRow | undefined> {
    try {
      if (current.state === 'dispatched') await kernel.markObserving(runId, fenceOf(current))
      const observing = (await kernel.run(runId)) ?? current
      if (observing.state === 'observing') await kernel.markVerifying(runId, fenceOf(observing))
      return await kernel.renewLease(runId, fenceOf((await kernel.run(runId)) ?? observing))
    } catch (error: unknown) {
      if (!(error instanceof KernelError) || error.code !== 'GAME_RUN_TERMINAL') throw error
      return undefined
    }
  }

  /** Build the delivery row the kernel enqueues from the verdict it actually reached. 按内核真正得出的结论构造内核要入队的投递行。 */
  private deliveryOf(goal: GoalRow | undefined, verdict: VerifyVerdict): Delivery {
    return { kind: 'character.settle', payload: settlementPayload(goal, verdict.runId, verdict.passed, verdict.evidence) }
  }

  /**
   * Stop a run whose real token usage already exceeds the goal's token budget.
   * @param run - the run being verified, already carrying the lease this caller renewed.
   * @param goal - the goal, when it still exists.
   * @returns a failed verdict, or undefined when the budget is respected.
   */
  private async enforceTokenBudget(run: RunRow, goal: GoalRow | undefined): Promise<VerifyOutcome | undefined> {
    const budget = run.plan === undefined ? 0 : run.plan.tokenBudget
    if (budget <= 0) return undefined
    const buckets = this.ports.tokensOf(run.sessionId)
    const used = buckets.uncachedInputTokens + buckets.outputTokens + buckets.cacheReadTokens + buckets.cacheWriteTokens
    if (used <= budget) return undefined
    const reason = `token budget exhausted: used ${String(used)} > ${String(budget)}`
    const delivery = this.deliveryOf(goal, { runId: run.id, passed: false, evidence: [reason] })
    const failed = await this.ports.kernel().failWithDelivery(run.id, reason, delivery, fenceOf(run))
    await this.recordMetrics(goal, failed, false)
    await this.replayOutbox()
    if (this.ports.beforeRelease !== undefined) await this.ports.beforeRelease({ passed: false, run: failed })
    this.ports.release(failed.id)
    return { passed: false, run: failed }
  }

  /** Record the run's durable cost and outcome for later comparison. 记录运行成本与结果以便后续比较。 */
  private async recordMetrics(goal: GoalRow | undefined, run: RunRow, passed: boolean): Promise<void> {
    const character = this.ports.character()
    if (character === undefined || goal === undefined) return
    try {
      await character.metrics.record({
        runId: run.id, goalId: goal.id, goalTitle: goal.title, owner: goal.createdBy, success: passed,
        durationMs: Math.max(0, run.updateTime - run.createTime), tokens: this.ports.tokensOf(run.sessionId),
        evidenceCount: run.evidence.length,
      })
    } catch (error: unknown) {
      this.ports.logger().warn(`game-runner: metrics for ${run.id} failed: ${String(error)}`)
    }
  }

  /** Replay every pending outbox row exactly once, merging concurrent replays. 恰好一次重放全部待投递行，合并并发重放。 */
  async replayOutbox(): Promise<number> {
    if (this.replaying !== undefined) return await this.replaying
    this.replaying = this.replayOnce().finally(() => { this.replaying = undefined })
    return await this.replaying
  }

  /** The one delivery pass behind {@link replayOutbox}. {@link replayOutbox} 背后的唯一投递推进。 */
  private async replayOnce(): Promise<number> {
    const character = this.ports.character()
    if (character === undefined) return 0
    const pending = await this.ports.kernel().outbox.pending()
    let delivered = 0
    for (const row of pending) {
      if (await this.deliver(row, character)) delivered += 1
    }
    return delivered
  }

  /** Deliver one outbox row exactly once. 恰好投递一次一条 outbox 行。 */
  private async deliver(row: OutboxRow, character: GameCharacterService): Promise<boolean> {
    const outbox = this.ports.kernel().outbox
    try {
      await character.settlements.settle(row.payload)
      await outbox.markDelivered(row.id)
      return true
    } catch (error: unknown) {
      if (row.attempts >= 5) await outbox.markAbandoned(row.id, String(error))
      else await outbox.markFailed(row.id, String(error))
      this.ports.logger().warn(`game-runner: settlement ${row.reference} failed: ${String(error)}`)
      return false
    }
  }
}
