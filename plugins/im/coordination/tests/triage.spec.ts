import { describe, expect, it } from 'vitest'
import { ALICE, BOB, OWNER, build } from './helpers.ts'

describe('deterministic triage', () => {
  it('wakes the agent in a direct room when a human speaks', async () => {
    const { rooms, coordination } = build()
    const room = await rooms.createRoom({ kind: 'direct', memberIds: [OWNER, ALICE] })
    const verdict = coordination.triage({ roomId: room.id, authorId: OWNER, body: '在吗', candidateId: ALICE })
    expect(verdict).toEqual({ actionable: true, source: 'direct-human' })
  })

  it('keeps agents quiet about other agents unless mentioned', async () => {
    const { rooms, coordination } = build()
    const room = await rooms.createRoom({ kind: 'group', memberIds: [OWNER, ALICE, BOB] })
    const quiet = coordination.triage({ roomId: room.id, authorId: ALICE, body: '我先看看', candidateId: BOB })
    expect(quiet).toEqual({ actionable: false, source: 'agent-quiet' })
    const mentioned = coordination.triage({ roomId: room.id, authorId: ALICE, body: '@鲍勃 你来接手', candidateId: BOB })
    expect(mentioned).toEqual({ actionable: true, source: 'mentioned' })
  })

  it('keeps group chatter quiet unless a human names an agent', async () => {
    const { rooms, coordination } = build()
    const room = await rooms.createRoom({ kind: 'group', memberIds: [OWNER, ALICE, BOB] })
    const quiet = coordination.triage({ roomId: room.id, authorId: OWNER, body: '大家随便看看', candidateId: ALICE })
    expect(quiet).toEqual({ actionable: false, source: 'group-quiet' })
    const named = coordination.triage({ roomId: room.id, authorId: OWNER, body: '爱丽丝 帮我把这份文档理一下', candidateId: ALICE })
    expect(named).toEqual({ actionable: true, source: 'mentioned' })
  })

  it('never wakes the author itself', async () => {
    const { rooms, coordination } = build()
    const room = await rooms.createRoom({ kind: 'group', memberIds: [OWNER, ALICE] })
    const verdict = coordination.triage({ roomId: room.id, authorId: ALICE, body: '爱丽丝 在吗', candidateId: ALICE })
    expect(verdict).toEqual({ actionable: false, source: 'self-authored' })
  })

  it('does not wake the mentioned agent when another agent merely quotes its bare name', async () => {
    // The mention-echo hole: an agent reporting "鲍勃的问候与我无关" used to
    // route a wake to bob because bare names matched agent-authored text.
    // Strict @ stays routable (delegation), bare names no longer do.
    // 提及回声漏洞：智能体报「鲍勃的问候与我无关」曾因裸名匹配把唤醒路由给鲍勃。
    // 严格 @ 仍可路由（委派），裸名不再生效。
    const { rooms, coordination } = build()
    const room = await rooms.createRoom({ kind: 'group', memberIds: [OWNER, ALICE, BOB] })
    const quoted = coordination.triage({
      roomId: room.id,
      authorId: ALICE,
      body: '（保持安静：#16 是鲍勃的问候，与我无关。）',
      candidateId: BOB,
    })
    expect(quoted).toEqual({ actionable: false, source: 'agent-quiet' })
    // A strict @ mention from another agent still routes.
    // 来自另一智能体的严格 @ 点名仍然路由。
    const explicit = coordination.triage({ roomId: room.id, authorId: ALICE, body: '@鲍勃 你来接手', candidateId: BOB })
    expect(explicit).toEqual({ actionable: true, source: 'mentioned' })
  })

  it('drops low-priority wakes once the budget is exhausted, then recovers', async () => {
    const { coordination, advanceClock } = build({ budget: 2 })
    expect(coordination.takeBudget()).toBe(true)
    expect(coordination.takeBudget()).toBe(true)
    expect(coordination.takeBudget()).toBe(false)
    advanceClock(60_001)
    expect(coordination.takeBudget()).toBe(true)
  })
})
