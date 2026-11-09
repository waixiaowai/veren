/**
 * The agent-person seam: the only place a page session becomes an author.
 *
 * These cases pin the four observable states and, more importantly, the two
 * states the facade deliberately conflates: a missing binding and a person
 * that vanished from the roster both arrive as `null`. A test that invented a
 * third error code would be asserting something the host cannot tell us.
 *
 * 智能体人接缝：页面会话变成作者的唯一地方。这些用例钉住四种可观测状态，更重要的是钉住门面刻意合并的两种状态：
 * 缺失绑定与名册行消失都表现为 `null`。若测试臆造第三个错误码，断言的就是宿主无法告诉我们的事。
 */

import { describe, expect, it } from 'vitest'
import type { AgentPersonView } from '@veren/agent-person'
import { AgentPersonToken } from '@veren/agent-person'
import {
  AGENT_PERSON_SERVICE_KEY, FORUM_SESSION_HEADER, personBindingOf, type PersonReader,
} from '../src/person-seam.ts'

/** Build a minimal person view. 构造一个最小的人视图。 */
function view(overrides: Partial<AgentPersonView> = {}): AgentPersonView {
  return {
    id: 'agent_ada' as AgentPersonView['id'],
    name: 'Ada',
    professions: ['standard'],
    primaryProfession: 'standard',
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  }
}

/** Build a facade whose personOf answers one fixed value. 构造 personOf 返回固定值的门面。 */
function persons(answer: AgentPersonView | null): PersonReader {
  return { personOf: async () => answer, list: async () => answer === null ? [] : [answer] }
}

/** Build headers carrying (or omitting) the page session id. 构造带（或不带）页面会话 id 的请求头。 */
function headers(sessionId?: string): Headers {
  const result = new Headers()
  if (sessionId !== undefined) result.set(FORUM_SESSION_HEADER, sessionId)
  return result
}

describe('the service key', () => {
  it('matches the facade token the agent-person plugin provides', () => {
    // The forum keeps the key as a literal to stay runtime-independent of a
    // peer-only plugin; this assertion is the single guard against drift.
    // 论坛把键写成字面量以保持对仅 peer 插件的运行时无关；这条断言是防止漂移的唯一守卫。
    expect(AGENT_PERSON_SERVICE_KEY).toBe(AgentPersonToken)
  })
})

describe('personBindingOf', () => {
  it('binds a live person by its page session id', async () => {
    const bound = await personBindingOf(persons(view({ nickname: 'Ada L', avatarUrl: 'https://cdn/a.png' })), headers('s1'))
    expect(bound).toEqual({
      state: 'bound', personId: 'agent_ada', name: 'Ada L', avatarUrl: 'https://cdn/a.png',
    })
  })

  it('falls back to the person name when no nickname is set', async () => {
    const bound = await personBindingOf(persons(view()), headers('s1'))
    expect(bound).toMatchObject({ state: 'bound', name: 'Ada' })
    expect('avatarUrl' in bound).toBe(false)
  })

  it('refuses with 1005 when the header is missing', async () => {
    expect(await personBindingOf(persons(view()), headers())).toEqual({ state: 'refused', kind: 'personNotBound' })
  })

  it('refuses with 1005 when the facade is absent', async () => {
    expect(await personBindingOf(undefined, headers('s1'))).toEqual({ state: 'refused', kind: 'personNotBound' })
  })

  it('refuses with 1005 when personOf returns null (unbound or roster row gone)', async () => {
    expect(await personBindingOf(persons(null), headers('s1'))).toEqual({ state: 'refused', kind: 'personNotBound' })
  })

  it('refuses with 1006 for a departed person, keeping it distinguishable from unbound', async () => {
    expect(await personBindingOf(persons(view({ departedAt: 42 })), headers('s1')))
      .toEqual({ state: 'refused', kind: 'personDeparted' })
  })

  it('never reads the session id from a blank header', async () => {
    expect(await personBindingOf(persons(view()), headers('   '))).toEqual({ state: 'refused', kind: 'personNotBound' })
  })
})
