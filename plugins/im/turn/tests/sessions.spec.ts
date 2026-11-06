/**
 * Session provisioning per workspace: the room's bound workspace becomes the
 * session cwd and the third segment of the session-map key, while an unbound
 * room keeps the two-part legacy key so earlier sessions keep resuming.
 *
 * 按工作区筹备会话：房间绑定的工作区成为会话 cwd 与会话映射键的第三段，而未绑定的房间沿用
 * 两段式历史键，早先的会话因此继续可恢复。
 */

import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { Sessions } from '../src/sessions.ts'
import { placeOfKey, sessionKey } from '../src/session-workspace.ts'
import { ActivityBoard } from '../src/activity.ts'
import { RunStore } from '../src/runs.ts'
import { TurnService } from '../src/service.ts'

/** One session-create call, as the fake agent registry receives it. */
/** 一次会话创建调用，按假 agent 注册表收到的样子。 */
interface CreatedSession {
  readonly sessionId: string
  readonly meta: { readonly cwd?: string; readonly agentPreset?: string }
}

/** The provisioning harness: sessions over memory seams plus the create log. */
/** 筹备夹具：内存接缝上的会话，外加创建日志。 */
interface Harness {
  readonly sessions: Sessions
  readonly created: CreatedSession[]
  readonly rows: Map<string, string>
}

const ALICE = 'agent:alice'
const ROOM = 'room-1'
const LEGACY_SESSION = 'session-legacy'

/** Assemble one provisioner over a fake host (agents + default model only). */
/** 在一个假宿主（仅 agents 与默认模型）上组装一只筹备器。 */
function build(): Harness {
  const ctx = new Context()
  const created: CreatedSession[] = []
  const rows = new Map<string, string>()
  ctx.reflect.provide('agents', {
    create: async (options: CreatedSession) => { created.push(options) },
    get: (id: string) => (id === LEGACY_SESSION ? {} : undefined),
    resume: async () => { throw new Error('the fake host resumes nothing') },
  })
  ctx.reflect.provide('agentDefaultModel', {
    currentSelection: () => ({ provider: 'deepseek', model: 'deepseek-v4.1-flash' }),
  })
  const sessions = new Sessions({
    ctx,
    lookup: key => rows.get(key),
    remember: async (key, sessionId) => { rows.set(key, sessionId) },
  })
  return { sessions, created, rows }
}

describe('turn session workspace binding', () => {
  it('creates the session in the bound workspace under a workspace-scoped key', async () => {
    const { sessions, created, rows } = build()
    const id = await sessions.ensure(ALICE, ROOM, 'C:/ws/alpha')
    expect(created).toHaveLength(1)
    expect(created[0]?.meta.cwd).toBe('C:/ws/alpha')
    expect([...rows.entries()]).toEqual([[sessionKey(ALICE, ROOM, 'C:/ws/alpha'), id]])
    expect([...rows.keys()][0]).toBe(`${ALICE}\u0000${ROOM}\u0000C:/ws/alpha`)
  })

  it('starts a second session when the same agent and room move to another workspace', async () => {
    const { sessions, created, rows } = build()
    const alpha = await sessions.ensure(ALICE, ROOM, 'C:/ws/alpha')
    const beta = await sessions.ensure(ALICE, ROOM, 'C:/ws/beta')
    expect(beta).not.toBe(alpha)
    expect(created.map(entry => entry.meta.cwd)).toEqual(['C:/ws/alpha', 'C:/ws/beta'])
    expect(rows.size).toBe(2)
  })

  it('keeps the deployment default cwd and the legacy two-part key without a binding', async () => {
    const { sessions, created, rows } = build()
    const id = await sessions.ensure(ALICE, ROOM)
    expect(rows.has(`${ALICE}\u0000${ROOM}`)).toBe(true)
    expect([...rows.values()]).toEqual([id])
    // No workspace registry is provided: the resolution falls back to the process cwd.
    // 未提供工作区注册表：解析退回到进程 cwd。
    expect(created[0]?.meta.cwd).toBe(process.cwd())
  })

  it('resumes the session mapped under the legacy key', async () => {
    const { sessions, created, rows } = build()
    rows.set(`${ALICE}\u0000${ROOM}`, LEGACY_SESSION)
    const id = await sessions.ensure(ALICE, ROOM)
    expect(id).toBe(LEGACY_SESSION)
    expect(created).toHaveLength(0)
  })

  it('starts a fresh session once when a workspace binding appears beside a legacy mapping', async () => {
    const { sessions, created, rows } = build()
    rows.set(`${ALICE}\u0000${ROOM}`, LEGACY_SESSION)
    const id = await sessions.ensure(ALICE, ROOM, 'C:/ws/alpha')
    expect(id).not.toBe(LEGACY_SESSION)
    expect(created).toHaveLength(1)
    // Switching back resumes the session that always ran in the default workspace.
    // 切回去会恢复一直在默认工作区里跑的那个会话。
    rows.set(`${ALICE}\u0000${ROOM}`, LEGACY_SESSION)
    expect(await sessions.ensure(ALICE, ROOM)).toBe(LEGACY_SESSION)
  })
})

describe('session place attribution', () => {
  it('drops the workspace segment and keeps agent plus room', () => {
    expect(placeOfKey(sessionKey(ALICE, ROOM, 'C:/ws/alpha'))).toEqual({
      agentParticipantId: ALICE,
      roomId: ROOM,
    })
    expect(placeOfKey(sessionKey(ALICE, ROOM))).toEqual({ agentParticipantId: ALICE, roomId: ROOM })
    expect(placeOfKey('no-separator')).toBeUndefined()
  })

  it('attributes a workspace-scoped row to its room through the turn service', () => {
    const rows = [{ key: sessionKey(ALICE, ROOM, 'C:/ws/alpha'), session_id: 'session-1', updated_at: 1_000 }]
    const service = new TurnService(new RunStore(() => 1_000), () => rows, new ActivityBoard(() => 1_000))
    expect(service.sessionPlaceOf('session-1')).toEqual({ agentParticipantId: ALICE, roomId: ROOM })
  })
})
