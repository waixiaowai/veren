/**
 * Session recovery: a run that already persisted a session must be rebuilt through
 * the host's own recovery entry, and only a host that explicitly answers
 * `session/not-found` may let the worker create a replacement. Every other refusal
 * is a structured failure, so a restart never orphans a conversation and a busy host
 * is never mistaken for a lost session.
 *
 * 会话恢复：已经持久化会话的运行必须经宿主自身恢复入口重建，只有宿主明确回答 `session/not-found` 时才允许
 * 执行者创建替代会话。其它任何拒绝都是结构化失败，因此重启绝不产生孤立对话，忙碌的宿主也不会被误认为会话丢失。
 *
 * @module @veren/game-runner/tests/recovery
 */

import { beforeEach, describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import type { DispatchInput } from '@veren/game-kernel'
import { HostWorker, SessionRecoveryError } from '../src/index.ts'
import { fakeAgentOf, installDefaultLicenseSeams, type FakeAgent } from './host.ts'

/** What one scripted host recorded. 一个脚本化宿主记录的事实。 */
interface Recorded {
  readonly creates: string[]
  readonly resolves: string[]
  readonly resumes: string[]
}

/** A host whose recovery entry is scripted per case. 按用例脚本化的恢复宿主。 */
interface ScriptedHost {
  readonly ctx: Context
  readonly recorded: Recorded
  readonly agents: Map<string, FakeAgent>
}

/** What one case scripts on the host. 用例在宿主上脚本化的行为。 */
interface Script {
  /** Whether a session controller is composed. 是否组合了会话控制器。 */
  readonly hasController?: boolean
  /** The stable code the controller refuses with. 控制器拒绝时使用的稳定码。 */
  readonly refusal?: string
  /** The persisted session ids the controller can reload. 控制器能重载的持久会话 id。 */
  readonly reloadable?: readonly string[]
  /** Whether the registry resume entry fails. 注册表恢复入口是否失败。 */
  readonly resumeFails?: boolean
}

/** Build one scripted host. 构造一个脚本化宿主。 */
function scriptedHost(script: Script): ScriptedHost {
  const agents = new Map<string, FakeAgent>()
  const reloadable = new Set(script.reloadable ?? [])
  const recorded: Recorded = { creates: [], resolves: [], resumes: [] }
  const registry = {
    get: (id: string): FakeAgent['agent'] | undefined => agents.get(id)?.agent,
    create: async (): Promise<never> => { throw new Error('the registry must not create a session here') },
    resume: async (input: { readonly resumeSessionId: string }): Promise<{ readonly agent: FakeAgent['agent']; dispose(): Promise<void> }> => {
      recorded.resumes.push(input.resumeSessionId)
      if (script.resumeFails === true) throw new Error('the persisted log cannot be loaded')
      const agent = fakeAgentOf(input.resumeSessionId)
      agents.set(input.resumeSessionId, agent)
      return { agent: agent.agent, dispose: async (): Promise<void> => {} }
    },
  }
  const controller = {
    create: async (): Promise<{ readonly sessionId: string }> => {
      const sessionId = `session-created-${String(recorded.creates.length + 1)}`
      recorded.creates.push(sessionId)
      reloadable.add(sessionId)
      agents.set(sessionId, fakeAgentOf(sessionId))
      return { sessionId }
    },
    selectModel: async (): Promise<void> => {},
    resolveAgent: async (sessionId: string): Promise<{ readonly agent: FakeAgent['agent'] } | { readonly error: { readonly code: string; readonly message: string } }> => {
      recorded.resolves.push(sessionId)
      if (script.refusal !== undefined) return { error: { code: script.refusal, message: `refused with ${script.refusal}` } }
      if (!reloadable.has(sessionId)) return { error: { code: 'session/not-found', message: `session ${sessionId} not found` } }
      const agent = agents.get(sessionId) ?? fakeAgentOf(sessionId)
      agents.set(sessionId, agent)
      return { agent: agent.agent }
    },
  }
  const ctx = {
    sessions: { get: (): undefined => undefined, flush: async (): Promise<boolean> => true },
    get: (name: string): unknown => name === 'agents'
      ? registry
      : name === 'sessionController' && script.hasController !== false ? controller
        : name === 'agentDefaultModel' ? { currentSelection: (): { readonly provider: string; readonly model: string } => ({ provider: 'test-provider', model: 'test-model' }) }
          : undefined,
    logger: { warn: (): void => {} },
  }
  return { ctx: ctx as unknown as Context, recorded, agents: agents }
}

/** One dispatch input naming an already-persisted session. 一份指名已持久化会话的派发输入。 */
function inputOf(sessionId: string): DispatchInput {
  return {
    run: {
      id: 'run-1', goalId: 'goal-1', goalRevision: 1, state: 'dispatched', attempt: 2, leaseUntil: 1,
      sessionId, idempotencyKey: 'run-1', lastError: '', evidence: [], nextAttemptAt: 0, snapshot: undefined,
      plan: { fingerprint: 'f'.repeat(32), tokenBudget: 500, steps: ['outline'] }, createTime: 0, updateTime: 0,
    },
    goal: {
      id: 'goal-1', title: 'continue the work', description: 'finish the file', acceptance: ['out.md'],
      budgetVc: 0, budgetTokens: 0, stopConditions: { maxRuns: 1, maxConsecutiveFailures: 3 }, status: 'active',
      revision: 1, createdBy: 'person-a', workspace: '', metadata: {}, createTime: 0, updateTime: 0,
    },
  }
}

/** Register one fake agent the controller can resolve. 登记一个控制器可解析的假 agent。 */
function withAgent(host: ScriptedHost, sessionId: string): FakeAgent {
  const agent = fakeAgentOf(sessionId)
  host.agents.set(sessionId, agent)
  return agent
}

describe('session recovery', () => {
  beforeEach(() => { installDefaultLicenseSeams() })

  it('resumes the persisted session through the controller even when the session is not loaded', async () => {
    const host = scriptedHost({ reloadable: ['session-persisted'] })
    const worker = new HostWorker(host.ctx, { cwd: '.', preset: 'standard' }, undefined)
    const result = await worker.dispatch(inputOf('session-persisted'))
    expect(host.recorded.resolves).toEqual(['session-persisted'])
    expect(host.recorded.creates).toEqual([])
    expect(result.sessionId).toBe('session-persisted')
    expect(result.recovery).toMatchObject({ kind: 'resumed', previousSessionId: 'session-persisted' })
  })

  it('reuses a live agent without asking the controller', async () => {
    const host = scriptedHost({})
    withAgent(host, 'session-live')
    const worker = new HostWorker(host.ctx, { cwd: '.', preset: 'standard' }, undefined)
    const result = await worker.dispatch(inputOf('session-live'))
    expect(host.recorded.resolves).toEqual([])
    expect(host.recorded.creates).toEqual([])
    expect(result.recovery?.kind).toBe('live')
  })

  it('creates a replacement only when the host reports session/not-found', async () => {
    const host = scriptedHost({})
    const worker = new HostWorker(host.ctx, { cwd: '.', preset: 'standard' }, undefined)
    const result = await worker.dispatch(inputOf('session-lost'))
    expect(host.recorded.creates).toEqual(['session-created-1'])
    expect(result.sessionId).toBe('session-created-1')
    expect(result.recovery).toMatchObject({ kind: 'created-after-missing', previousSessionId: 'session-lost' })
  })

  it('refuses to replace a session the host says is still owned elsewhere', async () => {
    const host = scriptedHost({ refusal: 'session/writer-held' })
    const worker = new HostWorker(host.ctx, { cwd: '.', preset: 'standard' }, undefined)
    const error = await worker.dispatch(inputOf('session-busy')).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(SessionRecoveryError)
    expect(error).toMatchObject({ code: 'GAME_SESSION_RECOVERY_FAILED', sessionId: 'session-busy' })
    expect(host.recorded.creates).toEqual([])
  })

  it('falls back to the registry resume entry when no controller is composed', async () => {
    const host = scriptedHost({ hasController: false })
    const worker = new HostWorker(host.ctx, { cwd: '.', preset: 'standard' }, undefined)
    const result = await worker.dispatch(inputOf('session-persisted'))
    expect(host.recorded.resumes).toEqual(['session-persisted'])
    expect(result.recovery?.kind).toBe('resumed')
    expect(result.sessionId).toBe('session-persisted')
  })

  it('fails structured instead of creating when the registry cannot resume', async () => {
    const host = scriptedHost({ hasController: false, resumeFails: true })
    const worker = new HostWorker(host.ctx, { cwd: '.', preset: 'standard' }, undefined)
    const error = await worker.dispatch(inputOf('session-broken')).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(SessionRecoveryError)
    expect(error).toMatchObject({ code: 'GAME_SESSION_RECOVERY_FAILED', sessionId: 'session-broken' })
    expect(host.recorded.creates).toEqual([])
  })
})
