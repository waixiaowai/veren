/**
 * The game kernel's wire-facing types: what a goal asks for, how one run moves,
 * and the two host seams the kernel depends on (execution and verification).
 *
 * 游戏内核的线上面类型：目标要求什么、一次运行如何移动，以及内核依赖的两个宿主接缝（执行与验收）。
 *
 * @module @veren/game-kernel/types
 */

/** How one run may move. 一次运行允许的状态。 */
export type RunState =
  | 'queued' | 'leased' | 'dispatched' | 'observing' | 'verifying'
  | 'completed' | 'revising' | 'waiting' | 'retryable' | 'stopped' | 'failed'

/** How one goal may move. 一个目标允许的状态。 */
export type GoalState = 'draft' | 'active' | 'completed' | 'stopped' | 'failed'

/** One persisted goal. 一个持久目标。 */
export interface GoalRow {
  readonly id: string
  readonly title: string
  readonly description: string
  /** Observable acceptance items; every run is verified against them. 可观察验收项；每次运行都按它验收。 */
  readonly acceptance: readonly string[]
  /** VC budget reserved for this goal; 0 means "no VC involved". 目标预算；0 表示不涉及 VC。 */
  readonly budgetVc: number
  /** Model-token budget reserved for this goal. 目标模型预算。 */
  readonly budgetTokens: number
  /** Stop conditions such as max runs or consecutive failures. 停止条件，如最大运行数与连续失败数。 */
  readonly stopConditions: StopConditions
  readonly status: GoalState
  readonly revision: number
  readonly createdBy: string
  readonly workspace: string
  /** Caller metadata, e.g. the quest a goal fulfils; never used to skip verification. 调用方元数据，例如目标对应的委托；绝不用来跳过验收。 */
  readonly metadata: Readonly<Record<string, string>>
  readonly createTime: number
  readonly updateTime: number
}

/** When a goal must stop trying. 目标何时停止尝试。 */
export interface StopConditions {
  /** Maximum runs started for this goal; 0 means unlimited. 本目标最多启动的运行数；0 表示不限。 */
  readonly maxRuns: number
  /** Consecutive failed runs that stop the goal. 连续失败多少次后停止目标。 */
  readonly maxConsecutiveFailures: number
}

/** One persisted run of one goal. 一个目标的一次持久运行。 */
export interface RunRow {
  readonly id: string
  readonly goalId: string
  readonly goalRevision: number
  readonly state: RunState
  /** How many times this run has been leased; a reclaim is a new attempt. 本运行被租用的次数；重领即新尝试。 */
  readonly attempt: number
  /** Epoch millis until which the current lease is valid. 当前租约有效的截止毫秒。 */
  readonly leaseUntil: number
  readonly sessionId: string
  /** Unique per goal revision, so activation can never create a second run. 每个目标版本唯一，激活不会创建第二次运行。 */
  readonly idempotencyKey: string
  readonly lastError: string
  readonly evidence: readonly string[]
  readonly createTime: number
  readonly updateTime: number
}

/** One append-only transition fact. 一条只追加的状态转移事实。 */
export interface RunEventRow {
  readonly id: string
  readonly runId: string
  readonly kind: string
  readonly payload: string
  readonly createTime: number
}

/** What the worker needs to start real execution. 执行者启动真实运行所需的信息。 */
export interface DispatchInput {
  readonly run: RunRow
  readonly goal: GoalRow
}

/** The real execution seam: create or resume an agent session and deliver the work. 真实执行接缝：创建或恢复会话并投递工作。 */
export interface Worker {
  /**
   * Start or resume real execution for one run.
   * @param input - the run and its goal.
   * @returns the host session id that will produce evidence.
   */
  dispatch(input: DispatchInput): Promise<{ readonly sessionId: string }>
}

/** The verification seam: deterministic checks first, human acceptance otherwise. 验收接缝：先确定性检查，否则人工验收。 */
export interface Verifier {
  /**
   * Judge one observed run against its acceptance items.
   * @param input - the run and its goal.
   * @returns whether it passed and the evidence that supports the verdict.
   */
  verify(input: DispatchInput): Promise<{ readonly passed: boolean; readonly evidence: readonly string[] }>
}

/** The kernel's own configuration. 内核自身配置。 */
export interface KernelConfig {
  /** How long one lease is valid before another worker may reclaim the run. 一次租约的有效时长。 */
  readonly leaseMs: number
  /** How many attempts one run may accumulate before it is failed. 一次运行允许的尝试次数。 */
  readonly maxAttempts: number
}

/** The defaults the kernel starts from. 内核的起始默认值。 */
export const DEFAULT_KERNEL_CONFIG: KernelConfig = { leaseMs: 60_000, maxAttempts: 3 }
