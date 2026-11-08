/**
 * The expiry pump: one serialized pass that recovers, verifies, dispatches, releases
 * and replays, plus the pure recovery table that decides each run's next action and
 * the player-stop orchestration that terminates a goal without settling it.
 *
 * Recovery matrix (session "present" = this process still loads it; lease "lapsed" =
 * the worker's write right expired): `leased` waits for a reclaim; `dispatched` waits
 * on a live lease, renews a lapsed lease while the session is loaded, else retries;
 * `observing`/`verifying` verify once the lease lapsed; `retryable` waits for the
 * backoff and fails once attempts are spent.
 *
 * 到期泵：一轮串行推进完成恢复、验收、派发、释放与重放，并含决定每次运行下一步的纯恢复表，以及
 * 不写结算而终止目标的玩家停止编排。
 *
 * 恢复矩阵（「会话在位」=本进程仍加载它；「租约失效」=执行者写入权过期）：`leased` 等待重领；
 * `dispatched` 在租约有效时等待、租约失效且会话仍在时续租，否则转重试；`observing`/`verifying`
 * 在租约失效后立即验收；`retryable` 等待退避、尝试耗尽即判失败。
 *
 * @module @veren/game-runner/pump
 */

import { KernelError, fenceOf, isTerminal, type GoalRow, type RunFence, type RunRow, type RunState } from '@veren/game-kernel'

/** One decision the recovery matrix reached for a run. 恢复矩阵对一次运行得出的结论。 */
export type RecoveryAction = { readonly kind: 'wait' | 'renew' | 'verify' | 'retry' | 'fail'; readonly reason: string }

/** Everything the recovery table needs to judge one run. 恢复表判断一次运行所需的全部事实。 */
export interface RecoveryView {
  /** The wall clock the pump compares leases and backoff against. 泵比较租约与退避所用时钟。 */
  readonly now: number
  /** Whether this process still loads the run's session. 本进程是否仍加载该运行的会话。 */
  readonly sessionAlive: boolean
  /** Whether the run already spent every attempt the kernel allows. 运行是否已耗尽内核允许的尝试。 */
  readonly attemptsSpent: boolean
}

/**
 * Decide one run's next recovery action without touching storage.
 * @param run - the persisted run.
 * @param view - the current liveness and budget facts.
 * @returns what the pump must do with it.
 */
export function recoveryAction(run: RunRow, view: RecoveryView): RecoveryAction {
  const lapsed = run.leaseUntil !== 0 && run.leaseUntil <= view.now
  if (run.state === 'leased') return { kind: 'wait', reason: 'the dispatcher still owns the claim' }
  if (run.state === 'dispatched') {
    if (!lapsed) return { kind: 'wait', reason: 'the worker still holds a live lease' }
    if (view.sessionAlive) return { kind: 'renew', reason: 'the session is still loaded and owns the run' }
    return { kind: 'retry', reason: 'the work session is gone and its lease lapsed' }
  }
  if (run.state === 'observing') {
    if (!lapsed) return { kind: 'wait', reason: 'the observation lease is still live' }
    return { kind: 'verify', reason: 'the observation lease lapsed; verification reads files, not the session' }
  }
  if (run.state === 'verifying') {
    if (!lapsed) return { kind: 'wait', reason: 'the verification lease is still live' }
    return { kind: 'verify', reason: 'the verification lease lapsed and no session event will finish it' }
  }
  if (run.state === 'retryable' && view.attemptsSpent) {
    return { kind: 'fail', reason: `attempts exhausted (${String(run.attempt)}); the run cannot be retried` }
  }
  return { kind: 'wait', reason: 'the run has no recovery step of its own' }
}

/** The kernel reads and moves a pump pass needs. 一次泵推进所需的内核读写面。 */
export interface PumpKernel {
  /** List runs / read one / renew / retry / fail / reap. 列运行、读运行、续租、重试、判失败、回收耗尽。 */
  runsIn(states: readonly RunState[]): Promise<readonly RunRow[]>
  run(runId: string): Promise<RunRow | undefined>
  renewLease(runId: string, fence?: RunFence): Promise<RunRow>
  retry(runId: string, reason: string, fence?: RunFence): Promise<RunRow>
  fail(runId: string, reason: string, fence: RunFence): Promise<RunRow>
  reapExhausted(): Promise<number>
}

/** The worker face the pump releases resources through. 泵据此释放资源的执行者面。 */
export interface PumpWorker {
  /** The runs this worker still holds resources for. 本执行者仍持有资源的运行。 */
  tracked(): readonly string[]
  /** Lift one run's resources. 解除一次运行的资源。 */
  release(runId: string): boolean
  /** Lift every run's resources. 解除全部运行资源。 */
  releaseAll(): void
}

/** The seams one pump pass reads from the owning service. 一次泵推进从所属服务读取的接缝。 */
export interface PumpPorts {
  /** The kernel, resolved on every use. 每次使用时解析的内核。 */
  readonly kernel: () => PumpKernel
  /** The worker, absent before the first dispatch and after unload. 首次派发前与卸载后为空的执行者。 */
  readonly worker: () => PumpWorker | undefined
  /** Claim and dispatch at most one eligible run. 最多领取并派发一个可运行。 */
  readonly dispatch: () => Promise<unknown>
  /** Verify one run, containing its failures; false means retrying it is right. 验收一次运行并隔离失败；false 表示应转重试。 */
  readonly verify: (runId: string) => Promise<boolean>
  /** Replay pending deliveries. 重放待投递效果。 */
  readonly replay: () => Promise<number>
  /** Whether this process still loads one session. 本进程是否仍加载某个会话。 */
  readonly sessionAlive: (sessionId: string) => boolean
  /** The runner's logger. 运行器日志。 */
  readonly logger: () => { warn(message: string): void }
  /** Whether the service was unloaded. 服务是否已卸载。 */
  readonly stopped: () => boolean
  /** The kernel's attempt cap. 内核的尝试上限。 */
  readonly maxAttempts: () => number
}

/**
 * Release one run's resources through the worker.
 * @param worker - the worker that may hold them.
 * @param runId - the run to release.
 */
export function releaseRun(worker: PumpWorker | undefined, runId: string): void {
  worker?.release(runId)
}

/**
 * Release every run that can no longer be driven, including one an operator stopped
 * outside this pump, so a finished run never keeps its tool scope.
 * @param kernel - the kernel reads used to judge terminality.
 * @param worker - the worker that may hold resources.
 */
export async function releaseEnded(kernel: PumpKernel, worker: PumpWorker | undefined): Promise<void> {
  for (const runId of worker?.tracked() ?? []) {
    const run = await kernel.run(runId)
    if (run === undefined || isTerminal(run.state)) releaseRun(worker, runId)
  }
}

/** One serialized pass over the recovery matrix. 对恢复矩阵的一次串行推进。 */
export class PumpRunner {
  private readonly pass: SerialPass

  /** @param ports - the seams one pass reads. 一轮推进读取的接缝。 */
  constructor(private readonly ports: PumpPorts) {
    this.pass = new SerialPass(() => this.passOnce())
  }

  /** Run one pass now, or join the running pass and request one follow-up round. 立即推进一轮，或加入进行中的推进并预约一轮后续。 */
  async run(): Promise<void> {
    if (this.ports.stopped()) return
    await this.pass.run()
  }

  /** Wait for the running pass without starting another. 等待进行中的推进，不启动新的。 */
  async settle(): Promise<void> {
    await this.pass.settle()
  }

  /**
   * Unload: wait a bounded time for the running pass, then lift every run's resources.
   * @param timeoutMs - the longest unload may wait for the running pass.
   */
  async shutdown(timeoutMs: number): Promise<void> {
    let timer: NodeJS.Timeout | undefined
    const bound = new Promise<void>(resolve => { timer = setTimeout(resolve, timeoutMs); timer.unref() })
    await Promise.race([this.pass.settle(), bound])
    if (timer !== undefined) clearTimeout(timer)
    this.ports.worker()?.releaseAll()
  }

  /** The pass body, in the order the recovery matrix requires. 按恢复矩阵要求的顺序执行推进主体。 */
  private async passOnce(): Promise<void> {
    if (this.ports.stopped()) return
    await this.recoverRuns()
    await this.ports.kernel().reapExhausted()
    await this.ports.dispatch()
    await releaseEnded(this.ports.kernel(), this.ports.worker())
    await this.ports.replay()
  }

  /** Apply the recovery table to every state whose owner may be gone. 对每个所有权可能已消失的状态应用恢复表。 */
  private async recoverRuns(): Promise<void> {
    const now = Date.now()
    const maxAttempts = this.ports.maxAttempts()
    const states: readonly RunState[] = ['dispatched', 'observing', 'verifying', 'retryable']
    for (const run of await this.ports.kernel().runsIn(states)) {
      const action = recoveryAction(run, {
        now, sessionAlive: this.ports.sessionAlive(run.sessionId), attemptsSpent: run.attempt >= maxAttempts,
      })
      await this.apply(run, action)
    }
  }

  /** Carry out one recovery action, containing a stale-attempt refusal. 执行一个恢复动作，并隔离过期尝试的拒绝。 */
  private async apply(run: RunRow, action: RecoveryAction): Promise<void> {
    if (action.kind === 'wait') return
    if (action.kind === 'renew') { await this.ports.kernel().renewLease(run.id, fenceOf(run)); return }
    if (action.kind === 'verify') {
      if (!await this.ports.verify(run.id)) await this.park(run, action.reason)
      return
    }
    await this.park(run, action.reason, action.kind)
  }

  /** Park a lapsed run: fail it, or retry it, then lift its resources; a stale attempt is contained. 收置过期运行：判失败或转重试后解除资源；过期尝试的拒绝被隔离。 */
  private async park(run: RunRow, reason: string, kind: 'retry' | 'fail' = 'retry'): Promise<void> {
    try {
      if (kind === 'fail') await this.ports.kernel().fail(run.id, reason, fenceOf(run))
      else await this.ports.kernel().retry(run.id, reason, fenceOf(run))
    } catch (error: unknown) {
      if (!(error instanceof KernelError) || error.code !== 'GAME_FENCE_STALE') throw error
      this.ports.logger().warn(`game-runner: ${run.id} was reclaimed while the pump parked it: ${error.message}`)
    }
    releaseRun(this.ports.worker(), run.id)
  }
}

/** The kernel reads and moves one player stop needs. 一次玩家停止所需的内核读写面。 */
export interface StopKernel {
  goal(goalId: string): Promise<GoalRow | undefined>
  stopGoal(goalId: string, reason: string): Promise<GoalRow>
  runsOf(goalId: string): Promise<readonly RunRow[]>
}

/** The character face a stop releases business through. 停止释放业务所用的角色面。 */
export interface StopCharacter {
  readonly settlements: {
    cancelBusinessForGoal(owner: string, metadata: Readonly<Record<string, string>>, reason: string, goalId: string): Promise<readonly string[]>
  }
}

/** The seams one player stop reads from the owning service. 一次玩家停止从所属服务读取的接缝。 */
export interface StopPorts {
  readonly kernel: () => StopKernel
  readonly character: () => StopCharacter | undefined
  readonly release: (runId: string) => void
  readonly logger: () => { warn(message: string): void }
}

/** What one player stop produced. 一次玩家停止的产物。 */
export interface StopResult {
  readonly goal: GoalRow
  readonly runs: readonly RunRow[]
  readonly released: readonly string[]
}

/** Stop one goal as a player abort: runs stop, pending deliveries cancel, business without a delivery is released. 以玩家中止停止目标：运行停止、待投递取消、未交付业务释放。 */
export async function stopGoalWith(ports: StopPorts, goalId: string, reason: string): Promise<StopResult> {
  const kernel = ports.kernel()
  const goal = await kernel.goal(goalId)
  if (goal === undefined) throw new KernelError('GAME_NOT_FOUND', `no goal ${goalId}`)
  const stopped = await kernel.stopGoal(goalId, reason)
  const runs = await kernel.runsOf(goalId)
  for (const run of runs) ports.release(run.id)
  return { goal: stopped, runs, released: await releaseBusinessOf(ports, goal, reason) }
}

/** Release the business one stopped goal claimed, containing any character-side failure. 释放被停止目标认领的业务，并隔离角色侧失败。 */
async function releaseBusinessOf(ports: StopPorts, goal: GoalRow, reason: string): Promise<readonly string[]> {
  const character = ports.character()
  if (character === undefined) return []
  try {
    return await character.settlements.cancelBusinessForGoal(goal.createdBy, goal.metadata, reason, goal.id)
  } catch (error: unknown) {
    ports.logger().warn(`game-runner: releasing business of ${goal.id} failed: ${String(error)}`)
    return []
  }
}

/**
 * A process-wide serial pass: concurrent requests merge into the pass that is
 * running and schedule exactly one follow-up round, so passes never overlap.
 * 进程级串行推进：并发请求合并到进行中的推进并预约恰好一轮后续，因此推进绝不重叠。
 */
export class SerialPass {  private pending = false
  private running = false
  private tail: Promise<void> = Promise.resolve()

  /** @param work - one complete pass. 一轮完整推进。 */
  constructor(private readonly work: () => Promise<void>) {}

  /** Run one pass now, or join the running pass and request one follow-up round. 立即推进一轮，或加入进行中的推进并预约一轮后续。 */
  async run(): Promise<void> {
    this.pending = true
    if (!this.running) this.tail = this.drain()
    await this.tail
  }

  /** Wait for the running pass without starting another. 等待进行中的推进，不启动新的。 */
  async settle(): Promise<void> {
    await this.tail
  }

  /** Drain the requested rounds one at a time. 逐轮排空被请求的推进。 */
  private async drain(): Promise<void> {
    this.running = true
    try {
      while (this.pending) {
        this.pending = false
        await this.work()
      }
    } finally {
      this.running = false
      this.tail = Promise.resolve()
    }
  }
}
