/**
 * The real execution seam: turn one claimed run into a real, restricted Agent
 * session with a work message, exactly as the host's own startup path does.
 *
 * The worker resumes the run's persisted session when it still exists and creates a
 * fresh one otherwise, binds the session to the run's person before the first turn,
 * and writes an attempt-stamped message so a retry can never look like a second
 * delivery of the same attempt. It never declares success: observation and
 * verification are separate steps.
 *
 * 真实执行接缝：把一次已领取的运行变成一个真实、受限的 Agent 会话并投递工作消息，与宿主自身启动路径一致。
 *
 * 执行者优先恢复该运行已持久化的会话，不存在才新建；在首个回合前把会话绑定到该运行的人；消息带尝试号，
 * 因此重试不可能被误认为同一尝试的第二次投递。它从不宣布成功：观察与验收是独立步骤。
 *
 * @module @veren/game-runner/host-worker
 */

import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { Context } from '@deepseek-ai/cordis'
import type { AgentPerson, AgentPersonId, AgentPersonView } from '@veren/agent-person'
import type {} from '@deepseek-ai/dsh-agent-default-model'
import type {} from '@deepseek-ai/dsh-api-session-controller'
import type { DispatchInput, DispatchResult, Worker } from '@veren/game-kernel'
import { SessionResolver } from './recovery.ts'
import { absoluteWorkspace } from './economy-seats.ts'
import {
  applyLicenseScope, licenseSeamsOf, reportOutcome, trialExpiredHandler, PluginScopeError,
  type LicenseSeams, type PluginScopeRecord,
} from './license-scope.ts'

export { SessionRecoveryError } from './recovery.ts'
export type { SessionRecoveryCode, ResolvedSession } from './recovery.ts'

/** One reversible resource a run added, released in reverse registration order. 一次运行添加的可逆资源，按注册逆序释放。 */
interface RunResource {
  /** What the resource is, for diagnostics. 资源是什么，供诊断。 */
  readonly label: string
  /** Lift the resource; idempotence is not required. 解除资源；不要求幂等。 */
  readonly dispose: () => void
}

/** The worker's own settings. 执行者自身配置。 */
export interface HostWorkerSettings {
  /** Base workspace when the goal names none. 目标未指定时的工作区。 */
  readonly cwd: string
  /** The host preset that provides birth tools. 提供出生能力的宿主 preset。 */
  readonly preset: string
  /** Optional provider override for the work session. 工作会话可选的 provider 覆盖。 */
  readonly provider?: string
  /** Optional model override for the work session. 工作会话可选的 model 覆盖。 */
  readonly model?: string
}

/** Compose the one work message a Run delivers. 组装一次运行投递的工作消息。 */
export function promptFor(input: DispatchInput): string {
  const plan = input.run.plan
  const steps = plan === undefined || plan.steps.length === 0 ? ['inspect', 'execute', 'record'] : plan.steps
  const lines = [
    `You are working on a persistent goal: ${input.goal.title}`,
    '',
    input.goal.description,
    '',
    'Acceptance (must all be observable in files under the workspace):',
    ...input.goal.acceptance.map(item => `- ${item}`),
    '',
    `Workspace: ${input.goal.workspace === '' ? '(the session working directory)' : input.goal.workspace}`,
    `Run: ${input.run.id} (attempt ${String(input.run.attempt)})`,
    `Plan steps: ${steps.join(' -> ')}`,
    ...plan !== undefined && plan.tokenBudget > 0 ? [`Token budget: ${String(plan.tokenBudget)}`] : [],
    '',
    'Only touch files inside the workspace. A file that already existed must be changed',
    'by you; leaving it untouched fails acceptance. When finished, reply with a short',
    'summary that lists the files you changed. Do not claim success for checks you did',
    'not actually run.',
  ]
  return lines.join('\n')
}

/** One worker over the real host. 接真实宿主的一个执行者。 */
export class HostWorker implements Worker {
  /** Reversible resources per run, released in reverse order once the run ends. 按运行索引的可逆资源，运行结束后逆序释放。 */
  private readonly resources = new Map<string, RunResource[]>()
  /** The official session-recovery path. 官方会话恢复路径。 */
  private readonly resolver: SessionResolver
  /** License scope records by run id, so a run's real plugin facts stay inspectable. 按运行 id 记录的 license 作用域，供检查真实插件事实。 */
  private readonly pluginRecords = new Map<string, PluginScopeRecord>()
  /** Live agent scopes by run id, so a test case can really execute its assertions after the session ends. 按运行 id 的存活 agent 作用域，测试案例因此能在会话结束后真正执行断言。 */
  private readonly assertionScopes = new Map<string, { readonly agent: Agent; readonly workspace: string }>()
  /**
   * @param ctx - the host context carrying agents, sessions and the default model.
   * @param settings - workspace fallback and preset.
   * @param persons - the host agent-person service, used to bind the session.
   */
  constructor(
    private readonly ctx: Context,
    private readonly settings: HostWorkerSettings,
    private readonly persons: AgentPerson | undefined,
  ) {
    this.resolver = new SessionResolver(ctx, settings)
  }

  /**
   * Resume or create one session, bind its person and deliver the work message.
   * A persisted session is recovered through the host's own entry first, so a
   * restart continues the same conversation instead of orphaning it. When delivery
   * throws, every resource this dispatch added is released again.
   * 恢复或创建会话、绑定其人员并投递工作消息。持久会话先经宿主自身入口恢复，因此重启会继续同一个对话而不是把它变成
   * 孤立会话。投递抛错时，本次派发添加的全部资源都会被释放。
   */
  async dispatch(input: DispatchInput): Promise<DispatchResult> {
    const person = await this.personOf(input)
    const resolved = await this.resolver.resolve(input, person?.primaryProfession)
    this.assertionScopes.set(input.run.id, {
      agent: resolved.agent, workspace: absoluteWorkspace(this.settings.cwd, input.goal.workspace),
    })
    await this.bind(resolved.agent, input, person)
    try {
      const scope = await this.applyScope(input, resolved.agent)
      this.push(input.run.id, scope.label, scope.dispose)
      resolved.agent.followup(createUserMessage({
        content: [{ type: 'text', text: promptFor(input) }],
        source: { kind: 'user' },
      }))
      const flushed = await this.ctx.sessions.flush(resolved.agent.session)
      if (!flushed) throw new Error('session persistence did not acknowledge the work message')
      return { sessionId: String(resolved.agent.session.id), recovery: resolved.recovery }
    } catch (error: unknown) {
      this.release(input.run.id)
      throw error
    }
  }

  /** The live agent scope of one run, while its assertions may still execute. 一次运行的存活 agent 作用域（断言仍可执行时）。 */
  assertionScope(runId: string): { readonly agent: Agent; readonly workspace: string } | undefined {
    return this.assertionScopes.get(runId)
  }

  /** The license scope record of one run, when this worker produced it. 本执行者产生的一次运行的 license 作用域记录。 */
  pluginScopeOf(runId: string): PluginScopeRecord | undefined {
    return this.pluginRecords.get(runId)
  }

  /**
   * Install this run's real surface from its licensed packages. A deployment without the
   * character plugin economy cannot install any licensed tool, so the dispatch fails
   * loudly with a structured code and fields instead of silently running without a scope.
   * 从已授权包装上本次运行的真实作用面。没有角色插件经济的部署装不出任何已授权工具，因此派发以稳定码与字段
   * 大声失败，而不是静默地无作用域运行。
   */
  private async applyScope(
    input: DispatchInput, agent: Agent,
  ): Promise<{ readonly label: string; readonly dispose: () => void }> {
    const seams = licenseSeamsOf()
    if (seams === undefined) {
      throw new PluginScopeError('PLUGIN_NOT_INSTALLED', 'this deployment composes no character plugin economy, so a licensed tool surface cannot be installed', {
        runId: input.run.id, personId: input.goal.createdBy, reason: 'no-plugin-economy',
      })
    }
    return await this.applyLicense(input, agent, seams)
  }

  /** Install the licensed versions, record the fact, report the outcome and arm the trial deadline. 安装已授权版本、记录事实、回传结果并布好试用截止时刻。 */
  private async applyLicense(
    input: DispatchInput, agent: Agent, seams: LicenseSeams,
  ): Promise<{ readonly label: string; readonly dispose: () => void }> {
    const personId = input.goal.createdBy
    let applied
    try {
      const snapshot = await this.licenseSnapshotFor(seams, input)
      if (snapshot === undefined) {
        throw new PluginScopeError('PLUGIN_NOT_LICENSED', `${personId} holds no plugin licence for run ${input.run.id}`, { personId, runId: input.run.id })
      }
      if (snapshot === undefined) {
        throw new PluginScopeError('PLUGIN_NOT_LICENSED', `${personId} holds no plugin licence in this deployment`, { personId })
      }
      applied = await applyLicenseScope(agent, snapshot, seams.facts, input.run.id, (seams.now ?? Date.now)(), seams.record, seams.snapshots)
    } catch (error: unknown) {
      const code = error instanceof PluginScopeError ? error.code : 'PLUGIN_NOT_INSTALLED'
      reportOutcome(seams, { status: 'refused', personId, runId: input.run.id, code, message: error instanceof Error ? error.message : String(error) })
      throw error
    }
    this.pluginRecords.set(input.run.id, applied.record)
    reportOutcome(seams, { status: 'installed', personId, record: applied.record })
    if (applied.trialDeadline !== undefined) this.push(input.run.id, 'trial-deadline', this.trialTimer(input.run.id, applied.trialDeadline))
    return { label: 'plugin-scope', dispose: applied.dispose }
  }

  /** Resolve one dispatch's licence snapshot from its own run pin first; the people-keyed source is only the last resort. 优先按本次运行自己的 pin 解析授权快照；按人来源仅作最后回退。 */
  private async licenseSnapshotFor(seams: LicenseSeams, input: DispatchInput) {
    const pin = input.goal.metadata['pluginSeat']
    if (seams.snapshotOfRun !== undefined) {
      const perRun = await seams.snapshotOfRun(input.run.id, input.goal.createdBy, pin)
      if (perRun !== undefined) return perRun
    }
    return await seams.snapshotOf(input.goal.createdBy)
  }

  /** Arm the one timer that fails a trial run at its deadline; the disposer clears it. 布置试用到期判失败的唯一定时器；释放器清除它。 */
  private trialTimer(runId: string, deadline: number): () => void {
    const timer = setTimeout(() => { trialExpiredHandler()?.(runId) }, Math.max(0, deadline - Date.now()))
    return (): void => { clearTimeout(timer) }
  }

  /** Register one reversible resource for a run. 为一次运行登记一个可逆资源。 */
  private push(runId: string, label: string, dispose: () => void): void {
    const entries = this.resources.get(runId) ?? []
    entries.push({ label, dispose })
    this.resources.set(runId, entries)
  }

  /**
   * Release one run's resources in the reverse order they were added, so a later
   * restriction is lifted before the scope that preceded it.
   * @param runId - the run whose resources are lifted.
   * @returns whether this worker still held resources for that run.
   */
  release(runId: string): boolean {
    const entries = this.resources.get(runId)
    if (entries === undefined) return false
    this.resources.delete(runId)
    this.assertionScopes.delete(runId)
    for (const entry of entries.splice(0).reverse()) this.disposeQuietly(runId, entry)
    return true
  }

  /** Release every run's resources, newest run first. 释放全部运行资源，较新的运行先释放。 */
  releaseAll(): void {
    this.assertionScopes.clear()
    for (const runId of [...this.resources.keys()].reverse()) this.release(runId)
  }

  /** The runs this worker still holds resources for. 本执行者仍持有资源的运行。 */
  tracked(): readonly string[] {
    return [...this.resources.keys()]
  }

  /** Lift one resource; a failing disposer is contained so the remaining ones still run. 解除一个资源；失败的清理被隔离，其余仍执行。 */
  private disposeQuietly(runId: string, entry: RunResource): void {
    try {
      entry.dispose()
    } catch (error: unknown) {
      this.ctx.logger?.warn(`game-runner: releasing ${entry.label} of ${runId} failed: ${String(error)}`)
    }
  }

  /**
   * The person this run works for. A profession is a dsh preset, so the person's
   * primary profession decides which preset the work session must run.
   * 本次运行所服务的人。职业就是 dsh preset，因此此人的主职业决定工作会话必须运行哪个 preset。
   */
  private async personOf(input: DispatchInput): Promise<AgentPersonView | undefined> {
    if (this.persons === undefined) return undefined
    const personId = input.goal.createdBy.trim()
    if (personId === '') throw new Error('a run without a person cannot be bound: no identity')
    const view = await this.persons.read({ id: personId as AgentPersonId })
    if (view.departedAt !== undefined) throw new Error(`person ${personId} has departed and cannot work`)
    return view
  }

  /** Bind the session to the run's person and require the preset to match its profession. 把会话绑定到该运行的人，并要求 preset 与其职业一致。 */
  private async bind(agent: Agent, input: DispatchInput, person: AgentPersonView | undefined): Promise<void> {
    if (this.persons === undefined) return
    const personId = input.goal.createdBy.trim()
    const existing = await this.persons.personOf(String(agent.session.id))
    if (existing !== null) {
      if (String(existing.id) !== personId) {
        throw new Error(`session ${String(agent.session.id)} is bound to ${String(existing.id)}, not ${personId}`)
      }
      return
    }
    const profession = person?.primaryProfession ?? this.settings.preset
    await this.persons.bind(String(agent.session.id), personId as AgentPersonId, profession)
  }

}
