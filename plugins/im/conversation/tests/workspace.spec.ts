/**
 * Room workspace binding: a group room can point its agent turns at one DSH
 * workspace and switch that binding later, while a direct room — whose two
 * seats are the room — refuses. A same-value switch writes nothing, and
 * omitting the path clears the binding so turns fall back to the deployment
 * default.
 *
 * 房间工作区绑定：群聊房间可以把智能体回合指向某个 DSH 工作区、之后再切换，而私聊——两个座位
 * 就是房间——拒绝。同值切换不写入，省略路径即清除绑定，让回合回落到部署默认。
 */

import { describe, expect, it } from 'vitest'
import { ConvStorage } from '../src/store.ts'
import { RoomService } from '../src/rooms.ts'
import { MemoryTables } from './memory-tables.ts'

/** One room service over a fresh memory seam with a settable clock. */
/** 一只跑在全新内存接缝上的房间服务，时钟可设置。 */
function build(): { readonly rooms: RoomService; readonly setClock: (at: number) => void } {
  let clock = 1_000
  const store = new ConvStorage()
  store.attach(new MemoryTables())
  return {
    rooms: new RoomService({ store, now: () => clock }),
    setClock: at => { clock = at },
  }
}

const ALPHA = 'C:/ws/alpha'
const BETA = 'C:/ws/beta'

describe('room workspace binding', () => {
  it('stores the workspace path a room is created with', async () => {
    const { rooms } = build()
    const room = await rooms.createRoom({
      kind: 'group',
      workspacePath: ALPHA,
      memberIds: ['human:owner', 'agent:default'],
    })
    expect(room.workspacePath).toBe(ALPHA)
    expect(rooms.room(room.id)?.workspacePath).toBe(ALPHA)
    expect(rooms.list()[0]?.workspacePath).toBe(ALPHA)
  })

  it('leaves the binding absent when creation names no workspace', async () => {
    const { rooms } = build()
    const room = await rooms.createRoom({ kind: 'group', memberIds: ['human:owner'] })
    expect(room.workspacePath).toBeUndefined()
  })

  it('switches the binding and bumps updated_at', async () => {
    const { rooms, setClock } = build()
    const room = await rooms.createRoom({ kind: 'group', workspacePath: ALPHA, memberIds: ['human:owner'] })
    setClock(2_000)
    const switched = await rooms.setWorkspace({
      roomId: room.id,
      actorId: 'human:owner',
      workspacePath: BETA,
    })
    expect(switched.workspacePath).toBe(BETA)
    expect(switched.updatedAt).toBe(2_000)
    expect(rooms.room(room.id)?.workspacePath).toBe(BETA)
  })

  it('treats a same-value switch as an idempotent no-op', async () => {
    const { rooms, setClock } = build()
    const room = await rooms.createRoom({ kind: 'group', workspacePath: ALPHA, memberIds: ['human:owner'] })
    setClock(2_000)
    await rooms.setWorkspace({ roomId: room.id, actorId: 'human:owner', workspacePath: BETA })
    setClock(3_000)
    const again = await rooms.setWorkspace({ roomId: room.id, actorId: 'human:owner', workspacePath: BETA })
    expect(again.updatedAt).toBe(2_000)
    expect(again.workspacePath).toBe(BETA)
  })

  it('clears the binding so turns fall back to the deployment default', async () => {
    const { rooms, setClock } = build()
    const room = await rooms.createRoom({ kind: 'group', workspacePath: ALPHA, memberIds: ['human:owner'] })
    setClock(2_000)
    const cleared = await rooms.setWorkspace({ roomId: room.id, actorId: 'human:owner' })
    expect(cleared.workspacePath).toBeUndefined()
    expect(cleared.updatedAt).toBe(2_000)
    expect(rooms.room(room.id)?.workspacePath).toBeUndefined()
  })

  it('refuses a direct room, whose two seats are the room itself', async () => {
    const { rooms } = build()
    const room = await rooms.createRoom({ kind: 'direct', memberIds: ['human:owner', 'agent:default'] })
    await expect(rooms.setWorkspace({
      roomId: room.id,
      actorId: 'human:owner',
      workspacePath: ALPHA,
    })).rejects.toMatchObject({ code: 'STATE_CONFLICT' })
    expect(rooms.room(room.id)?.workspacePath).toBeUndefined()
  })

  it('reads a non-member actor and an absent room as not-found', async () => {
    const { rooms } = build()
    const room = await rooms.createRoom({ kind: 'group', memberIds: ['human:owner'] })
    await expect(rooms.setWorkspace({
      roomId: room.id,
      actorId: 'human:person-1',
      workspacePath: ALPHA,
    })).rejects.toMatchObject({ code: 'CONVERSATION_NOT_FOUND' })
    await expect(rooms.setWorkspace({
      roomId: 'conv-missing',
      actorId: 'human:owner',
      workspacePath: ALPHA,
    })).rejects.toMatchObject({ code: 'CONVERSATION_NOT_FOUND' })
    expect(rooms.room(room.id)?.workspacePath).toBeUndefined()
  })

  it('round-trips the binding through the projectable room view', async () => {
    const { rooms } = build()
    const room = await rooms.createRoom({ kind: 'group', workspacePath: ALPHA, memberIds: ['human:owner'] })
    expect(rooms.room(room.id)).toMatchObject({ id: room.id, kind: 'group', workspacePath: ALPHA })
    expect(rooms.room(room.id)?.members).toEqual(['human:owner'])
  })
})
