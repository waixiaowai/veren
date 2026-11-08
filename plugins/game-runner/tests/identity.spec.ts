/**
 * Composition case: the runner's worker binds a session to the run's person through
 * the host's agent-person service, refuses a bound session that disagrees, and
 * fails loudly when an identity, model or registry is missing rather than pretending
 * to work.
 * 组合用例：运行器执行者经宿主 agent-person 服务把会话绑定到该运行的人；对已绑定且不一致的会话拒绝；缺少身份、
 * 模型或注册表时明确失败，而不是假装在工作。
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { installDefaultLicenseSeams } from './host.ts'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { AgentPerson, AgentPersonId, AgentPersonView } from '@veren/agent-person'
import type { DispatchInput } from '@veren/game-kernel'
import { HostWorker } from '../src/host-worker.ts'

/** A fake agent-person service that records binds. 记录绑定动作的假 agent-person 服务。 */
function personsOf(bound: string | undefined): AgentPerson & { readonly binds: string[] } {
  const binds: string[] = []
  const view = (id: string): AgentPersonView => ({
    id: id as AgentPersonId, name: id, professions: ['researcher'], primaryProfession: 'researcher',
    createdAt: 0, updatedAt: 0,
  })
  return {
    binds,
    list: async () => [],
    read: async id => view(String(id)),
    create: async input => view(input.name),
    update: async id => view(String(id)),
    depart: async id => view(String(id)),
    restore: async id => view(String(id)),
    bind: async (sessionId, personId) => {
      binds.push(`${sessionId}:${String(personId)}`)
      return { sessionId, personId, professionId: 'researcher', source: 'explicit' }
    },
    personOf: async () => bound === undefined ? null : view(bound),
  }
}

/** A minimal host context whose session and controller faces are enough to dispatch. 只提供派发所需面的最小宿主上下文。 */
function contextOf(sessionExists: boolean): { get(name: string): unknown, sessions: { get(id: string): unknown, flush(session: unknown): Promise<boolean> } } {
  /** The agent scope a license seat installs into; no tool is declared, so an empty face suffices. 授权席位安装所用的 agent 作用域；没有声明工具，空作用面足够。 */
  const tools = { schemas: (): readonly { readonly name: string }[] => [] }
  const agent = {
    session: { id: 'session-fake' },
    followup: (): void => {},
    ctx: {
      get: (name: string) => name === 'tools' ? tools : undefined,
      plugin: async () => ({ dispose: (): void => {} }),
    },
  } as unknown as Agent
  return {
    sessions: {
      get: () => sessionExists ? { id: 'session-fake' } : undefined,
      flush: async () => true,
    },
    get: (name: string) => name === 'sessionController'
      ? { create: async () => ({ sessionId: 'session-fake', cwd: '' }), selectModel: async () => {}, resolveAgent: async () => ({ agent }) }
      : name === 'agentDefaultModel' ? { currentSelection: () => ({ provider: 'p', model: 'm' }) } : undefined,
  } as unknown as { get(name: string): unknown, sessions: { get(id: string): unknown, flush(session: unknown): Promise<boolean> } }
}

/** One dispatch input. 一份派发输入。 */
const INPUT: DispatchInput = {
  run: {
    id: 'run-1', goalId: 'goal-1', goalRevision: 1, state: 'leased', attempt: 1, leaseUntil: 0,
    sessionId: '', idempotencyKey: 'k', lastError: '', evidence: [], nextAttemptAt: 0,
    snapshot: undefined, plan: { fingerprint: 'f'.repeat(32), tokenBudget: 5_000, steps: [] }, createTime: 0, updateTime: 0,
  },
  goal: {
    id: 'goal-1', title: 't', description: 'd', acceptance: ['a.md'], budgetVc: 0, budgetTokens: 0,
    stopConditions: { maxRuns: 1, maxConsecutiveFailures: 3 }, status: 'active', revision: 1,
    createdBy: 'person-a', workspace: '', metadata: {}, createTime: 0, updateTime: 0,
  },
}

describe('worker identity binding', () => {
  beforeEach(() => { installDefaultLicenseSeams() })

  it('binds an unbound session to the run person before the first turn', async () => {
    const persons = personsOf(undefined)
    const worker = new HostWorker(contextOf(true) as never, { cwd: '.', preset: 'standard' }, persons)
    await worker.dispatch(INPUT)
    expect(persons.binds).toEqual(['session-fake:person-a'])
  })

  it('accepts a session already bound to the same person without rebinding', async () => {
    const persons = personsOf('person-a')
    const worker = new HostWorker(contextOf(true) as never, { cwd: '.', preset: 'standard' }, persons)
    await worker.dispatch(INPUT)
    expect(persons.binds).toEqual([])
  })

  it('refuses a session bound to a different person', async () => {
    const persons = personsOf('person-b')
    const worker = new HostWorker(contextOf(true) as never, { cwd: '.', preset: 'standard' }, persons)
    await expect(worker.dispatch(INPUT)).rejects.toThrow(/bound to person-b, not person-a/)
  })

  it('refuses a run without a person identity', async () => {
    const persons = personsOf(undefined)
    const worker = new HostWorker(contextOf(true) as never, { cwd: '.', preset: 'standard' }, persons)
    await expect(worker.dispatch({ ...INPUT, goal: { ...INPUT.goal, createdBy: '' } })).rejects.toThrow(/no identity/)
  })

  it('fails loudly when no model or agent registry is installed', async () => {
    const bare = { sessions: { get: () => undefined, flush: async () => true }, get: () => undefined }
    const worker = new HostWorker(bare as never, { cwd: '.', preset: 'standard' }, undefined)
    await expect(worker.dispatch(INPUT)).rejects.toThrow(/no default model selection/)
  })
})
