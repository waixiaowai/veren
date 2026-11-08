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
  /** Epoch millis before which a retryable run must not be claimed; 0 means now. 重试运行最早可领取毫秒；0 表示立即。 */
  readonly nextAttemptAt: number
  /** The workspace snapshot taken just before dispatch; absent when never dispatched. 派发前取的工作区快照；未派发时为空。 */
  readonly snapshot: WorkspaceSnapshot | undefined
  /** The execution plan handed to the worker; absent when never planned. 交给执行者的执行计划；未计划时为空。 */
  readonly plan: RunPlan | undefined
  readonly createTime: number
  readonly updateTime: number
}

/** One file in the pre-dispatch workspace snapshot. 派发前工作区快照中的一个文件。 */
export interface SnapshotFile {
  readonly path: string
  readonly size: number
  /** SHA-256 of the bytes when the file is under the hashing cap. 文件未超哈希上限时的 SHA-256。 */
  readonly hash: string
  readonly mtimeMs: number
}

/** What one workspace looked like just before the run was dispatched. 一次运行派发前工作区的样子。 */
export interface WorkspaceSnapshot {
  readonly workspace: string
  readonly takenAt: number
  readonly files: readonly SnapshotFile[]
}

/** The plan fingerprint and the budget a worker must respect. 执行者必须遵守的计划指纹与预算。 */
export interface RunPlan {
  readonly fingerprint: string
  readonly tokenBudget: number
  /** The steps the run may ask the model for. 本次运行可要求的步骤。 */
  readonly steps: readonly string[]
  /** The equipped assets this run may use, with the capability each one grants. 本次运行可用的已装备资产及其能力。 */
  readonly assets?: readonly { readonly id: string; readonly label: string; readonly slot: string; readonly capability?: string }[]
  /** The skills that entered the run's tool scope. 进入运行工具作用域的技能。 */
  readonly skills?: readonly { readonly skillId: string; readonly level: number; readonly installRef: string }[]
  /** The equipped assets that were refused, with the reason. 被拒的已装备资产及原因。 */
  readonly refused?: readonly { readonly id: string; readonly label: string; readonly reason: string }[]
}

/** One append-only transition fact. 一条只追加的状态转移事实。 */
export interface RunEventRow {
  readonly id: string
  readonly runId: string
  readonly kind: string
  readonly payload: string
  readonly createTime: number
}

/** One outbox delivery: a business effect delivered exactly once across databases. 一次 outbox 投递：跨库恰好一次的业务效果。 */
export interface OutboxRow {
  readonly id: string
  readonly kind: string
  readonly reference: string
  readonly payload: Readonly<Record<string, string>>
  /** `cancelled` is a terminal row a player stop wrote: replay never delivers it. `cancelled` 是玩家停止写入的终态行，重放绝不投递。 */
  readonly status: 'pending' | 'delivered' | 'failed' | 'cancelled'
  readonly attempts: number
  readonly lastError: string
  readonly createTime: number
  readonly updateTime: number
}

/** What the worker needs to start real execution. 执行者启动真实运行所需的信息。 */
export interface DispatchInput {
  readonly run: RunRow
  readonly goal: GoalRow
}

/**
 * How one dispatch obtained the host session it will drive. The worker reports it so
 * a fresh session is never created silently: `created-after-missing` says the host
 * genuinely denied the persisted id.
 * 一次派发如何取得它将驱动的宿主会话。执行者报告该结论，因此新建会话绝不静默：`created-after-missing`
 * 表示宿主确实不认那个持久 id。
 */
export interface DispatchRecovery {
  /** `live`: an already running Agent; `resumed`: the persisted log reloaded; `created`: no prior session; `created-after-missing`: the host denied the persisted id. */
  readonly kind: 'live' | 'resumed' | 'created' | 'created-after-missing'
  /** The persisted session id the run named; empty on the first dispatch. 运行此前记录的会话 id；首次派发为空。 */
  readonly previousSessionId: string
  /** The concrete reason this dispatch ended in this outcome. 本结论的具体原因。 */
  readonly reason: string
}

/** What one dispatch produced. 一次派发的结果。 */
export interface DispatchResult {
  /** The host session that will produce evidence. 将产出证据的宿主会话。 */
  readonly sessionId: string
  /** How that session was obtained; absent when the worker does not report it. 该会话如何取得；执行者不报告时为空。 */
  readonly recovery?: DispatchRecovery
}

/** The real execution seam: create or resume an agent session and deliver the work. 真实执行接缝：创建或恢复会话并投递工作。 */
export interface Worker {
  /**
   * Start or resume real execution for one run.
   * @param input - the run and its goal, already carrying its snapshot and plan.
   * @returns the host session id that will produce evidence and how it was obtained.
   */
  dispatch(input: DispatchInput): Promise<DispatchResult>
}

/** How one workspace is snapshotted and one run verified. 如何取工作区快照并验收一次运行。 */
export interface WorkspaceReader {
  /** Take a workspace snapshot, bounded by the given caps. 按给定上限取工作区快照。 */
  snapshot(workspace: string): Promise<WorkspaceSnapshot>
  /** Hash one file now, or undefined when it is gone. 现在对文件求哈希；不存在时为空。 */
  hashOf(workspace: string, path: string): Promise<string | undefined>
}

/** The verification seam: deterministic checks first, human acceptance otherwise. 验收接缝：先确定性检查，否则人工验收。 */
export interface Verifier {
  /**
   * Judge one observed run against its acceptance items.
   * @param input - the run, its goal and the pre-dispatch snapshot.
   * @returns whether it passed and the evidence that supports the verdict.
   */
  verify(input: DispatchInput, snapshot: WorkspaceSnapshot | undefined): Promise<{ readonly passed: boolean; readonly evidence: readonly string[] }>
}

/** The kernel's own configuration. 内核自身配置。 */
export interface KernelConfig {
  /** How long one lease is valid before another worker may reclaim the run. 一次租约的有效时长。 */
  readonly leaseMs: number
  /** How many attempts one run may accumulate before it is failed. 一次运行允许的尝试次数。 */
  readonly maxAttempts: number
  /** The first retry backoff, doubled per attempt. 首次重试退避，按尝试次数翻倍。 */
  readonly backoffMs: number
  /** The cap a retry backoff may reach. 重试退避的上限。 */
  readonly maxBackoffMs: number
}

/** The defaults the kernel starts from. 内核的起始默认值。 */
export const DEFAULT_KERNEL_CONFIG: KernelConfig = {
  leaseMs: 60_000, maxAttempts: 3, backoffMs: 15_000, maxBackoffMs: 300_000,
}

/** Compute the epoch millis before which attempt N may not run again. 计算第 N 次尝试最早可再次运行的毫秒。 */
export function backoffUntil(now: number, attempt: number, config: KernelConfig): number {
  const factor = 2 ** Math.max(0, attempt - 1)
  return now + Math.min(config.maxBackoffMs, config.backoffMs * factor)
}

// The call contracts: what a caller supplies and what a tick or verdict produced.
// 调用契约：调用方提供什么，以及一次 tick 或裁决产出什么。
/** What a caller supplies to create one goal. 创建目标时调用方提供的内容。 */
export interface CreateGoalInput {
  readonly title: string
  readonly description: string
  readonly acceptance: readonly string[]
  readonly budgetVc?: number
  readonly budgetTokens?: number
  readonly stopConditions?: Partial<StopConditions>
  readonly createdBy: string
  readonly workspace?: string
  readonly metadata?: Readonly<Record<string, string>>
}

/** One dispatch input a planner resolves before the worker sees it. 执行者见到之前由计划者解析出的派发输入。 */
export interface PlannerInput {
  readonly goal: GoalRow
  readonly run: RunRow
  readonly workspace: string
}

/** The planning seam: turn one goal into the plan and acceptance a run must honour. 计划接缝：把一个目标变成运行必须遵守的计划与验收项。 */
export interface Planner {
  /**
   * Resolve the acceptance and the execution plan for one dispatch.
   * @param input - the goal, the run and the workspace.
   * @returns the acceptance items to verify against and the plan to hand the worker.
   */
  plan(input: PlannerInput): Promise<{ readonly acceptance: readonly string[]; readonly plan: RunPlan }>
}

/** What one tick produced. 一次 tick 的结果。 */
export type TickResult =
  | { readonly kind: 'idle' }
  | { readonly kind: 'dispatched'; readonly run: RunRow }
  | { readonly kind: 'failed'; readonly runId: string; readonly error: string }

/** One outbox delivery row: the effect kind plus its machine-readable payload. 一条 outbox 投递行：效果类型加机器可读载荷。 */
export interface Delivery {
  readonly kind: string
  readonly payload: Readonly<Record<string, string>>
}

/** The verifier's actual verdict, which the delivery is built from. 验收器真正得出的结论，投递行由它构造。 */
export interface VerifyVerdict {
  readonly runId: string
  readonly passed: boolean
  readonly evidence: readonly string[]
}

/** Build the delivery row from the verdict that was actually reached. 按真正得出的结论构造投递行。 */
export type DeliveryFactory = (verdict: VerifyVerdict) => Delivery
