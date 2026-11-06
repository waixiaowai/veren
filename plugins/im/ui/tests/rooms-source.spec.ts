/**
 * The conversations source: creating a room opens it, and sending posts the
 * composer's body into that room. Both are the panel's only write paths, so a
 * regression here makes the page read-only again.
 *
 * 会话 source：新建房间后会打开它，发送会把输入区的正文写进那个房间。这两条是面板唯一的写入
 * 路径，坏掉的话页面又变成只读。
 */

import { describe, expect, it, vi } from 'vitest'
import type { ImConvApi, Message, Room, RoomWorkspaceOption } from '../src/client/remote.ts'
import { createRoomsSource } from '../src/client/rooms-source.ts'

/** The fake host's workspace registry: one deployment default and one named. */
const WORKSPACES: readonly RoomWorkspaceOption[] = [
  { id: 'ws-default', title: '默认工作区', path: '/w/default', isDefault: true },
  { id: 'ws-cms', title: 'cms', path: '/w/cms', isDefault: false },
]
const DEFAULT_PATH = '/w/default'

/** One room as the fake host returns it. */
function roomOf(id: string, title: string | undefined, workspacePath?: string): Room {
  return {
    id,
    kind: 'direct',
    ...(title === undefined ? {} : { title }),
    ...(workspacePath === undefined ? {} : { workspacePath }),
    members: ['human:owner', 'agent:default'],
    createdAt: 1,
    updatedAt: 1,
  }
}

/** One message as the fake host returns it. */
function messageOf(roomId: string, body: string): Message {
  return { id: 'm1', roomId, authorId: 'human:owner', kind: 'text', body, sequence: 1, createdAt: 1 }
}

/** A fake conversation host: rooms and messages live in this closure. */
function fakeApi(): ImConvApi & { roomsTable: Room[] } {
  const roomsTable: Room[] = []
  const api = {
    roomsTable,
    rooms: async () => ({ ok: true, value: { rooms: roomsTable, workspaces: WORKSPACES, defaultWorkspacePath: DEFAULT_PATH } }),
    roomMembers: async () => ({ ok: true, value: { members: [] } }),
    messages: async () => ({ ok: true, value: { messages: [] } }),
    post: async (request: { roomId: string; body: string }) => ({
      ok: true as const,
      value: { message: messageOf(request.roomId, request.body), replayed: false },
    }),
    createRoom: async (request: { title?: string }) => {
      const room = roomOf('conv-1', request.title)
      roomsTable.push(room)
      return { ok: true as const, value: { room } }
    },
    addMembers: async (request: { roomId: string; memberIds: readonly string[] }) => {
      const at = roomsTable.findIndex(item => item.id === request.roomId)
      const room = roomsTable[at] ?? roomOf(request.roomId, undefined)
      const seated = { ...room, members: [...room.members, ...request.memberIds] }
      if (at === -1) roomsTable.push(seated)
      else roomsTable[at] = seated
      return { ok: true as const, value: { room: seated } }
    },
    setRoomWorkspace: async (request: { roomId: string; workspacePath: string }) => {
      const at = roomsTable.findIndex(item => item.id === request.roomId)
      const room = roomsTable[at]
      if (room === undefined) return { ok: false as const, error: { code: 'CONVERSATION_NOT_FOUND', message: 'not found' } }
      const bound = { ...room, workspacePath: request.workspacePath }
      roomsTable[at] = bound
      return { ok: true as const, value: { room: bound } }
    },
    markRead: async () => ({ ok: true as const, value: { cursor: { lastReadSequence: 0 } } }),
    unreadCounts: async () => ({ ok: true as const, value: { counts: [] } }),
    removeMember: async (request: { roomId: string; memberId: string }) => {
      const at = roomsTable.findIndex(item => item.id === request.roomId)
      if (at === -1) return { ok: false as const, error: { code: 'CONVERSATION_NOT_FOUND', message: 'not found' } }
      const room = roomsTable[at]
      const seated = { ...room, members: room.members.filter(id => id !== request.memberId) }
      roomsTable[at] = seated
      return { ok: true as const, value: { room: seated } }
    },
  }
  return api as ImConvApi & { roomsTable: Room[] }
}

describe('createRoomsSource', () => {
  it('creates a room and opens it', async () => {
    const api = fakeApi()
    const source = createRoomsSource(api, 'human:owner')
    const stop = source.source.subscribe(() => undefined)
    try {
      source.createRoom({ title: '测试会话' })
      await vi.waitFor(() => { expect(source.source.getSnapshot().rooms).toHaveLength(1) })
      expect(source.source.getSnapshot().openRoomId).toBe('conv-1')
      expect(api.roomsTable[0]?.title).toBe('测试会话')
    } finally {
      stop()
    }
  })

  it('creates a group with the chosen members and opens it', async () => {
    const api = fakeApi()
    const sent: { kind: string; memberIds: readonly string[] }[] = []
    const source = createRoomsSource({
      ...api,
      createRoom: async request => {
        sent.push({ kind: request.kind, memberIds: request.memberIds ?? [] })
        const room = roomOf('conv-2', request.title)
        return { ok: true as const, value: { room } }
      },
    }, 'human:owner')
    const stop = source.source.subscribe(() => undefined)
    try {
      source.createRoom({ kind: 'group', title: '小群', memberIds: ['human:owner', 'agent:default', 'human:person-1'] })
      await vi.waitFor(() => { expect(source.source.getSnapshot().openRoomId).toBe('conv-2') })
      expect(sent).toEqual([{ kind: 'group', memberIds: ['human:owner', 'agent:default', 'human:person-1'] }])
    } finally {
      stop()
    }
  })

  it('posts into the open room and keeps the composer idle afterwards', async () => {
    const api = fakeApi()
    const source = createRoomsSource(api, 'human:owner')
    const stop = source.source.subscribe(() => undefined)
    try {
      source.createRoom({})
      await vi.waitFor(() => { expect(source.source.getSnapshot().openRoomId).toBe('conv-1') })
      const sent = await source.send('你好')
      expect(sent).toBe(true)
      expect(source.source.getSnapshot().sending).toBe(false)
    } finally {
      stop()
    }
  })

  it('seats invited members and rereads the open room at once', async () => {
    const api = fakeApi()
    const source = createRoomsSource(api, 'human:owner')
    const stop = source.source.subscribe(() => undefined)
    try {
      source.createRoom({ kind: 'group' })
      await vi.waitFor(() => { expect(source.source.getSnapshot().openRoomId).toBe('conv-1') })
      const joined = await source.invite('conv-1', ['agent:reviewer', 'human:person-1'])
      expect(joined).toBe(true)
      // 不等下一轮五秒轮询：入座成功后房间列表立刻重读。
      // No waiting for the next five-second poll: the list re-reads on success.
      expect(source.source.getSnapshot().rooms[0]?.members).toEqual([
        'human:owner', 'agent:default', 'agent:reviewer', 'human:person-1',
      ])
    } finally {
      stop()
    }
  })

  it('keeps the picker open on a refused invite and shows the host error', async () => {
    const api = fakeApi()
    const source = createRoomsSource({
      ...api,
      addMembers: async () => ({ ok: false as const, error: { code: 'STATE_CONFLICT', message: '私聊不能再加人' } }),
    }, 'human:owner')
    const stop = source.source.subscribe(() => undefined)
    try {
      source.createRoom({ kind: 'group' })
      await vi.waitFor(() => { expect(source.source.getSnapshot().openRoomId).toBe('conv-1') })
      const joined = await source.invite('conv-1', ['agent:reviewer'])
      expect(joined).toBe(false)
      expect(source.source.getSnapshot().error).toBe('私聊不能再加人')
    } finally {
      stop()
    }
  })

  it('unseats a removed member and rereads the open room at once', async () => {
    const api = fakeApi()
    const source = createRoomsSource(api, 'human:owner')
    const stop = source.source.subscribe(() => undefined)
    try {
      source.createRoom({ kind: 'group' })
      await vi.waitFor(() => { expect(source.source.getSnapshot().openRoomId).toBe('conv-1') })
      await source.invite('conv-1', ['human:person-1'])
      await vi.waitFor(() => { expect(source.source.getSnapshot().rooms[0]?.members).toContain('human:person-1') })
      const removed = await source.removeMember('conv-1', 'human:person-1')
      expect(removed).toBe(true)
      // 不等下一轮五秒轮询：移除成功后打开的房间立刻重读，座位即刻消失。
      // No waiting for the next five-second poll: the open room re-reads on
      // success and the seat disappears at once.
      expect(source.source.getSnapshot().rooms[0]?.members).not.toContain('human:person-1')
    } finally {
      stop()
    }
  })

  it('keeps the roster and shows the host error on a refused removal', async () => {
    const api = fakeApi()
    const source = createRoomsSource({
      ...api,
      removeMember: async () => ({ ok: false as const, error: { code: 'LAST_HUMAN_MEMBER', message: '不能移除最后一名人类' } }),
    }, 'human:owner')
    const stop = source.source.subscribe(() => undefined)
    try {
      source.createRoom({ kind: 'group' })
      await vi.waitFor(() => { expect(source.source.getSnapshot().openRoomId).toBe('conv-1') })
      const removed = await source.removeMember('conv-1', 'agent:default')
      expect(removed).toBe(false)
      expect(source.source.getSnapshot().error).toBe('不能移除最后一名人类')
      expect(source.source.getSnapshot().rooms[0]?.members).toContain('agent:default')
    } finally {
      stop()
    }
  })

  it('publishes the workspace registry and the deployment default with the rooms', async () => {
    const api = fakeApi()
    const source = createRoomsSource(api, 'human:owner')
    const stop = source.source.subscribe(() => undefined)
    try {
      await vi.waitFor(() => { expect(source.source.getSnapshot().workspaces).toHaveLength(2) })
      expect(source.source.getSnapshot().defaultWorkspacePath).toBe(DEFAULT_PATH)
    } finally {
      stop()
    }
  })

  it('binds a room to a workspace and rereads the list at once', async () => {
    const api = fakeApi()
    const source = createRoomsSource(api, 'human:owner')
    const stop = source.source.subscribe(() => undefined)
    try {
      source.createRoom({ kind: 'group', title: '项目群' })
      await vi.waitFor(() => { expect(source.source.getSnapshot().openRoomId).toBe('conv-1') })
      const bound = await source.setWorkspace('conv-1', '/w/cms')
      expect(bound).toBe(true)
      // 不等下一轮五秒轮询：绑定成功后房间列表立刻重读，页头标签与信息栏同步。
      // No waiting for the next five-second poll: the list re-reads on success,
      // so the header chip and the rail agree immediately.
      expect(source.source.getSnapshot().rooms[0]?.workspacePath).toBe('/w/cms')
    } finally {
      stop()
    }
  })

  it('keeps the room and the registry when the host refuses the binding', async () => {
    const api = fakeApi()
    const source = createRoomsSource({
      ...api,
      setRoomWorkspace: async () => ({ ok: false as const, error: { code: 'UNKNOWN_WORKSPACE', message: '没有这个工作区' } }),
    }, 'human:owner')
    const stop = source.source.subscribe(() => undefined)
    try {
      source.createRoom({ kind: 'group' })
      await vi.waitFor(() => { expect(source.source.getSnapshot().openRoomId).toBe('conv-1') })
      const bound = await source.setWorkspace('conv-1', '/w/nope')
      expect(bound).toBe(false)
      expect(source.source.getSnapshot().error).toBe('没有这个工作区')
      expect(source.source.getSnapshot().rooms).toHaveLength(1)
      expect(source.source.getSnapshot().workspaces).toHaveLength(2)
    } finally {
      stop()
    }
  })
})
