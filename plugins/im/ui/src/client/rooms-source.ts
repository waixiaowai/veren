/**
 * The conversations tab's single observable over the `imConv` namespace: the
 * room list re-reads on the same 5s cadence as the catalog, and opening a room
 * fetches its members and timeline once (the panel's refresh re-reads).
 *
 * 会话页基于 `imConv` 命名空间的唯一可观察对象：房间列表与目录同按 5s 节奏重读，打开
 * 房间会拉一次成员与时间线（页面的刷新按钮会重读）。
 *
 * @module @veren/im-ui/client/rooms-source
 */

import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'
import type { ImConvApi, RoomsSnapshot } from './remote.ts'

/** How long the open tab waits between room-list re-reads, in milliseconds. */
/** 打开的页面两次房间列表重读之间的等待时长（毫秒）。 */
const ROOMS_POLL_MS = 5_000

/** Mutable state shared by the rooms source's closures. */
/** rooms source 各闭包共享的可变状态。 */
interface RoomsState {
  snapshot: RoomsSnapshot
  timer: ReturnType<typeof globalThis.setInterval> | undefined
  listeners: Set<() => void>
}

/** Merge one partial rooms snapshot and notify every listener. */
/** 合并一份部分 rooms 快照并通知所有监听者。 */
function publish(state: RoomsState, next: Partial<RoomsSnapshot>): void {
  state.snapshot = { ...state.snapshot, ...next }
  for (const listener of [...state.listeners]) listener()
}

/** One room-list read; failures surface as the snapshot's error line. */
/** 一次房间列表读取；失败进入快照的错误行。 */
async function readRooms(api: ImConvApi, state: RoomsState): Promise<void> {
  const result = await api.rooms()
  if (!result.ok) {
    publish(state, { status: 'error', error: result.error.message })
    return
  }
  // 工作区列表随房间一起发布：切换器与信息栏读的是同一次读取，不会各自过期。
  // The workspace list is published with the rooms: the switcher and the rail read
  // one and the same read, so neither can go stale on its own.
  publish(state, {
    rooms: result.value.rooms,
    workspaces: result.value.workspaces ?? [],
    ...(result.value.defaultWorkspacePath === undefined ? {} : { defaultWorkspacePath: result.value.defaultWorkspacePath }),
    status: 'ready',
    error: '',
  })
}

/** One unread read for the viewer; a failure keeps the previous counts. */
/** 一次查看者未读数读取；失败保留上一次的计数。 */
async function readUnread(api: ImConvApi, state: RoomsState, viewerId: string): Promise<void> {
  const result = await api.unreadCounts({ participantId: viewerId })
  if (!result.ok) return
  publish(state, { unread: result.value.counts })
}

/**
 * Advance the viewer's read cursor to the newest message of the open room and
 * re-read the counts, so opening a room clears its badge.
 * 把查看者的已读游标推进到打开房间的最新一条，并重读计数，因此打开房间即清掉徽标。
 */
async function advanceCursor(api: ImConvApi, state: RoomsState, viewerId: string): Promise<void> {
  const roomId = state.snapshot.openRoomId
  if (roomId === undefined) return
  const newest = state.snapshot.messages[state.snapshot.messages.length - 1]
  if (newest === undefined) return
  await api.markRead({ roomId, participantId: viewerId, sequence: newest.sequence })
  await readUnread(api, state, viewerId)
}

/** Fetch the open room's members and full timeline (v1: full read per open). */
/** 拉取打开房间的成员与完整时间线（v1：每次打开全量读）。 */
async function readRoom(api: ImConvApi, state: RoomsState, roomId: string): Promise<void> {
  const [members, messages] = await Promise.all([
    api.roomMembers({ roomId }),
    api.messages({ roomId, limit: 200 }),
  ])
  publish(state, {
    ...(members.ok ? { members: members.value.members } : {}),
    ...(messages.ok ? { messages: messages.value.messages } : { error: messages.ok ? '' : messages.value.error.message }),
  })
}

/** One listener left: stop the poll timer for the last one. */
/** 一个监听者离开：最后一个离开时停止轮询。 */
function unsubscribe(state: RoomsState, listener: () => void): void {
  state.listeners.delete(listener)
  if (state.listeners.size !== 0) return
  if (state.timer !== undefined) globalThis.clearInterval(state.timer)
  state.timer = undefined
}

/** First listener starts the room polling; the unsubscribe path cleans up. */
/** 第一个监听者启动房间轮询；取消订阅路径负责清理。 */
function subscribe(api: ImConvApi, state: RoomsState, viewerId: string, listener: () => void): () => void {
  state.listeners.add(listener)
  if (state.listeners.size === 1) {
    void readRooms(api, state)
    void readUnread(api, state, viewerId)
    // 列表、未读与打开中的时间线一起轮询：智能体的回复是别人写进来的新事实，只刷列表不刷
    // 时间线会让页面看起来「没人回」。
    // Poll the list, the counts and the open timeline together: an agent's reply
    // is a fact someone else wrote, and refreshing only the list makes the page
    // look like nobody answered.
    state.timer = globalThis.setInterval(() => {
      void readRooms(api, state)
      void readUnread(api, state, viewerId)
      const open = state.snapshot.openRoomId
      if (open !== undefined) void readRoom(api, state, open).then(() => advanceCursor(api, state, viewerId))
    }, ROOMS_POLL_MS)
  }
  return () => { unsubscribe(state, listener) }
}

/** Open one room: clear the pane, read the timeline, then clear its badge. */
/** 打开一个房间：清空面板、读取时间线，然后清掉它的未读徽标。 */
function openRoomOf(api: ImConvApi, state: RoomsState, viewerId: string, roomId: string | undefined): void {
  publish(state, { openRoomId: roomId, messages: [], members: [] })
  if (roomId === undefined) return
  void readRoom(api, state, roomId).then(() => advanceCursor(api, state, viewerId))
}

/**
 * One owner write into the open room; the timeline re-reads on success.
 * Resolves whether the write committed, so the composer can keep a failed
 * draft in the input (design §26.3).
 * 向打开中的房间写一条所有者消息；成功后重读时间线。返回是否写入成功，供输入区在失败时
 * 保留草稿（设计 §26.3）。
 */
async function sendMessage(api: ImConvApi, state: RoomsState, viewerId: string, body: string): Promise<boolean> {
  const roomId = state.snapshot.openRoomId
  if (roomId === undefined || state.snapshot.sending) return false
  publish(state, { sending: true, error: '' })
  // 幂等键每次提交一枚：失败重试是同一条消息，重复点击不会写两条。
  // One idempotency key per submit: a retry is the same message, and a double
  // click never writes twice.
  const result = await api.post({ roomId, body, clientId: globalThis.crypto.randomUUID() })
  if (!result.ok) {
    publish(state, { sending: false, status: 'error', error: result.error.message })
    return false
  }
  publish(state, { sending: false })
  await readRoom(api, state, roomId)
  // 自己的写入按定义已读：立刻把游标推到自己这条，未读徽标不会因为自己发言而亮。
  // Your own write is read by definition: advance the cursor to it so the badge
  // never lights up for your own message.
  await advanceCursor(api, state, viewerId)
  return true
}

/** Create one internal room, refresh the list, and open it. */
/** 创建一个内部房间，刷新列表并打开它。 */
async function createRoom(
  api: ImConvApi,
  state: RoomsState,
  viewerId: string,
  input: {
    readonly title?: string
    readonly kind?: 'direct' | 'group'
    readonly memberIds?: readonly string[]
  },
): Promise<void> {
  const result = await api.createRoom({
    kind: input.kind ?? 'direct',
    ...(input.title === undefined ? {} : { title: input.title }),
    memberIds: input.memberIds ?? [viewerId, 'agent:default'],
  })
  if (!result.ok) {
    publish(state, { status: 'error', error: result.error.message })
    return
  }
  await readRooms(api, state)
  openRoomOf(api, state, viewerId, result.value.room.id)
}

/**
 * Seat more people or agents in one group room. The room list re-reads on
 * success, and the open room re-reads its members, so a new seat shows up in
 * the rail and the header at once instead of after the next poll.
 * 往一个群聊里追加人或智能体。成功后重读房间列表；打开中的房间还会重读成员，新座位立刻
 * 出现在侧栏与页头，而不是等下一轮轮询。
 */
async function inviteMembers(
  api: ImConvApi,
  state: RoomsState,
  roomId: string,
  memberIds: readonly string[],
): Promise<boolean> {
  const result = await api.addMembers({ roomId, memberIds })
  if (!result.ok) {
    publish(state, { status: 'error', error: result.error.message })
    return false
  }
  await readRooms(api, state)
  if (state.snapshot.openRoomId === roomId) await readRoom(api, state, roomId)
  return true
}

/**
 * Unseat one member from one group room. Same refresh discipline as the
 * invite: the room list re-reads on success, and the open room re-reads its
 * members, so the removed seat disappears at once instead of after the next
 * poll. A refusal keeps the roster and surfaces the host's error line.
 * 从一个群聊移除一名成员。与邀请同样的刷新纪律：成功后重读房间列表；打开中的房间还会重读
 * 成员，被移除的座位立刻消失，而不是等下一轮轮询。失败时保留名册并给出宿主的错误行。
 */
async function removeMember(
  api: ImConvApi,
  state: RoomsState,
  roomId: string,
  memberId: string,
): Promise<boolean> {
  const result = await api.removeMember({ roomId, memberId })
  if (!result.ok) {
    publish(state, { status: 'error', error: result.error.message })
    return false
  }
  await readRooms(api, state)
  if (state.snapshot.openRoomId === roomId) await readRoom(api, state, roomId)
  return true
}

/**
 * Bind one group room to a DSH workspace. The room list re-reads on success
 * (the header, the chip and the rail all read the binding from it), and the open
 * room re-reads its members and timeline. A refusal keeps the roster and the
 * room exactly as they were and only surfaces the host's error line.
 * 把一个群聊房间绑定到某个 DSH 工作区。成功后重读房间列表（页头、工作区标签与信息栏都从
 * 那里读绑定），并重读打开房间的成员与时间线。失败时名册与房间原样保留，只上屏宿主错误行。
 */
async function setRoomWorkspace(
  api: ImConvApi,
  state: RoomsState,
  roomId: string,
  workspacePath: string,
): Promise<boolean> {
  const result = await api.setRoomWorkspace({ roomId, workspacePath })
  if (!result.ok) {
    publish(state, { status: 'error', error: result.error.message })
    return false
  }
  await readRooms(api, state)
  if (state.snapshot.openRoomId === roomId) await readRoom(api, state, roomId)
  return true
}

/** Build the conversations tab's observable and its callbacks. */
/** 构建会话页的可观察对象与回调。 */
export function createRoomsSource(api: ImConvApi, viewerId: string): {
  readonly source: HostObservable<RoomsSnapshot>
  readonly openRoom: (roomId: string | undefined) => void
  readonly refresh: () => void
  readonly send: (body: string) => Promise<boolean>
  readonly createRoom: (input: { readonly title?: string; readonly kind?: 'direct' | 'group'; readonly memberIds?: readonly string[] }) => void
  readonly invite: (roomId: string, memberIds: readonly string[]) => Promise<boolean>
  readonly removeMember: (roomId: string, memberId: string) => Promise<boolean>
  readonly setWorkspace: (roomId: string, workspacePath: string) => Promise<boolean>
} {
  const state: RoomsState = {
    snapshot: {
      rooms: [], workspaces: [], openRoomId: undefined, messages: [], members: [], unread: [],
      status: 'loading', error: '', sending: false,
    },
    timer: undefined,
    listeners: new Set(),
  }
  return {
    source: {
      getSnapshot: () => state.snapshot,
      subscribe: listener => subscribe(api, state, viewerId, listener),
    },
    openRoom: roomId => { openRoomOf(api, state, viewerId, roomId) },
    refresh: () => {
      void readRooms(api, state)
      void readUnread(api, state, viewerId)
      const open = state.snapshot.openRoomId
      if (open !== undefined) void readRoom(api, state, open).then(() => advanceCursor(api, state, viewerId))
    },
    send: body => sendMessage(api, state, viewerId, body),
    createRoom: input => { void createRoom(api, state, viewerId, input) },
    invite: (roomId, memberIds) => inviteMembers(api, state, roomId, memberIds),
    removeMember: (roomId, memberId) => removeMember(api, state, roomId, memberId),
    setWorkspace: (roomId, workspacePath) => setRoomWorkspace(api, state, roomId, workspacePath),
  }
}
