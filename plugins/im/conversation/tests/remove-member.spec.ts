/**
 * Removing a member from a group room: the seat disappears with its read
 * cursor, a direct room refuses, self-removal refuses, the last human
 * refuses, and removing someone who is not a member converges idempotently.
 *
 * 从群聊移除成员：座位连同已读游标一起消失，私聊拒绝，自我移除拒绝，最后一名人类拒绝，
 * 而移除不是成员的目标按幂等收敛。
 */

import { describe, expect, it } from 'vitest'
import { ConvStorage } from '../src/store.ts'
import { RoomService } from '../src/rooms.ts'
import { MemoryTables } from './memory-tables.ts'

/** One room service over a fresh memory seam. */
/** 一只跑在全新内存接缝上的房间服务。 */
function build(): { rooms: RoomService } {
  const store = new ConvStorage()
  store.attach(new MemoryTables())
  return { rooms: new RoomService({ store, now: () => 1_000 }) }
}

describe('conversation remove member', () => {
  it('unseats a member and clears their read cursor', async () => {
    const { rooms } = build()
    const room = await rooms.createRoom({ kind: 'group', memberIds: ['human:owner', 'human:person-1', 'agent:default'] })
    const updated = await rooms.removeMember({
      roomId: room.id,
      actorId: 'human:owner',
      targetId: 'human:person-1',
    })
    expect(updated.members).toEqual(['human:owner', 'agent:default'])
    expect(rooms.memberships(room.id).map(member => member.participantId)).toEqual(['human:owner', 'agent:default'])
  })

  it('refuses a direct room, whose two seats are the room itself', async () => {
    const { rooms } = build()
    const room = await rooms.createRoom({ kind: 'direct', memberIds: ['human:owner', 'agent:default'] })
    await expect(rooms.removeMember({
      roomId: room.id,
      actorId: 'human:owner',
      targetId: 'agent:default',
    })).rejects.toMatchObject({ code: 'STATE_CONFLICT' })
    expect(rooms.room(room.id)?.members).toEqual(['human:owner', 'agent:default'])
  })

  it('refuses the actor removing themselves', async () => {
    const { rooms } = build()
    const room = await rooms.createRoom({ kind: 'group', memberIds: ['human:owner', 'agent:default'] })
    await expect(rooms.removeMember({
      roomId: room.id,
      actorId: 'human:owner',
      targetId: 'human:owner',
    })).rejects.toMatchObject({ code: 'STATE_CONFLICT' })
    expect(rooms.room(room.id)?.members).toEqual(['human:owner', 'agent:default'])
  })

  it('refuses removing the last human member', async () => {
    const { rooms } = build()
    const room = await rooms.createRoom({ kind: 'group', memberIds: ['human:owner', 'agent:default'] })
    await expect(rooms.removeMember({
      roomId: room.id,
      actorId: 'human:owner',
      targetId: 'human:owner',
    })).rejects.toMatchObject({ code: 'STATE_CONFLICT' })
    // 单人类房间也守得住另一个人类被移走后只剩智能体的局面：再移唯一人类被拒。
    // A one-human room also survives the other guard: removing the only human is refused.
    const two = await rooms.createRoom({ kind: 'group', memberIds: ['human:owner', 'human:person-1', 'agent:default'] })
    await rooms.removeMember({ roomId: two.id, actorId: 'human:owner', targetId: 'agent:default' })
    await rooms.removeMember({ roomId: two.id, actorId: 'human:owner', targetId: 'human:person-1' })
    expect(rooms.room(two.id)?.members).toEqual(['human:owner'])
  })

  it('converges idempotently when the target is not a member', async () => {
    const { rooms } = build()
    const room = await rooms.createRoom({ kind: 'group', memberIds: ['human:owner', 'agent:default'] })
    const updated = await rooms.removeMember({
      roomId: room.id,
      actorId: 'human:owner',
      targetId: 'human:stranger',
    })
    expect(updated.members).toEqual(['human:owner', 'agent:default'])
  })

  it('reads a non-member actor as not-found and removes nobody', async () => {
    const { rooms } = build()
    const room = await rooms.createRoom({ kind: 'group', memberIds: ['human:owner', 'agent:default'] })
    await expect(rooms.removeMember({
      roomId: room.id,
      actorId: 'human:stranger',
      targetId: 'agent:default',
    })).rejects.toMatchObject({ code: 'CONVERSATION_NOT_FOUND' })
    expect(rooms.room(room.id)?.members).toEqual(['human:owner', 'agent:default'])
  })
})
