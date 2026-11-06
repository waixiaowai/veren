/**
 * The browser-side Remote definition and view types for the `imConv`
 * namespace — the conversation domain's web face.
 *
 * The Web client reaches Host services through a Remote contribution mounted
 * with `ctx.remote.$mount`; the shipped contributions are generated inside the
 * Harness checkout and this package lives outside it, so `createTypertRemoteInfo`
 * builds the same contribution by hand. This file is the one client-side
 * counterpart of the conversation host's `remote.ts` endpoints.
 *
 * The view types live in exactly one place — the conversation source — so this
 * module forwards them instead of restating the same shapes.
 *
 * `imConv` 命名空间的浏览器侧远端定义与视图类型——会话域的 Web 面。
 *
 * Web 客户端通过 `ctx.remote.$mount` 挂载的 Remote contribution 访问宿主服务；随发行版
 * 交付的 contribution 在 Harness 检出仓库内生成，而本包在其之外，因此用
 * `createTypertRemoteInfo` 手工构造同样的 contribution。本文件是宿主会话 `remote.ts`
 * 端点的唯一客户端对应物。
 *
 * 视图类型只有一份：在会话源码里，本模块只转发、不重写同形接口。
 *
 * @module @veren/im-ui/client/conv-remote
 */

import { z } from 'zod'
import { createTypertRemoteInfo } from '@deepseek-ai/dsh-typert-protocol/remote-info'
import type { TypertRemoteParameterSpec } from '@deepseek-ai/dsh-typert-protocol'
import type { Message, Room, RoomMember, RoomWorkspaceOption } from '../../../conversation/src/index.ts'
import { codec, parameter, type ImRemoteResult } from './remote-shared.ts'

export type { Message, Room, RoomMember, RoomWorkspaceOption }

/** One room's unread count for the panel's viewer. */
/** 面板查看者在某个房间的未读数。 */
export interface UnreadCount {
  readonly roomId: string
  readonly unread: number
}

/** The rooms-plus-timeline snapshot the conversations tab renders. */
/** 会话页渲染的房间加时间线快照。 */
export interface RoomsSnapshot {
  readonly rooms: readonly Room[]
  /**
   * The DSH workspaces a room may be bound to. Empty when the host resolves no
   * registry (older host, headless profile); the panel then hides the switcher
   * instead of pretending a workspace exists.
   * 房间可以绑定的 DSH 工作区。宿主解析不出注册表时（旧宿主、无头 profile）为空；面板据此
   * 隐藏切换器，而不是假装存在某个工作区。
   */
  readonly workspaces: readonly RoomWorkspaceOption[]
  /** The deployment default workspace path, when the host names one. */
  /** 部署默认工作区路径，宿主给出时才有。 */
  readonly defaultWorkspacePath?: string
  /** The open room's id; absent until the user opens one. */
  /** 打开中的房间 id；用户打开之前缺省。 */
  readonly openRoomId: string | undefined
  readonly messages: readonly Message[]
  readonly members: readonly RoomMember[]
  /** Per-room unread counts for the viewer. */
  /** 查看者在各房间的未读数。 */
  readonly unread: readonly UnreadCount[]
  readonly status: 'loading' | 'ready' | 'error'
  readonly error: string
  /** Whether one owner write is in flight (composer disabled meanwhile). */
  /** 是否有一笔所有者写入在途（其间输入区禁用）。 */
  readonly sending: boolean
}

/** The mounted `ctx.remote['imConv']` surface. */
/** 挂载后的 `ctx.remote['imConv']` 面。 */
export interface ImConvApi {
  readonly rooms: () => Promise<ImRemoteResult<{
    readonly rooms: readonly Room[]
    readonly workspaces: readonly RoomWorkspaceOption[]
    readonly defaultWorkspacePath?: string
  }>>
  readonly roomMembers: (request: { readonly roomId: string }) => Promise<ImRemoteResult<{ readonly members: readonly RoomMember[] }>>
  readonly messages: (request: {
    readonly roomId: string
    readonly sinceSequence?: number
    readonly limit?: number
  }) => Promise<ImRemoteResult<{ readonly messages: readonly Message[] }>>
  /** Post one owner message; the host rejects non-member authors. */
  /** 以所有者身份写一条消息；宿主会拒绝非成员作者。 */
  readonly post: (request: {
    readonly roomId: string
    readonly body: string
    readonly clientId?: string
  }) => Promise<ImRemoteResult<{ readonly message: Message; readonly replayed: boolean }>>
  /** Create one internal room and seat its members. */
  /** 创建一个内部房间并安排成员座位。 */
  readonly createRoom: (request: {
    readonly kind: 'direct' | 'group'
    readonly title?: string
    readonly memberIds: readonly string[]
    readonly workspacePath?: string
  }) => Promise<ImRemoteResult<{ readonly room: Room }>>
  /** Seat more people or agents in a group room; a direct room refuses. */
  /** 往群聊里追加人或智能体；私聊会拒绝。 */
  readonly addMembers: (request: {
    readonly roomId: string
    readonly memberIds: readonly string[]
  }) => Promise<ImRemoteResult<{ readonly room: Room }>>
  /** Remove one member from a group room; the last human refuses. */
  /** 从一个群聊移除一名成员；最后一名人类会被拒绝。 */
  readonly removeMember: (request: {
    readonly roomId: string
    readonly memberId: string
  }) => Promise<ImRemoteResult<{ readonly room: Room }>>
  /**
   * Bind one group room to a DSH workspace. The host refuses a direct room and
   * rejects a path the workspace registry does not list.
   * 把一个群聊房间绑定到某个 DSH 工作区。宿主拒绝私聊，并拒绝注册表里没有的路径。
   */
  readonly setRoomWorkspace: (request: {
    readonly roomId: string
    readonly workspacePath: string
  }) => Promise<ImRemoteResult<{ readonly room: Room }>>
  /** Every room's unread count for one participant. */
  /** 一个参与者在每个房间的未读数。 */
  readonly unreadCounts: (request: {
    readonly participantId: string
  }) => Promise<ImRemoteResult<{ readonly counts: readonly UnreadCount[] }>>
  readonly markRead: (request: {
    readonly roomId: string
    readonly participantId: string
    readonly sequence: number
  }) => Promise<ImRemoteResult<{ readonly cursor: { readonly lastReadSequence: number } }>>
}

// ---- 请求/结果 schema（looseObject：宿主加字段不弄挂客户端）----
// ---- request/result schemas (looseObject: host additions cannot break the page) ----

const ROOM_REQUEST = z.looseObject({ roomId: z.string() })
const MESSAGES_REQUEST = z.looseObject({
  roomId: z.string(), sinceSequence: z.number().optional(), limit: z.number().optional(),
})
const POST_REQUEST = z.looseObject({ roomId: z.string(), body: z.string().min(1), clientId: z.string().optional() })
const CREATE_ROOM_REQUEST = z.looseObject({
  kind: z.enum(['direct', 'group']),
  title: z.string().optional(),
  memberIds: z.array(z.string().min(1)).min(1),
  workspacePath: z.string().min(1).optional(),
})
const ADD_MEMBERS_REQUEST = z.looseObject({
  roomId: z.string().min(1),
  memberIds: z.array(z.string().min(1)).min(1),
})
const REMOVE_MEMBER_REQUEST = z.looseObject({ roomId: z.string().min(1), memberId: z.string().min(1) })
const SET_ROOM_WORKSPACE_REQUEST = z.looseObject({
  roomId: z.string().min(1),
  workspacePath: z.string().min(1),
})
const MARK_READ_REQUEST = z.looseObject({ roomId: z.string(), participantId: z.string(), sequence: z.number() })
const UNREAD_REQUEST = z.looseObject({ participantId: z.string().min(1) })

const ROOM_SCHEMA = z.looseObject({
  id: z.string(), kind: z.string(), title: z.string().optional(),
  workspacePath: z.string().optional(),
  members: z.array(z.string()), createdAt: z.number(), updatedAt: z.number(),
})
const WORKSPACE_SCHEMA = z.looseObject({
  id: z.string(), title: z.string(), path: z.string(), isDefault: z.boolean(),
})
const MEMBER_SCHEMA = z.looseObject({
  roomId: z.string(), participantId: z.string(), ordinal: z.number(), joinedAt: z.number(),
})
const MESSAGE_SCHEMA = z.looseObject({
  id: z.string(), roomId: z.string(), authorId: z.string(), kind: z.string(),
  body: z.string(), sequence: z.number(), clientId: z.string().optional(), createdAt: z.number(),
})
const UNREAD_SCHEMA = z.looseObject({ roomId: z.string(), unread: z.number() })
// `workspaces` stays optional in the codec so an older host that predates the
// binding contract still parses: the panel then simply keeps its switcher hidden.
// `workspaces` 在 codec 里保持可选，早于绑定契约的旧宿主仍能解析：面板照常把切换器藏起来。
const ROOMS_RESULT = z.looseObject({
  rooms: z.array(ROOM_SCHEMA),
  workspaces: z.array(WORKSPACE_SCHEMA).optional(),
  defaultWorkspacePath: z.string().optional(),
})

/** One direct invocation against the conversation gateway service. */
/** 面向会话网关服务的一次直接调用。 */
function convMethod(
  exportName: string,
  description: string,
  typeSymbol: string,
  parameters: readonly TypertRemoteParameterSpec[],
  result: () => z.ZodType,
): Record<string, unknown> {
  return {
    [`imConv/${exportName}`]: {
      service: 'imConversationGateway',
      description,
      invocation: { kind: 'direct' },
      parameters: [...parameters],
      result: codec(`imConv:${typeSymbol}:result`, result),
    },
  }
}

export const convRemote = createTypertRemoteInfo({
  package: '@veren/im-conversation',
  methods: {
    // 宿主 rooms() 不收参数：这里的参数表必须为空，否则客户端 api 会按 1 个入参校验，
    // 零参调用在运行时报 "expected 1 argument(s), got 0"。
    // The host's rooms() takes no argument: this table must stay empty, otherwise
    // the client api enforces one argument and a zero-arg call fails at runtime.
    ...convMethod('rooms', 'Every conversation room, plus the workspaces a room may bind.', 'rooms', [], () => ROOMS_RESULT),
    ...convMethod('roomMembers', 'One room memberships in roster order.', 'roomMembers', [
      parameter('request', 'imConv:roomMembers:request', () => ROOM_REQUEST),
    ], () => z.looseObject({ members: z.array(MEMBER_SCHEMA) })),
    ...convMethod('messages', 'One room messages after a sequence.', 'messages', [
      parameter('request', 'imConv:messages:request', () => MESSAGES_REQUEST),
    ], () => z.looseObject({ messages: z.array(MESSAGE_SCHEMA) })),
    ...convMethod('post', 'Post one owner message into a room.', 'post', [
      parameter('request', 'imConv:post:request', () => POST_REQUEST),
    ], () => z.looseObject({ message: MESSAGE_SCHEMA, replayed: z.boolean() })),
    ...convMethod('createRoom', 'Create one internal room and seat its members.', 'createRoom', [
      parameter('request', 'imConv:createRoom:request', () => CREATE_ROOM_REQUEST),
    ], () => z.looseObject({ room: ROOM_SCHEMA })),
    ...convMethod('addMembers', 'Seat more members in one group room.', 'addMembers', [
      parameter('request', 'imConv:addMembers:request', () => ADD_MEMBERS_REQUEST),
    ], () => z.looseObject({ room: ROOM_SCHEMA })),
    ...convMethod('removeMember', 'Remove one member from a group room.', 'removeMember', [
      parameter('request', 'imConv:removeMember:request', () => REMOVE_MEMBER_REQUEST),
    ], () => z.looseObject({ room: ROOM_SCHEMA })),
    ...convMethod('setRoomWorkspace', 'Bind one group room to a DSH workspace.', 'setRoomWorkspace', [
      parameter('request', 'imConv:setRoomWorkspace:request', () => SET_ROOM_WORKSPACE_REQUEST),
    ], () => z.looseObject({ room: ROOM_SCHEMA })),
    ...convMethod('markRead', 'Advance one read cursor.', 'markRead', [
      parameter('request', 'imConv:markRead:request', () => MARK_READ_REQUEST),
    ], () => z.looseObject({ cursor: z.looseObject({ lastReadSequence: z.number() }) })),
    ...convMethod('unreadCounts', 'Unread counts for one participant across every room.', 'unreadCounts', [
      parameter('request', 'imConv:unreadCounts:request', () => UNREAD_REQUEST),
    ], () => z.looseObject({ counts: z.array(UNREAD_SCHEMA) })),
  } as Record<string, never>,
}, z)
