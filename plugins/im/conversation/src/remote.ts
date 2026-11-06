/**
 * The conversation remote: the domain's web face, as an `imConv` Remote
 * namespace. Deliberately thin transport: each Remote method forwards one
 * conversation-service call. The panel mounts this namespace alongside the
 * core's `im` namespace — each domain owns its transport face.
 *
 * 会话远端：域的 Web 面（`imConv` 远端命名空间）。刻意只做薄传输：每个 Remote 方法转发
 * 一次会话服务调用。面板把这个命名空间与核心的 `im` 命名空间一起挂载——每个域拥有自己的
 * 传输面。
 *
 * @module @veren/im-conversation/remote
 */

import type { Context } from '@deepseek-ai/cordis'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
// 类型-only：拉取 ctx.workspaceRegistry 的 declaration merging（房间工作区绑定的候选来源）
// / type-only: pulls the ctx.workspaceRegistry declaration merging (room workspace candidates)
import type {} from '@deepseek-ai/dsh-workspace'
import { ImError } from '@veren/im'
import { getOrThrow } from '@veren/core'
import { ConversationToken } from './service.ts'
import type { ConversationService } from './service.ts'
import type { RoomWorkspaceOption } from './types.ts'

/**
 * The owner participant every web-panel write speaks as. The panel is the
 * workspace owner's view in v1; a room seats this id before it accepts posts.
 * Web 面板每次写入所用的所有者参与者。v1 里面板就是工作区所有者视角；房间接纳写入前
 * 必须已给这个 id 安排座位。
 */
const OWNER_PARTICIPANT = 'human:owner'

/** The workspace picker's options plus the deployment default they mark. */
/** 工作区选择器的选项，以及它们所标记的部署默认。 */
interface WorkspaceCatalog {
  readonly options: RoomWorkspaceOption[]
  readonly defaultPath?: string
}

/**
 * The web surface over the conversation facade. Injects the conversation
 * token: the same plugin's apply provided it a tick earlier, and cordis
 * resolves the token whenever it is ready (G13). The workspace registry is how
 * a room's agent turns get bound to a DSH workspace.
 * 会话门面之上的 Web 面。注入会话令牌：同一插件的 apply 稍早提供了它，cordis 在就绪时
 * 解析令牌（G13）。工作区注册表是房间智能体回合绑定到某个 DSH 工作区的来源。
 */
export class ConversationRemoteService extends TypertRemoteService {
  static inject = ['imConversation', 'workspaceRegistry']

  private readonly conversation: ConversationService

  constructor(ctx: Context) {
    super(ctx, 'imConversationGateway', { namespace: 'imConv' })
    this.conversation = getOrThrow(ctx, ConversationToken)
  }

  /**
   * Every room, plus the workspaces a room may be bound to. `workspaces`
   * carries `isDefault` for exactly the deployment default workspace
   * `initializeDefault` resolves; a throwing resolver states that the default
   * already exists and yields no path. An empty registry yields an empty list.
   * 全部房间，外加房间可以绑定的工作区。`workspaces` 只为 `initializeDefault` 解析出的那个
   * 部署默认工作区标记 `isDefault`；抛错的解析器只陈述「默认已存在」并不产出路径。空注册表
   * 产出空列表。
   */
  @Remote('rooms')
  async rooms() {
    const catalog = await this.workspaceCatalog()
    return {
      rooms: this.conversation.rooms(),
      workspaces: catalog.options,
      ...(catalog.defaultPath === undefined ? {} : { defaultWorkspacePath: catalog.defaultPath }),
    }
  }

  /** One room's memberships, roster order. */
  @Remote('roomMembers')
  async roomMembers(request: { readonly roomId: string }) {
    return { members: this.conversation.memberships(request.roomId) }
  }

  /** One room's messages after a sequence, ascending. */
  @Remote('messages')
  async messages(request: { readonly roomId: string; readonly sinceSequence?: number; readonly limit?: number }) {
    return {
      messages: this.conversation.list({
        roomId: request.roomId,
        ...(request.sinceSequence === undefined ? {} : { sinceSequence: request.sinceSequence }),
        ...(request.limit === undefined ? {} : { limit: request.limit }),
      }),
    }
  }

  /**
   * Post one human message into a room. The author is the workspace owner:
   * the web panel is the owner's view (v1), and the service rejects a
   * non-member author, so the room must already seat `human:owner`.
   * 以工作区所有者身份写一条消息。Web 面板是所有者视角（v1），而服务会拒绝非成员作者，
   * 因此房间必须已经给 `human:owner` 安排了座位。
   */
  @Remote('post')
  async post(request: { readonly roomId: string; readonly body: string; readonly clientId?: string }) {
    return this.conversation.post({
      roomId: request.roomId,
      actorId: OWNER_PARTICIPANT,
      kind: 'text',
      body: request.body,
      ...(request.clientId === undefined ? {} : { clientId: request.clientId }),
    })
  }

  /**
   * Create one internal room (group or direct) and seat its members. This is
   * the panel's "new conversation" entry: without it a room can only appear
   * from channel ingest, which leaves a host without a bound channel unusable.
   * A request without `workspacePath` binds the deployment default; a supplied
   * path must be one the registry lists.
   * 创建一个内部房间（群聊或私聊）并安排成员座位。这是面板的「新建会话」入口：没有它，
   * 房间只能由渠道入站产生，未绑定渠道的宿主将无法使用。未给 `workspacePath` 的请求绑定部署
   * 默认；给出的路径必须是注册表列出的那一个。
   */
  @Remote('createRoom')
  async createRoom(request: {
    readonly kind: 'direct' | 'group'
    readonly title?: string
    readonly memberIds: readonly string[]
    readonly workspacePath?: string
  }) {
    const catalog = await this.workspaceCatalog()
    if (request.workspacePath !== undefined) this.requireKnownPath(catalog, request.workspacePath)
    const workspacePath = request.workspacePath ?? catalog.defaultPath
    const room = await this.conversation.createRoom({
      kind: request.kind,
      ...(request.title === undefined ? {} : { title: request.title }),
      ...(workspacePath === undefined ? {} : { workspacePath }),
      memberIds: [...request.memberIds],
    })
    return { room }
  }

  /**
   * Switch one group room onto a DSH workspace, acting as the workspace owner
   * like every other panel write. The path must be one the registry lists;
   * the domain refuses a direct room and treats a same-value request as a
   * no-op.
   * 把一个群聊房间切换到某个 DSH 工作区，行动方与其余面板写入一样是工作区所有者。路径必须
   * 在注册表列表内；领域层拒绝私聊，并把同值请求当作无操作。
   */
  @Remote('setRoomWorkspace')
  async setRoomWorkspace(request: { readonly roomId: string; readonly workspacePath: string }) {
    const catalog = await this.workspaceCatalog()
    this.requireKnownPath(catalog, request.workspacePath)
    const room = await this.conversation.setWorkspace({
      roomId: request.roomId,
      actorId: OWNER_PARTICIPANT,
      workspacePath: request.workspacePath,
    })
    return { room }
  }

  /**
   * Seat more people or agents in one group room. The acting party is the
   * workspace owner, exactly like posting; a direct room refuses the call
   * because its two seats are the room.
   * 为一个群聊房间追加人或智能体。行动方与写入一样是工作区所有者；私聊房间会拒绝该调用，
   * 因为它的两个座位就是房间本身。
   */
  @Remote('addMembers')
  async addMembers(request: { readonly roomId: string; readonly memberIds: readonly string[] }) {
    const room = await this.conversation.addMembers({
      roomId: request.roomId,
      actorId: OWNER_PARTICIPANT,
      memberIds: [...request.memberIds],
    })
    return { room }
  }

  /**
   * Remove one member from a group room, acting as the workspace owner, the
   * same acting party as posting and adding. The last human member and the
   * owner themselves are refused by the domain.
   * 以工作区所有者身份从一个群聊移除一名成员，行动方与写入和邀请一致。最后一名人类成员与
   * 所有者本人由领域层拒绝。
   */
  @Remote('removeMember')
  async removeMember(request: { readonly roomId: string; readonly memberId: string }) {
    const room = await this.conversation.removeMember({
      roomId: request.roomId,
      actorId: OWNER_PARTICIPANT,
      targetId: request.memberId,
    })
    return { room }
  }

  /**
   * Unread counts for one participant across every room, as the sidebar renders
   * them. One call per poll instead of one call per room.
   * 一个参与者在全部房间的未读数，供侧栏渲染。每次轮询一次调用，而不是每个房间一次。
   */
  @Remote('unreadCounts')
  async unreadCounts(request: { readonly participantId: string }) {
    const counts = this.conversation.rooms().map(room => ({
      roomId: room.id,
      unread: this.conversation.unread(room.id, request.participantId),
    }))
    return { counts }
  }

  /** Advance one read cursor (the panel marks what the human saw). */
  @Remote('markRead')
  async markRead(request: { readonly roomId: string; readonly participantId: string; readonly sequence: number }) {
    const cursor = await this.conversation.markRead(request.roomId, request.participantId, request.sequence)
    return { cursor }
  }

  /**
   * Read the host's workspace registry as picker options. The deployment
   * default is the workspace `initializeDefault` resolves; the thrown resolver
   * is how the registry says the default already exists, so a rejection is the
   * ordinary "default is set" answer, not a failure.
   * 把宿主的工作区注册表读成选择项。部署默认就是 `initializeDefault` 解析出的工作区；抛错的
   * 解析器是注册表表达「默认已存在」的方式，因此拒绝是「默认已设置」的常规答复，不是失败。
   */
  private async workspaceCatalog(): Promise<WorkspaceCatalog> {
    const registry = this.ctx.workspaceRegistry
    const workspaces = registry.list()
    if (workspaces.length === 0) return { options: [] }
    const preferred = await registry.initializeDefault(async () => {
      throw new Error('im-conversation: the default workspace already exists; the resolver must not run')
    }).catch(() => undefined)
    const defaultPath = preferred?.path
    return {
      options: workspaces.map(workspace => ({
        id: String(workspace.id),
        title: workspace.title,
        path: workspace.path,
        isDefault: workspace.path === defaultPath,
      })),
      ...(defaultPath === undefined ? {} : { defaultPath }),
    }
  }

  /** Reject a workspace path the registry does not list. */
  /** 拒绝一个注册表未列出的工作区路径。 */
  private requireKnownPath(catalog: WorkspaceCatalog, path: string): void {
    if (catalog.options.some(option => option.path === path)) return
    throw new ImError('INVALID_ARGUMENT', `unknown workspace path: ${path}`)
  }
}
