/**
 * The real execution seam: turn one claimed run into a real, restricted Agent
 * session with a work message, exactly as the host's own startup path does.
 *
 * The worker creates or resumes a Session through the Web controller when the
 * profile has one and through the core Agent registry otherwise, then delivers
 * one work message and confirms persistence with `sessions.flush`. It never
 * declares success: observation and verification are separate steps.
 *
 * 真实执行接缝：把一次已领取的运行变成一个真实、受限的 Agent 会话并投递工作消息，和宿主自己的启动路径一致。
 *
 * 有 Web controller 时经它创建/恢复会话，否则走核心 Agent 注册表；随后投递一条工作消息并用
 * `sessions.flush` 确认持久化。它从不宣布成功：观察与验收是独立步骤。
 *
 * @module @veren/game-runner/host-worker
 */

import { randomUUID } from 'node:crypto'
import { brandString } from '@deepseek-ai/dsh-brand'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-agent-default-model'
import type {} from '@deepseek-ai/dsh-api-session-controller'
import type { DispatchInput, GoalRow, Worker } from '@veren/game-kernel'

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
    '',
    'Do the work with the tools you already have. When finished, reply with a short',
    'summary that lists the files you changed. Do not claim success for checks you',
    'did not actually run.',
  ]
  return lines.join('\n')
}

/** The host's workspace for one goal. 一个目标对应的宿主工作区。 */
function cwdOf(goal: GoalRow, settings: HostWorkerSettings): string {
  return goal.workspace.trim() === '' ? settings.cwd : goal.workspace
}

/** One worker over the real host. 接真实宿主的一个执行者。 */
export class HostWorker implements Worker {
  /**
   * @param ctx - the host context carrying agents, sessions and the default model.
   * @param settings - workspace fallback and preset.
   */
  constructor(private readonly ctx: Context, private readonly settings: HostWorkerSettings) {}

  /** Create or resume one session and deliver the work message. 创建/恢复会话并投递工作消息。 */
  async dispatch(input: DispatchInput): Promise<{ readonly sessionId: string }> {
    const agent = await this.createAgent(input)
    agent.followup(createUserMessage({
      content: [{ type: 'text', text: promptFor(input) }],
      source: { kind: 'user' },
    }))
    const flushed = await this.ctx.sessions.flush(agent.session)
    if (!flushed) throw new Error('session persistence did not acknowledge the work message')
    return { sessionId: String(agent.session.id) }
  }

  /**
   * Resolve one Agent through the controller when present, else the core registry.
   * @param input - the run and its goal.
   * @returns the live Agent.
   */
  private async createAgent(input: DispatchInput): Promise<Agent> {
    const cwd = cwdOf(input.goal, this.settings)
    const controller = this.ctx.get('sessionController')
    if (controller !== undefined) {
      const created = await controller.create({ cwd, agentPreset: this.settings.preset })
      if (this.settings.provider !== undefined && this.settings.model !== undefined) {
        await controller.selectModel({
          sessionId: created.sessionId, provider: this.settings.provider, model: this.settings.model,
        })
      }
      const found = await controller.resolveAgent(created.sessionId)
      if ('error' in found) throw found.error
      return found.agent
    }
    const selected = this.settings.provider !== undefined && this.settings.model !== undefined
      ? { provider: this.settings.provider, model: this.settings.model }
      : this.ctx.get('agentDefaultModel')?.currentSelection()
    if (selected === undefined) throw new Error('no default model selection is installed')
    const agents = this.ctx.get('agents')
    if (agents === undefined) throw new Error('no agent registry is installed')
    const handle = await agents.create({
      sessionId: brandString<SessionId>(`session-${randomUUID()}`),
      agentOptions: { provider: selected.provider, model: selected.model },
      meta: { cwd, agentPreset: this.settings.preset },
    })
    return handle.agent
  }
}
