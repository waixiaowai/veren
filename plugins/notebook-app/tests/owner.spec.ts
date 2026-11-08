/**
 * The pages' owner resolution: the single agent-person entry, and the honest
 * unbound/unavailable states. The regression this file exists for is the one
 * that shipped: the old local `ownerOf` read a service key agent-person never
 * registered, so the person branch silently never fired and every page fell
 * back to its preset. These specs drive a fake agent surface — no storage,
 * no agent runtime.
 *
 * 页面归属解析：agent-person 的唯一入口，以及如实的"未绑/不可用"状态。本文件钉住的
 * 回归缺陷正是曾经上线的那一个：旧的本地 `ownerOf` 读的键 agent-person 从不注册，
 * 于是人分支静默失效，每个页面都退回自己的预设。这些用例驱动一个假 agent 面——
 * 无存储、无 agent 运行时。
 */

import { describe, expect, it } from 'vitest'
import { personNameOf, resolveOwner } from '../src/owner.ts'

/** One fake agent whose scope answers `ctx.get` from a small table. 由小表应答 `ctx.get` 的假 agent 作用域。 */
function fakeAgent(sessionId: string, services: Readonly<Record<string, object>>) {
  return {
    session: { header: { id: sessionId } },
    ctx: { get: (name: string) => services[name] as object | undefined },
  } as never
}

/** One agent-person face over a fixed roster and a fixed session binding. 固定名册与固定会话绑定之上的 agent-person 面。 */
function personFace(options: {
  readonly bound?: string
  readonly roster?: readonly { readonly id: string; readonly name: string }[]
}) {
  return {
    ownerOf: async (sessionId: string) => {
      if (options.bound === undefined) throw new Error(`session ${sessionId} has no bound person`)
      return `person:${options.bound}`
    },
    list: async () => options.roster ?? [],
  }
}

describe('resolveOwner / 归属解析', () => {
  it('returns the person owner ref from agent-person\u2019s one entry', async () => {
    const agent = fakeAgent('s1', { 'agent-person': personFace({ bound: 'agent_7' }) })
    expect(await resolveOwner(agent)).toEqual({ kind: 'bound', owner: 'person:agent_7' })
  })

  it('reports unbound with the refusal reason instead of a preset owner', async () => {
    const state = await resolveOwner(fakeAgent('s1', { 'agent-person': personFace({}) }))
    expect(state.kind).toBe('unbound')
    expect(state).toMatchObject({ reason: expect.stringContaining('no bound person') })
  })

  it('reports unavailable when the deployment has no agent-person at all', async () => {
    const state = await resolveOwner(fakeAgent('s1', {}))
    expect(state.kind).toBe('unavailable')
  })

  it('never derives an owner from the session header\u2019s preset', async () => {
    // 会话头里有预设也没用：未绑人就是未绑人 / a preset in the header changes nothing: unbound stays unbound
    const agent = { session: { header: { id: 's1', agentPreset: 'standard' } }, ctx: { get: () => undefined } } as never
    const state = await resolveOwner(agent)
    expect(state.kind).toBe('unavailable')
    expect(JSON.stringify(state)).not.toContain('standard')
  })
})

describe('personNameOf / 人显示名', () => {
  it('reads the roster name of the bound person', async () => {
    const agent = fakeAgent('s1', { 'agent-person': personFace({ bound: 'agent_7', roster: [{ id: 'agent_7', name: 'Ada' }] }) })
    expect(await personNameOf(agent, 'person:agent_7')).toBe('Ada')
  })

  it('answers nothing for a non-person owner or an unknown id', async () => {
    const agent = fakeAgent('s1', { 'agent-person': personFace({ roster: [{ id: 'agent_7', name: 'Ada' }] }) })
    expect(await personNameOf(agent, 'preset:standard')).toBeUndefined()
    expect(await personNameOf(agent, 'person:someone-else')).toBeUndefined()
  })
})
