/**
 * The runner's test host: a real kernel over a temporary SQLite file, the real
 * runner service, and only the host seams a unit test can own (session store,
 * session controller, character). The controller mimics the host's official
 * recovery path — it resolves a persisted session id or says `session/not-found` —
 * so the recovery behaviour is exercised through the same seam the deployment uses.
 *
 * 运行器的测试宿主：临时 SQLite 文件上的真实内核、真实运行服务，以及只有单测能拥有的宿主接缝
 * （会话存储、会话控制器、角色）。控制器模仿宿主正式恢复路径——按持久会话 id 解析或回答
 * `session/not-found`——因此恢复行为走的是部署所用的同一接缝。
 *
 * @module @veren/game-runner/tests/host
 */

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context, Service } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { DataSource } from '@veren/orm'
import '@veren/orm/driver/sqlite'
import {
  GameKernel, KERNEL_ENTITIES,
  type KernelConfig, type Planner, type RunRow, type TickResult, type Worker,
} from '@veren/game-kernel'
import { GameRunnerService, installLicenseSeams, type StartGoalResult } from '../src/index.ts'
import type { EconomyFactsPort, EconomyLicense, EconomyTestCaseOutcome, EconomyTrialOutcome, EconomyTrialRunner } from '../src/character-economy.ts'

/** The tools a fake agent starts with. 假 agent 起始携带的工具。 */
const BASE_TOOLS = ['edit', 'glob', 'grep', 'pwsh', 'read', 'todo_write', 'web_search', 'write'] as const

/** One fake Agent whose restriction is observable after the fact. 一个限制可事后观察的假 Agent。 */
export interface FakeAgent {
  readonly agent: Agent
  /** The tool names this agent scope exposes right now. 该 agent 作用域当前可见的工具名。 */
  visible(): readonly string[]
  /** How many restrictions were lifted. 已解除多少条限制。 */
  liftCount(): number
  /** The work messages delivered to this agent. 投递给该 agent 的工作消息。 */
  readonly messages: string[]
}

/** Create one fake Agent for a session id. 为一个会话 id 创建假 Agent。 */
export function fakeAgentOf(sessionId: string, liftLog?: string[]): FakeAgent {
  const messages: string[] = []
  const scope = toolScopeOf((): void => { liftLog?.push(sessionId) })
  const agent = {
    session: { id: sessionId },
    followup: (message: UserMessageLike): void => { messages.push(textOf(message)) },
    ctx: {
      get: (key: string): typeof scope.face | undefined => key === 'tools' ? scope.face : undefined,
      /** Install one fake plugin module into this fake scope, as the real agent ctx would. 把一个假插件模块装进这个假作用域，如同真实 agent ctx。 */
      plugin: async (module: { readonly apply?: (pluginCtx: { readonly tools: typeof scope.face }) => void }, _config?: unknown): Promise<{ dispose: () => void }> => {
        const capture = scope.capture()
        module.apply?.({ tools: scope.face })
        const uninstallers = capture.end()
        return { dispose: (): void => { for (const uninstall of [...uninstallers].reverse()) uninstall() } }
      },
    },
  } as unknown as Agent
  return { agent, visible: scope.visible, liftCount: scope.liftCount, messages }
}

/** The shape of one delivered user message this host reads. 本宿主读取的已投递用户消息形状。 */
interface UserMessageLike {
  readonly content?: readonly { readonly text?: string }[]
}

/** Read the text of one delivered message. 读取一条已投递消息的文本。 */
function textOf(message: UserMessageLike): string {
  return (message.content ?? []).map(part => part.text ?? '').join('')
}

/** A mutable tool face with an observable restriction lifter. 带可观察解除动作的可变工具面。 */
function toolScopeOf(onLift: () => void): {
  readonly face: unknown
  visible(): readonly string[]
  liftCount(): number
  capture(): { end(): (() => void)[] }
} {
  let visible: readonly string[] = BASE_TOOLS
  let lifts = 0
  /** Both enumeration names a tool service may expose. 工具服务可能暴露的两个枚举名。 */
  const enumerate = (): readonly { readonly name: string }[] => visible.map(name => ({ name }))
  const face = {
    definitions: enumerate,
    schemas: enumerate,
    /** Register one tool into this fake scope and return the disposer that removes it. 把一个工具注册进这个假作用域并返回移除它的释放器。 */
    register: (definition: { readonly name: string }): (() => void) => {
      const before = visible
      visible = [...new Set([...visible, definition.name])].sort()
      return (): void => { visible = before }
    },
    restrict: (filter: { readonly deny?: readonly string[] }): (() => void) => {
      const before = visible
      const denied = new Set(filter.deny ?? [])
      visible = before.filter(name => !denied.has(name))
      return (): void => { visible = before; lifts += 1; onLift() }
    },
  }
  /** Collect the registrations one plugin makes, so its fake fiber disposal can remove them again. 收集一个插件做出的注册，使其假光纤销毁能再次移除。 */
  const capture = (): { end(): () => void[] } => {
    const collected: (() => void)[] = []
    const original = face.register
    face.register = (definition: { readonly name: string }): (() => void) => {
      const uninstall = original(definition)
      collected.push(uninstall)
      return uninstall
    }
    return { end: (): (() => void)[] => { face.register = original; return collected } }
  }
  return { face, visible: () => visible, liftCount: () => lifts, capture }
}

/** The Loader stub: the runner's host facts adapters need one to exist. Loader 桩：运行器的宿主事实适配器需要它存在。 */
export class FakeLoaderService extends Service {
  /** @param ctx - the owning context. 所属上下文。 */
  constructor(ctx: Context) {
    super(ctx, 'loader')
  }

  /** A unit-test host has no Loader entries. 单测宿主没有 Loader entry。 */
  entries(): readonly { readonly options: { readonly name: string }; readonly disabled: boolean }[] {
    return []
  }
}

/** The session store stub: what a dispatch confirms and what liveness reads. 会话存储桩：确认投递与读取存活。 */
export class FakeSessionsService extends Service {
  private readonly live = new Map<string, { readonly id: string }>()

  /** @param ctx - the owning context. 所属上下文。 */
  constructor(ctx: Context) {
    super(ctx, 'sessions')
  }

  /** Mark one session as loaded in this process. 标记一个会话已在本进程加载。 */
  attach(sessionId: string): void {
    this.live.set(sessionId, { id: sessionId })
  }

  /** Mark one session as gone, as an unloaded host would. 标记会话已消失（宿主已卸载）。 */
  detach(sessionId: string): void {
    this.live.delete(sessionId)
  }

  /** @returns the loaded session, when this process has it. 已加载的会话（若本进程有）。 */
  get(sessionId: string): { readonly id: string } | undefined {
    return this.live.get(sessionId)
  }

  /** Pretend persistence acknowledged the delivered message. 假装持久化确认了投递消息。 */
  async flush(_session: unknown): Promise<boolean> {
    return true
  }
}

/** The shared host facts a test reads and configures. 测试读取与配置的共享宿主事实。 */
export interface HostState {
  readonly sessions: FakeSessionsService
  /** Fake agents the controller can resolve, by session id. 控制器能解析的假 agent，按会话 id 索引。 */
  readonly agents: Map<string, FakeAgent>
  /** Sessions the host explicitly denies. 宿主明确否认的会话。 */
  readonly missing: Set<string>
  /** Refusals by session id, as stable codes. 按会话 id 的拒绝，使用稳定码。 */
  readonly refusals: Map<string, string>
  /** Session ids the controller created, in order. 控制器创建的会话 id（按序）。 */
  readonly creates: string[]
  /** Session ids the controller was asked to resolve, in order. 控制器被请求解析的会话 id（按序）。 */
  readonly resolves: string[]
  /** When set, `create` waits for it before minting a session. 设置后 create 会等它再创建会话。 */
  createGate: Promise<void> | undefined
  /** Settlement payloads the character accepted, in order. 角色接受的结算载荷（按序）。 */
  readonly settlements: string[]
  /** Business keys the character released for a stopped goal, in order. 角色为被停止目标释放的业务键（按序）。 */
  readonly cancellations: string[]
  /** When set, `settle` waits for it before recording. 设置后 settle 会等它再记录。 */
  settleGate: Promise<void> | undefined
  /** When true, the character's plan read throws, as a broken plan seam would. 为真时角色计划读取抛错，如同坏掉计划接缝。 */
  planFails: boolean
  /** What the runner wired into the character stub. 运行器接线到角色桩上的东西。 */
  factsPort: EconomyFactsPort | undefined
  trialRunner: EconomyTrialRunner | undefined
  /** Draft refreshes the runner asked for. 运行器请求的草稿刷新次数。 */
  refreshCalls: number
  /** When true, the draft refresh refuses. 为真时草稿刷新被拒。 */
  refreshFails: boolean
  /** The licenses the character stub reports. 角色桩报告的授权。 */
  licenses: readonly EconomyLicense[]
}

/** The session controller stub: official recovery, explicit not-found, and creates. 会话控制器桩：正式恢复、明确 not-found 与创建。 */
export class FakeSessionControllerService extends Service {
  /**
   * @param ctx - the owning context.
   * @param state - the shared host facts.
   */
  constructor(ctx: Context, private readonly state: HostState) {
    super(ctx, 'sessionController')
  }

  /** Mint one session and publish its agent, as a fresh conversation would. 创建一个会话并发布其 agent。 */
  async create(_input: { readonly cwd: string; readonly agentPreset?: string }): Promise<{ readonly sessionId: string }> {
    if (this.state.createGate !== undefined) await this.state.createGate
    const sessionId = `session-created-${String(this.state.creates.length + 1)}`
    this.state.creates.push(sessionId)
    this.state.agents.set(sessionId, fakeAgentOf(sessionId))
    this.state.sessions.attach(sessionId)
    return { sessionId }
  }

  /** Model selection is a no-op in this host. 本宿主的模型选择是空操作。 */
  async selectModel(_input: { readonly sessionId: string }): Promise<void> {}

  /** Resolve one persisted session, or answer with a stable code. 解析一个持久会话，或以稳定码回答。 */
  async resolveAgent(sessionId: string): Promise<{ readonly agent: Agent } | { readonly error: { readonly code: string; readonly message: string } }> {
    this.state.resolves.push(sessionId)
    const refusal = this.state.refusals.get(sessionId)
    if (refusal !== undefined) return { error: { code: refusal, message: `refused with ${refusal}` } }
    const found = this.state.agents.get(sessionId)
    if (found === undefined) return { error: { code: 'session/not-found', message: `session ${sessionId} not found` } }
    this.state.sessions.attach(sessionId)
    return { agent: found.agent }
  }}

/** The character stub: a real plan the runner persists and a settlement sink. 角色桩：运行器持久化的真实计划与结算汇点。 */
export class FakeCharacterService extends Service {
  /**
   * @param ctx - the owning context.
   * @param state - the shared host facts.
   */
  constructor(ctx: Context, private readonly state: HostState) {
    super(ctx, 'gameCharacter')
  }

  /** No installed packages in this host. 本宿主没有已安装包。 */
  installedPackages(): readonly string[] {
    return []
  }

  /** Record the host facts adapter the runner wires; the smoke test reads it back. 记录运行器注入的宿主事实适配器；冒烟用例据此回读。 */
  usePluginFacts(port: EconomyFactsPort): void {
    this.state.factsPort = port
  }

  /** Record the trial runner port the runner wires. 记录运行器注入的试用运行器端口。 */
  useTrialRunner(port: EconomyTrialRunner): void {
    this.state.trialRunner = port
  }

  /** Refresh drafts once, recording the call; a configured failure is a real throw. 刷新一次草稿并记录调用；配置的失败是真抛出。 */
  async refreshPluginDrafts(): Promise<unknown> {
    this.state.refreshCalls += 1
    if (this.state.refreshFails) throw new Error('the character draft refresh refused')
    return {
      observed: this.state.licenses.length, draftsCreated: 0, draftsUpdated: 0,
      skippedBase: [], pendingOwner: [], unknown: {},
    }
  }

  /** The economy read and outcome surface the runner calls. 运行器调用的经济读取与结果面。 */
  get plugins(): {
    licensesOf: (personId: string) => Promise<readonly EconomyLicense[]>
    reportTrialOutcome: (outcome: EconomyTrialOutcome) => Promise<void>
    reportTestCaseOutcome: (outcome: EconomyTestCaseOutcome) => Promise<void>
  } {
    return {
      licensesOf: async () => this.state.licenses,
      reportTrialOutcome: async () => {},
      reportTestCaseOutcome: async () => {},
    }
  }

  /** No seeded quests in this host. 本宿主没有种子委托。 */
  catalog(): { readonly quests: readonly { readonly id: string; readonly acceptance: readonly string[] }[] } {
    return { quests: [] }
  }

  /**
   * A plan whose required tools are all granted by the base surface, so the run
   * really installs and restricts without a deployment-specific equipment package.
   * 一份所需工具全部由基础工具面提供的计划，因此运行真的会安装并限制，而不需要部署专属装备包。
   */
  get reads(): {
    plan: () => Promise<{
      fingerprint: string; tokenBudget: number; steps: readonly string[]
      assets: readonly { id: string; label: string; slot: string }[]
      skills: readonly { skillId: string; level: number; installRef: string }[]
      refused: readonly { id: string; label: string; reason: string }[]
    }>
    state: (personId: string) => Promise<{
      profession: string; attributes: { readonly focus: number }
      skills: readonly { skillId: string; level: number }[]
    }>
  } {
    return {
      state: async personId => ({
        profession: 'researcher', attributes: { focus: 500 }, skills: [],
      }),
      plan: async () => {
        if (this.state.planFails) throw new Error('the character plan seam is broken')
        return {
          fingerprint: 'f'.repeat(32), tokenBudget: 1_000, steps: ['outline'],
          assets: [], skills: [], refused: [],
        }
      },
    }
  }

  /** The settlement surface the outbox replayer calls. 重放器调用的结算面。 */
  get settlements(): {
    settle: (payload: Readonly<Record<string, string>>) => Promise<void>
    cancelBusinessForGoal: (owner: string, metadata: Readonly<Record<string, string>>, reason: string) => Promise<readonly string[]>
  } {
    return {
      settle: async (payload: Readonly<Record<string, string>>): Promise<void> => {
        if (this.state.settleGate !== undefined) await this.state.settleGate
        this.state.settlements.push(payload['runId'] ?? '')
      },
      cancelBusinessForGoal: async (owner: string, metadata: Readonly<Record<string, string>>, reason: string): Promise<readonly string[]> => {
        const keys = [metadata['questId'], metadata['contractId'], metadata['projectId']]
          .filter((value): value is string => value !== undefined && value !== '')
        for (const key of keys) this.state.cancellations.push(`${key}@${owner}:${reason}`)
        return keys
      },
    }
  }

  /** The metrics sink, which this host only needs to accept. 本宿主只需接受即可的指标汇点。 */
  get metrics(): { record: () => Promise<void> } {
    return { record: async (): Promise<void> => {} }
  }
}

/** The kernel service stub over the kernel the host test built. 承载宿主测试所建内核的内核服务桩。 */
export class FakeKernelService extends Service {
  readonly kernel: GameKernel

  /**
   * @param ctx - the owning context.
   * @param config - carries the already-built kernel.
   */
  constructor(ctx: Context, config: { readonly kernel: GameKernel }) {
    super(ctx, 'gameKernel')
    this.kernel = config.kernel
  }
}

/** A kernel that counts dispatches and the peak overlap of ticks. 统计派发次数与 tick 峰值重叠的内核。 */
export class CountingKernel extends GameKernel {
  tickCalls = 0
  activeTicks = 0
  peakTicks = 0

  /** Count one dispatch and the tick overlap it reached. 记录一次派发及其达到的 tick 重叠。 */
  override async tick(worker: Worker, planner: Planner): Promise<TickResult> {
    this.tickCalls += 1
    this.activeTicks += 1
    this.peakTicks = Math.max(this.peakTicks, this.activeTicks)
    try {
      return await super.tick(worker, planner)
    } finally {
      this.activeTicks -= 1
    }
  }
}

/** How one test host is booted. 测试宿主的启动方式。 */
export interface HostOptions {
  readonly leaseMs?: number
  readonly maxAttempts?: number
  readonly backoffMs?: number
  readonly maxBackoffMs?: number
  /** Reuse this location, simulating a restart over the same database. 复用该位置，模拟同一数据库上的重启。 */
  readonly reuse?: { readonly directory: string; readonly database: string }
  /** Boot without the character service, to prove the economy wiring waits for it. 不带角色服务启动，用于证明经济接线会等它。 */
  readonly withoutCharacter?: boolean
  /** Boot without the default licence seams, to prove a bare deployment fails loud. 不带默认 license 接缝启动，用于证明裸部署大声失败。 */
  readonly withoutLicenseSeams?: boolean
}

/** One booted test host. 一个已启动的测试宿主。 */
export interface TestHost {
  readonly kernel: CountingKernel
  readonly service: GameRunnerService
  readonly state: HostState
  readonly directory: string
  readonly database: string
  readonly ctx: Context
  /** Close the context and the database, keeping the files. 关闭上下文与数据库，保留文件。 */
  dispose(): Promise<void>
  /** Remove the temporary directory. 删除临时目录。 */
  cleanup(): Promise<void>
  /** Reboot over the same database file. 在同一数据库文件上重启。 */
  restart(): Promise<TestHost>
}

/** Load one plugin and wait for its activation. 加载一个插件并等待其激活。 */
async function load(ctx: Context, plugin: unknown, config?: unknown): Promise<void> {
  const fiber = ctx.plugin(plugin as never, config as never)
  await fiber.await()
}

/** Read one provided service. 读取一个已提供的服务。 */
function serviceOf<Value>(ctx: Context, name: string): Value {
  return ctx.get(name) as unknown as Value
}

/**
 * Boot one test host.
 * @param options - lease, attempt and reuse settings.
 * @returns the booted host.
 */
export async function bootHost(options: HostOptions = {}): Promise<TestHost> {
  const directory = options.reuse?.directory ?? await mkdtemp(join(tmpdir(), 'game-runner-host-'))
  const database = options.reuse?.database ?? join(directory, 'kernel.sqlite')
  const source = new DataSource({
    type: 'sqlite', filename: database, entities: [...KERNEL_ENTITIES], synchronize: true,
  })
  await source.initialize()
  const kernel = new CountingKernel(source, kernelConfigOf(options))
  const ctx = new Context()
  await load(ctx, FakeSessionsService)
  const sessions = serviceOf<FakeSessionsService>(ctx, 'sessions')
  const state: HostState = {
    sessions, agents: new Map(), missing: new Set(), refusals: new Map(),
    creates: [], resolves: [], createGate: undefined, settlements: [], cancellations: [], settleGate: undefined, planFails: false,
    factsPort: undefined, trialRunner: undefined, refreshCalls: 0, refreshFails: false, licenses: [],
  }
  await load(ctx, FakeSessionControllerService, state)
  if (options.withoutCharacter !== true) await load(ctx, FakeCharacterService, state)
  await load(ctx, FakeKernelService, { kernel })
  if (options.withoutLicenseSeams !== true) installDefaultLicenseSeams()
  const runner = ctx.plugin(GameRunnerService as never, { cwd: directory, pumpMs: 60_000 } as never)
  await runner.await()
  const service = serviceOf<GameRunnerService>(ctx, 'gameRunner')
  return hostOf({ kernel, service, state, directory, database, ctx, source, runner, options })
}

/** The kernel configuration one boot resolved. 一次启动解析出的内核配置。 */
function kernelConfigOf(options: HostOptions): KernelConfig {
  return {
    leaseMs: options.leaseMs ?? 150,
    maxAttempts: options.maxAttempts ?? 3,
    backoffMs: options.backoffMs ?? 5,
    maxBackoffMs: options.maxBackoffMs ?? 10,
  }
}

/** Build the host handle over already-booted parts. 在已启动的部件上构造宿主句柄。 */
function hostOf(parts: {
  readonly kernel: CountingKernel
  readonly service: GameRunnerService
  readonly state: HostState
  readonly directory: string
  readonly database: string
  readonly ctx: Context
  readonly source: DataSource
  readonly runner: { dispose(): Promise<void> }
  readonly options: HostOptions
}): TestHost {
  let closed = false
  const close = async (): Promise<void> => {
    if (closed) return
    closed = true
    await parts.runner.dispose()
    await parts.source.destroy()
  }
  const host: TestHost = {
    kernel: parts.kernel,
    service: parts.service,
    state: parts.state,
    directory: parts.directory,
    database: parts.database,
    ctx: parts.ctx,
    dispose: close,
    cleanup: async (): Promise<void> => {
      installLicenseSeams(undefined)
      await close()
      await rm(parts.directory, { recursive: true, force: true })
    },
    restart: async (): Promise<TestHost> => {
      await close()
      return await bootHost({ ...parts.options, reuse: { directory: parts.directory, database: parts.database } })
    },
  }
  return host
}

/** Start one goal and dispatch its first run. 启动一个目标并派发其首个运行。 */
export async function startRun(
  host: TestHost, workspace?: string, acceptance: readonly string[] = ['out.md'],
): Promise<StartGoalResult> {
  return await host.service.start({
    title: 'write the report', description: 'produce the accepted file', acceptance,
    createdBy: 'person-a', ...workspace === undefined ? {} : { workspace },
  })
}

/** Read one run, failing the test when it vanished. 读取一次运行；不存在即让测试失败。 */
export async function runNow(host: TestHost, runId: string): Promise<RunRow> {
  const run = await host.kernel.run(runId)
  if (run === undefined) throw new Error(`no run ${runId}`)
  return run
}

/** Wait for the real clock the pump compares leases against. 等待泵比较租约所用的真实时钟。 */
export async function wait(millis: number): Promise<void> {
  await new Promise<void>(resolve => setTimeout(resolve, millis))
}

/** Install the default test licence seams; a direct-worker spec calls this before dispatching. 安装默认测试 license 接缝；直接构造执行者的用例在派发前调用它。 */
export function installDefaultLicenseSeams(): void {
  installLicenseSeams(defaultLicenseSeams())
}

/** The default licence seams of a test host: a real snapshot with no licensed plugin, so runs still plan and assemble a preset-only surface. 测试宿主的默认 license 接缝：真实快照但没有已授权插件，运行因此仍可计划并装配仅预设的作用面。 */
function defaultLicenseSeams() {
  return {
    snapshotOf: async (personId: string) => ({
      personId, preset: 'standard', profession: 'researcher', focus: 500, licenses: [], skills: [],
    }),
    facts: { installed: async () => undefined },
  }
}
