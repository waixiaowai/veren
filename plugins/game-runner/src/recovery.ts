/**
 * Session resolution: rebuild the run's persisted session through the host's own
 * recovery entry before anything fresh is created.
 *
 * A persisted session is always tried first — the live registry, then the session
 * controller's official resume path, then the agent registry's resume entry. Only an
 * explicit `session/not-found` answer may become a new session; every other refusal is
 * a structured failure, because a busy or broken host must never be mistaken for a
 * missing conversation, and silently creating one would orphan the run's real session.
 *
 * 会话解析：在创建任何新会话之前，先经宿主自身的恢复入口重建该运行的持久会话。
 *
 * 持久会话总是先尝试——先查活注册表，再走会话控制器的正式恢复路径，最后退回 agent 注册表的 resume 入口。
 * 只有宿主明确回答 `session/not-found` 才允许新建；其它拒绝都是结构化失败，因为忙碌或故障的宿主绝不能被误认为
 * 会话丢失，而静默新建会让该运行真正的会话变成孤立会话。
 *
 * @module @veren/game-runner/recovery
 */

import { randomUUID } from 'node:crypto'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-agent-default-model'
import type {} from '@deepseek-ai/dsh-api-session-controller'
import type { DispatchInput, DispatchRecovery, GoalRow } from '@veren/game-kernel'
import type { HostWorkerSettings } from './host-worker.ts'

/** Stable reasons a run cannot recover the persisted session it already owned. 运行无法恢复其已拥有持久会话的稳定原因。 */
export type SessionRecoveryCode = 'GAME_SESSION_RECOVERY_FAILED'

/**
 * A persisted session could not be rebuilt through the host's own recovery path.
 * The kernel turns it into a retry or a failure; the run never silently adopts a
 * different session, because that would orphan the conversation it already had.
 * 无法经宿主自身恢复路径重建持久会话。内核据此转重试或判失败；运行绝不会静默改用另一个会话，
 * 否则它原有的对话就成为孤立会话。
 */
export class SessionRecoveryError extends Error {
  /**
   * @param code - the stable reason code. 稳定原因码。
   * @param message - the human-readable diagnosis. 人类可读诊断。
   * @param sessionId - the persisted session that could not be recovered. 无法恢复的持久会话。
   */
  constructor(readonly code: SessionRecoveryCode, message: string, readonly sessionId: string) {
    super(message)
    this.name = 'SessionRecoveryError'
  }
}

/** One resolved session and how it was obtained. 一个已解析的会话及其取得方式。 */
export interface ResolvedSession {
  /** The live agent the dispatch will drive. 派发将驱动的活 agent。 */
  readonly agent: Agent
  /** How that session was obtained, for the durable run fact. 该会话如何取得，供运行事实落盘。 */
  readonly recovery: DispatchRecovery
}

/** The host's workspace for one goal. 一个目标对应的宿主工作区。 */
function cwdOf(goal: GoalRow, settings: HostWorkerSettings): string {
  return goal.workspace.trim() === '' ? settings.cwd : goal.workspace
}

/** Resolves one run's session through the host's official recovery path. 经宿主正式恢复路径解析一次运行的会话。 */
export class SessionResolver {
  /**
   * @param ctx - the host context carrying agents, the session controller and the default model.
   * @param settings - workspace fallback, preset and optional model override.
   */
  constructor(
    private readonly ctx: Context,
    private readonly settings: HostWorkerSettings,
  ) {}

  /**
   * The session a dispatch will drive, plus the reason it was obtained that way.
   * @param input - the run and its goal.
   * @param preset - the profession preset the identity names, when known.
   * @returns the agent and its recovery note.
   */
  async resolve(input: DispatchInput, preset?: string): Promise<ResolvedSession> {
    const persisted = input.run.sessionId.trim()
    if (persisted === '') {
      return {
        agent: await this.create(input, preset),
        recovery: { kind: 'created', previousSessionId: '', reason: 'this run never reached a session' },
      }
    }
    const live = this.ctx.get('agents')?.get(brandString<SessionId>(persisted))
    if (live !== undefined) {
      return { agent: live, recovery: { kind: 'live', previousSessionId: persisted, reason: 'the host still runs this session' } }
    }
    return await this.recover(input, persisted, preset)
  }

  /**
   * Rebuild one persisted session through the host's own recovery entry. Any refusal
   * other than `session/not-found` becomes a structured failure.
   * 经宿主自身的恢复入口重建一个持久会话。除 `session/not-found` 外的任何拒绝都成为结构化失败。
   */
  private async recover(input: DispatchInput, persisted: string, preset?: string): Promise<ResolvedSession> {
    const controller = this.ctx.get('sessionController')
    if (controller === undefined) {
      return {
        agent: await this.resumeThroughRegistry(persisted),
        recovery: { kind: 'resumed', previousSessionId: persisted, reason: 'the agent registry reloaded the persisted session' },
      }
    }
    const found = await controller.resolveAgent(brandString<SessionId>(persisted))
    if (!('error' in found)) {
      return {
        agent: found.agent,
        recovery: { kind: 'resumed', previousSessionId: persisted, reason: 'the session controller reloaded the persisted session' },
      }
    }
    if (found.error.code !== 'session/not-found') {
      throw new SessionRecoveryError(
        'GAME_SESSION_RECOVERY_FAILED',
        `session ${persisted} could not be recovered: ${found.error.code} ${found.error.message}`,
        persisted,
      )
    }
    return {
      agent: await this.create(input, preset),
      recovery: { kind: 'created-after-missing', previousSessionId: persisted, reason: 'the host does not know the persisted session' },
    }
  }

  /**
   * Resume one persisted session through the agent registry when no controller exists.
   * No setup callback is passed: this fallback relies on the registry's own composition
   * and the explicit model options only.
   * 未组合会话控制器时经 agent 注册表恢复；不传 setup，只依赖注册表自身的组合与显式模型选项。
   * @param sessionId - the persisted session identity.
   * @returns the live agent.
   */
  private async resumeThroughRegistry(sessionId: string): Promise<Agent> {
    const agents = this.ctx.get('agents')
    if (agents === undefined) {
      throw new SessionRecoveryError(
        'GAME_SESSION_RECOVERY_FAILED',
        'this host exposes neither sessionController nor agents, so a persisted session cannot be recovered',
        sessionId,
      )
    }
    try {
      const handle = await agents.resume({
        resumeSessionId: brandString<SessionId>(sessionId),
        agentOptions: this.modelSelection(),
      })
      return handle.agent
    } catch (error: unknown) {
      throw new SessionRecoveryError(
        'GAME_SESSION_RECOVERY_FAILED',
        `resume of session ${sessionId} failed: ${error instanceof Error ? error.message : String(error)}`,
        sessionId,
      )
    }
  }

  /** Create one fresh session through the controller, else the agent registry. 经控制器（否则经注册表）创建一个全新会话。 */
  private async create(input: DispatchInput, preset?: string): Promise<Agent> {
    const cwd = cwdOf(input.goal, this.settings)
    const agentPreset = preset === undefined || preset === '' ? this.settings.preset : preset
    const controller = this.ctx.get('sessionController')
    if (controller !== undefined) {
      const created = await controller.create({ cwd, agentPreset })
      const override = this.configuredSelection()
      if (override !== undefined) await controller.selectModel({ sessionId: created.sessionId, ...override })
      const found = await controller.resolveAgent(created.sessionId)
      if ('error' in found) throw found.error
      return found.agent
    }
    const agents = this.ctx.get('agents')
    const selected = this.modelSelection()
    if (agents === undefined) throw new Error('no agent registry is installed: a run needs real execution')
    const handle = await agents.create({
      sessionId: brandString<SessionId>(`session-${randomUUID()}`),
      agentOptions: selected,
      meta: { cwd, agentPreset },
    })
    return handle.agent
  }

  /** The model override this worker was configured with, when it has one. 本执行者配置的模型覆盖（若有）。 */
  private configuredSelection(): { readonly provider: string; readonly model: string } | undefined {
    return this.settings.provider !== undefined && this.settings.model !== undefined
      ? { provider: this.settings.provider, model: this.settings.model }
      : undefined
  }

  /** The model route a work session must use: the override, else the host default. 工作会话必须使用的模型路由：覆盖优先，否则用宿主默认。 */
  private modelSelection(): { readonly provider: string; readonly model: string } {
    const override = this.configuredSelection()
    if (override !== undefined) return override
    const current = this.ctx.get('agentDefaultModel')?.currentSelection()
    if (current === undefined) throw new Error('no default model selection is installed: a run needs a model')
    return { provider: current.provider, model: current.model }
  }
}
