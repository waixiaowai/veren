/**
 * The one object that joins the runner and the character economy during Phase A: it
 * attaches the character surface, starts bounded trial runs, reports their terminal
 * outcomes, and is where every fail-loud decision about an incomplete character surface
 * lives. It is separate from the seam types so each file stays one responsibility.
 *
 * Phase A 期间把运行器与角色经济接起来的唯一对象：接线角色面、启动受限试用运行、回报终局结果，并承载所有关于
 * 不完整角色面的「大声失败」决定。它与会话接缝类型分文件，让每个文件保持单一职责。
 *
 * @module @veren/game-runner/economy-bridge
 */

import { mkdir } from 'node:fs/promises'
import type { Context } from '@deepseek-ai/cordis'
import type { Delivery, GoalRow, RunFence, RunRow, RunState } from '@veren/game-kernel'
import { failAtDeadline } from './economy-deadline.ts'
import type { GameCharacterService } from '@veren/game-character'
import {
  attachPluginEconomy, characterEconomyOf, runKeyOf, trialSeatOf,
  type CharacterEconomy, type EconomyAttachment, type EconomyFactsPort, type EconomyTrialInput, type EconomyTrialOutcome,
  type TrialSeat,
} from './character-economy.ts'
import { failTrialRun, trialPortsOf, type PluginFactsPort, type PluginScopeOutcome } from './license-scope.ts'
import { tokenTotalOf, writeOutcome } from './economy-outcome.ts'
import { absoluteWorkspace, seatFactOf, seatFromFact, SeatRegistry } from './economy-seats.ts'
import type { VerifyOutcome } from './verification.ts'

/** The narrow kernel reads and writes the economy bridge needs. 经济桥需要的窄内核读写面。 */
export interface BridgeKernel {
  readonly run: (runId: string) => Promise<{
    readonly state: string; readonly attempt: number; readonly createTime: number; readonly sessionId: string
    readonly goalId: string; readonly evidence: readonly string[]; readonly lastError: string
  } | undefined>
  readonly lastFact: (runId: string, kind: string) => Promise<Readonly<Record<string, unknown>> | undefined>
  readonly recordFact: (runId: string, kind: string, payload: string) => Promise<void>
  readonly fail: (runId: string, reason: string, fence: RunFence) => Promise<RunRow>
  /** Enumerate runs in the given non-terminal states, for the seat restore. 枚举给定非终局状态的运行，供席位恢复。 */
  readonly runsIn?: (states: readonly RunState[]) => Promise<readonly { readonly id: string }[]>
  /** The goal a deadline delivery needs for its business keys. 截止投递所需的、带业务键的目标。 */
  readonly goal?: (goalId: string) => Promise<GoalRow | undefined>
  /** Fail with a settlement delivery, so a deadline releases the business exactly once. 带结算投递判失败，截止因此恰好释放业务一次。 */
  readonly failWithDelivery?: (runId: string, reason: string, delivery: Delivery, fence: RunFence) => Promise<unknown>
}

/** What one bridge-attached run start returns. 一次经桥接启动的运行返回的内容。 */
export interface BridgeStartInput {
  readonly title: string
  readonly description: string
  readonly acceptance: readonly string[]
  readonly createdBy: string
  readonly workspace: string
  readonly budgetTokens: number
}

/** Everything the economy bridge needs from the runner service. 经济桥需要的运行器服务全部输入。 */
export interface BridgeDeps {
  readonly characterOf: () => GameCharacterService | undefined
  readonly facts: PluginFactsPort | undefined
  readonly snapshot: EconomyFactsPort | undefined
  readonly kernel: BridgeKernel
  readonly startGoal: (
    input: BridgeStartInput, bindSeat?: (runId: string) => void,
  ) => Promise<{ readonly runId: string; readonly goalId: string }>
  readonly containedVerify: (runId: string) => Promise<boolean>
  readonly joinedVerify: (runId: string) => Promise<VerifyOutcome>
  readonly release: (runId: string) => void
  /** Replay the outbox once, so the deadline settlement really reaches the business. 重放一次 outbox，截止结算真正到达业务。 */
  readonly replay: () => Promise<number>
  readonly ctx: Context
  /** The runner cwd an empty or relative workspace resolves against. 空或相对工作区解析所用的运行器 cwd。 */
  readonly cwd: string
  readonly log: (message: string) => void
}

/**
 * The one object that joins the two sides during Phase A: it attaches the character
 * economy, starts bounded trial runs, reports their terminal outcomes and is where every
 * fail-loud decision about an incomplete character surface lives.
 * Phase A 期间把两侧接起来的唯一对象：接线角色经济、启动受限试用运行、回报终局结果，并承载所有关于不完整
 * 角色面的「大声失败」决定。
 */
export class EconomyBridge {
  /** The character surface this deployment really has, once attached. 接线后本部署真正拥有的角色面。 */
  private surfaceValue: { readonly character: GameCharacterService; readonly surface: CharacterEconomy } | undefined
  /** One seat per bounded *run*, so the same person's two trials never overwrite each other. 每个受限*运行*一个席位，同一个人的两个试用因此不会互相覆盖。 */
  private readonly seats = new SeatRegistry()
  /** Runs whose terminal outcome already went back to the character side, so a repeat path cannot write twice. 已回传终局结果的运行；重复路径不会写第二次。 */
  private readonly reported = new Set<string>()

  /** @param deps - the character lookup, host facts, kernel ports and the runner's start/verify. 角色查询、宿主事实、内核端口与运行器启动/验收。 */
  constructor(private readonly deps: BridgeDeps) {}

  /** Attach the economy once; the returned status names what was missing. 接线一次经济；返回状态指出缺了什么。 */
  attach(): EconomyAttachment & { readonly surfaceWired: boolean } {
    const character = this.deps.characterOf()
    if (character === undefined) {
      this.deps.log('game-runner: no character service composed; the plugin-economy license path stays off')
      return { wired: false, missing: ['character service'], surfaceWired: false }
    }
    this.surfaceValue = { character, surface: characterEconomyOf(character) }
    const attachment = attachPluginEconomy({
      character, surface: this.surfaceValue.surface, facts: this.deps.facts, snapshot: this.deps.snapshot,
      trialRunner: { startTrial: async input => await this.startTrial(input) },
      report: outcome => { this.reportScopeOutcome(outcome) },
      recordFacts: async (runId, kind, payload) => { await this.deps.kernel.recordFact(runId, kind, payload) },
      trialSeatOf: personId => this.seatOf(personId), seatOfRun: runId => this.seatOfRun(runId), log: this.deps.log,
    })
    return { ...attachment, surfaceWired: true }
  }

  /**
   * Start one bounded real run: a trial or a test-case execution. It creates the goal in
   * the restricted workspace, dispatches the run, and persists the kind plus the trial or
   * test-case id. The seat lives until the run reaches a terminal state, so the plan and
   * the assembly both see the offered version.
   * 启动一次受限真实运行：试用或测试案例执行。它在受限工作区创建目标、派发运行，并持久化 kind 与试用/测试案例
   * id。席位存续到运行到达终局，因此计划与装配都看到商品版本。
   * @param input - the character side's bounded-run request.
   * @returns the real run and goal ids.
   */
  async startTrial(input: EconomyTrialInput): Promise<{ readonly runId: string; readonly goalId: string }> {
    if (this.surfaceValue === undefined) throw new Error('the plugin economy is not attached; a bounded run cannot start')
    const runKey = runKeyOf(input)
    if (runKey === '') throw new Error(`a ${input.kind} run needs its ${input.kind === 'trial' ? 'trial' : 'test-case'} id`)
    const workspaceRoot = absoluteWorkspace(this.deps.cwd, input.workspace)
    const seat = trialSeatOf(input, workspaceRoot)
    let boundRunId = ''
    try {
      await mkdir(workspaceRoot, { recursive: true })
      const started = await this.deps.startGoal({
        ...boundedGoalOf(input), createdBy: input.personId, workspace: workspaceRoot,
        budgetTokens: input.policy.trialTokens,
      }, runId => { boundRunId = runId; this.seats.add(runId, seat) })
      this.seats.add(started.runId, seat)
      await this.deps.kernel.recordFact(started.runId, 'run.pluginRun', JSON.stringify(seatFactOf(seat, input.workspace)))
      return started
    } catch (error: unknown) {
      this.seats.forget(boundRunId)
      throw error
    }
  }

  /** The seat of one exact run. 某个确切运行的席位。 */
  seatOfRun(runId: string): TrialSeat | undefined {
    return this.seats.seatOfRun(runId)
  }

  /** The most recently started seat of one person, for the legacy people-keyed callers. 某人最近启动的席位，供旧「按人」调用者使用。 */
  seatOf(personId: string): TrialSeat | undefined {
    return this.seats.seatOfPerson(personId)
  }

  /** Drop one run's seat without reporting anything, for a shutdown that already released it. 丢弃一个运行的席位而不回报，供已释放的 shutdown 使用。 */
  dropSeat(runId: string): void {
    this.seats.forget(runId)
  }

  /**
   * Rebuild the seats of every non-terminal run from its persisted `run.pluginRun` fact,
   * so a restarted process plans and assembles exactly what the run was started with.
   * 从落盘的 `run.pluginRun` 事实重建每个非终局运行的席位，重启后的进程因此按该运行启动时的原样计划与装配。
   * @returns how many seats were rebuilt.
   */
  async restoreSeats(): Promise<number> {
    if (this.deps.kernel.runsIn === undefined) return 0
    /** Call through the kernel object: its methods read \`this\`. 经内核对象调用：其方法读 \`this\`。 */
    const runs = await this.deps.kernel.runsIn(['leased', 'dispatched', 'observing', 'verifying', 'retryable', 'waiting'])
    let restored = 0
    for (const run of runs) {
      const fact = await this.deps.kernel.lastFact(run.id, 'run.pluginRun')
      const seat = seatFromFact(fact, this.deps.cwd)
      if (seat === undefined) continue
      this.seats.add(run.id, seat)
      restored += 1
    }
    return restored
  }

  /** Fail one run whose bounded deadline passed, then report the terminal outcome. 让超过受限截止时刻的运行失败，再回报终局结果。 */
  async expireTrial(runId: string): Promise<void> {
    const kernel = this.deps.kernel
    const run = await kernel.run(runId)
    const fact = await kernel.lastFact(runId, 'run.pluginRun')
    const kind = fact?.['kind'] === 'testcase' ? 'testcase' : 'trial'
    const reason = `${kind} deadline passed`
    const failed = run !== undefined && kernel.failWithDelivery !== undefined && kernel.goal !== undefined
      ? await failAtDeadline({
        /** Keep every kernel call on its owning object: the kernel reads `this`. 每次内核调用都经拥有者对象：内核方法读 `this`。 */
        goal: async goalId => await kernel.goal?.(goalId),
        failWithDelivery: async (id, why, delivery, fence) => await kernel.failWithDelivery?.(id, why, delivery, fence),
      }, { ...run, goalId: run.goalId }, runId, reason)
      : false
    if (!failed && run !== undefined) await failTrialRun(trialPortsOf(kernel, this.deps.release, this.deps.log), runId, reason)
    if (failed) {
      await this.deps.replay().catch(error => { this.deps.log(`replaying the deadline settlement failed: ${String(error)}`) })
      this.deps.release(runId)
    }
    await this.reportTerminal(runId, 'failed', reason)
  }

  /** Verify one contained run, then report a trial terminal state. 验收一次受限运行，再回报试用终局。 */
  async verifyContained(runId: string): Promise<boolean> {
    const passed = await this.deps.containedVerify(runId)
    await this.reportTerminal(runId)
    return passed
  }

  /** Verify one run once and report a trial terminal state. 验收一次运行并回报试用终局。 */
  async verifyJoined(runId: string): Promise<VerifyOutcome> {
    const outcome = await this.deps.joinedVerify(runId)
    await this.reportTerminal(runId)
    return outcome
  }

  /** Report one assembly refusal as the trial's failure; an installed seat is not terminal. 把一次装配拒绝作为试用失败回报；已安装席位不是终局。 */
  reportScopeOutcome(outcome: PluginScopeOutcome): void {
    if (outcome.status !== 'refused') return
    const runId = outcome.runId ?? outcome.record?.runId
    if (runId === undefined) return
    void this.reportTerminal(runId, 'failed', outcome.message ?? 'the licensed assembly was refused').catch(error => {
      this.deps.log(`reporting a refused assembly failed: ${String(error)}`)
    })
  }

  /** Report one run that just stopped or exhausted, so its trial never stays running forever. 回报刚停止或耗尽的运行，试用不会永远停留在 running。 */
  reportReleased(runId: string): void {
    void this.reportTerminal(runId).catch(error => { this.deps.log(`reporting a released run failed: ${String(error)}`) })
  }

  /** Report one run's terminal state to the character side, once per terminal run: trials and test cases go to their own outcome method. 把一次运行的终局状态回报给角色侧，每个终局运行一次：试用与测试案例各自走对应结果方法。 */
  private async reportTerminal(runId: string, statusHint?: EconomyTrialOutcome['status'], failureLog?: string): Promise<void> {
    if (this.reported.has(runId)) return
    /** Claim the run before the first await, so concurrent terminal paths report exactly once. 在首个 await 前认领运行，因此并发终局路径只上报一次。 */
    this.reported.add(runId)
    const surface = this.surfaceValue?.surface
    const fact = await this.deps.kernel.lastFact(runId, 'run.pluginRun')
    const kind = fact?.['kind']
    const runKey = typeof fact?.['runKey'] === 'string' ? fact['runKey'] : ''
    const run = surface === undefined ? undefined : await this.deps.kernel.run(runId)
    const status = statusHint ?? (run === undefined ? undefined : statusOf(run.state))
    if (surface === undefined || run === undefined || status === undefined || runKey === '' || (kind !== 'trial' && kind !== 'testcase')) {
      this.reported.delete(runId)
      return
    }
    const failure = failureLog !== undefined ? failureLog : run.lastError
    await writeOutcome(surface, {
      kind, runKey, runId, status, evidence: run.evidence, failure,
      tokens: tokenTotalOf(this.deps.ctx, run.sessionId), durationMs: Math.max(0, Date.now() - run.createTime),
    })
    this.seats.forget(runId)
  }
}

/** Map one run state onto a terminal trial status; non-terminal states have none. 把运行状态映射为终局试用状态；非终局无值。 */
function statusOf(state: string): EconomyTrialOutcome['status'] | undefined {
  if (state === 'completed') return 'completed'
  if (state === 'failed') return 'failed'
  if (state === 'stopped') return 'stopped'
  return undefined
}

/**
 * The deterministic goal one bounded run asks for. A trial must write trial-notes.md and a
 * test case must write testcase-notes.md, each with a real content check; the kernel
 * refuses a goal without acceptance, so this is never empty and never invented.
 * 一次受限运行要求的确定性目标。试用必须写 trial-notes.md，测试案例必须写 testcase-notes.md，各带真实内容
 * 检查；内核拒绝无验收项的目标，因此这里既不为空也不编造。
 * @param input - the bounded-run request.
 * @returns the title, the work description and the real acceptance items.
 */
export function boundedGoalOf(input: EconomyTrialInput): {
  readonly title: string
  readonly description: string
  readonly acceptance: readonly string[]
} {
  const tools = input.versionSpec.tools.map(tool => tool.name)
  const main = tools[0] ?? 'a declared tool'
  if (input.kind === 'trial') {
    return {
      title: `Trial: ${input.offerName}@${input.version}`,
      description: [
        `Run one small real task with the licensed tools of ${input.offerName}@${input.version}.`,
        `Call ${main}${tools.length > 1 ? ` (or one of: ${tools.join(', ')})` : ''}, then write the result into trial-notes.md:`,
        'state whether the call succeeded, quote what it returned, and name the limits this trial ran under',
        `(token budget ${input.policy.trialTokens}, ${input.policy.trialMinutes} minutes, restricted workspace only).`,
      ].join(' '),
      acceptance: ['file:trial-notes.md | contains:# '],
    }
  }
  const steps = (input.caseSteps ?? []).filter(step => step.trim() !== '')
  const expected = (input.caseExpected ?? '').trim()
  return {
    title: `Test case: ${input.offerName}@${input.version} #${input.testCaseId ?? ''}`,
    description: [
      steps.length > 0 ? `Reproduce this test case with ${main}: ${steps.join(' -> ')}.` : `Reproduce the described test case with ${main}.`,
      expected === '' ? '' : `Expected: ${expected}`,
      'Write the observed result into testcase-notes.md: state pass or fail, quote the tool output, and keep it inside the workspace.',
    ].filter(part => part !== '').join(' '),
    acceptance: ['file:testcase-notes.md | contains:# '],
  }
}

export { absoluteWorkspace } from './economy-seats.ts'
