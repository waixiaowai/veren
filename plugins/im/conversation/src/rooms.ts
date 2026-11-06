/**
 * Room creation and membership: idempotent room provisioning, idempotent
 * joins, and the member-projection upkeep.
 *
 * Membership rows are the truth; the room row's `members` array is the listing
 * projection this module keeps in step. A repeat join updates nothing and
 * returns the existing membership — same as the design's composite-key
 * convergence.
 *
 * 房间创建与成员关系：幂等的房间筹备、幂等的加入，以及成员投影的维护。
 *
 * 成员关系行才是真值；房间行上的 `members` 数组是本模块随手维护的列表投影。重复加入不改
 * 任何东西、返回既有成员关系——与设计的复合键收敛一致。
 *
 * @module @veren/im-conversation/rooms
 */

import { randomUUID } from 'node:crypto'
import { ImError } from '@veren/im'
import type { Room, RoomKind, RoomMember } from './types.ts'
import { memberOf, roomOf } from './rows.ts'
import type { RoomRow } from './rows.ts'
import type { ConvStorage } from './store.ts'

/** Options for the room service; the clock is injectable for tests. */
/** 房间服务的选项；时钟可注入，供测试使用。 */
export interface RoomServiceOptions {
  readonly store: ConvStorage
  readonly now?: () => number
}

/** Room provisioning and membership. */
/** 房间筹备与成员关系。 */
export class RoomService {
  private readonly now: () => number

  /**
   * @param options - the backing store and an optional clock.
   */
  constructor(private readonly options: RoomServiceOptions) {
    this.now = options.now ?? Date.now
  }

  /**
   * Ensure one channel-backed room exists (idempotent by its deterministic
   * id) and seat every listed member. Seating is idempotent per member; a
   * `workspacePath` binds the room's agent turns to that workspace.
   * 确保一个渠道背书的房间存在（按确定性 id 幂等），并让列出的每个成员入座。入座按成员幂等；
   * `workspacePath` 把房间的智能体回合绑定到该工作区。
   */
  async ensureChannelRoom(input: {
    readonly roomId: string
    readonly title?: string
    readonly workspacePath?: string
    readonly memberIds: readonly string[]
  }): Promise<Room> {
    return this.options.store.onRoomChain(input.roomId, async () => {
      const existing = this.options.store.getRoom(input.roomId)
      if (existing === undefined) {
        const at = this.now()
        await this.options.store.putRoom({
          id: input.roomId,
          kind: 'direct',
          ...(input.title === undefined ? {} : { title: input.title }),
          ...(input.workspacePath === undefined ? {} : { workspace_path: input.workspacePath }),
          members: [],
          created_at: at,
          updated_at: at,
        })
      }
      await this.seatAll(input.roomId, input.memberIds)
      return roomOf(await this.refreshProjection(input.roomId))
    })
  }

  /**
   * Create one internal room; callers that need idempotent creation pass their
   * own `conv:` id, otherwise a fresh one is minted. An optional
   * `workspacePath` binds the room's agent turns at creation time; an existing
   * room keeps the binding it already has.
   * 创建一个内部房间；需要幂等创建的调用方自带 `conv:` id，否则铸造全新 id。可选的
   * `workspacePath` 在创建时绑定房间的智能体回合；既有房间保留它已有的绑定。
   */
  async createRoom(input: {
    readonly roomId?: string
    readonly kind: RoomKind
    readonly title?: string
    readonly workspacePath?: string
    readonly memberIds: readonly string[]
  }): Promise<Room> {
    const roomId = input.roomId ?? `conv-${randomUUID()}`
    return this.options.store.onRoomChain(roomId, async () => {
      if (this.options.store.getRoom(roomId) === undefined) {
        const at = this.now()
        await this.options.store.putRoom({
          id: roomId,
          kind: input.kind,
          ...(input.title === undefined ? {} : { title: input.title }),
          ...(input.workspacePath === undefined ? {} : { workspace_path: input.workspacePath }),
          members: [],
          created_at: at,
          updated_at: at,
        })
      }
      await this.seatAll(roomId, input.memberIds)
      return roomOf(await this.refreshProjection(roomId))
    })
  }

  /**
   * Seat more members in one group room. Membership rows stay the truth and a
   * repeat seat is a no-op; a direct room holds exactly its two seats, so it
   * refuses new ones.
   * 为一个群聊房间追加成员。成员关系行仍是真值，重复入座是无操作；私聊房间恰好只有两个
   * 座位，因此拒绝新增。
   */
  async addMembers(input: {
    readonly roomId: string
    readonly actorId: string
    readonly memberIds: readonly string[]
  }): Promise<Room> {
    this.requireMembership(input.roomId, input.actorId)
    if (input.memberIds.length === 0) throw new ImError('INVALID_ARGUMENT', 'no member to add')
    // 房间类型在写链内判定：与入座同一时刻看到的是同一个房间真相。
    // The room kind is judged inside the write chain, at the same instant the
    // seats are written, so both see one truth.
    return this.options.store.onRoomChain(input.roomId, async () => {
      const room = this.room(input.roomId)
      if (room === undefined) {
        throw new ImError('CONVERSATION_NOT_FOUND', 'the conversation does not exist')
      }
      if (room.kind !== 'group') {
        throw new ImError('STATE_CONFLICT', 'a direct conversation cannot take another member')
      }
      await this.seatAll(input.roomId, input.memberIds)
      return roomOf(await this.refreshProjection(input.roomId))
    })
  }

  /**
   * Remove one member from a group room. Membership rows stay the truth: the
   * removal deletes the row, clears the target's read cursor, and refreshes
   * the projection. Guards, inside the write chain:
   * - a direct room refuses — its two seats are the room;
   * - self-removal refuses (leaving a group is a separate ability);
   * - the last human member refuses — a group nobody human can read or wake
   *   is a dead room;
   * - a target that is not a member is an idempotent success (delete
   *   converges: the resulting state already is the goal state).
   * 从一个群聊移除一名成员。成员关系行仍是真值：移除删除该行、清掉目标的已读游标，并刷新
   * 投影。守卫都在写链内：
   * - 私聊拒绝——两个座位就是房间本身；
   * - 自我移除拒绝（退出群聊是另一个能力）；
   * - 最后一名人类拒绝——没人能读、没人能唤醒的群聊是死房间；
   * - 目标不是成员按幂等成功收敛（删除的收敛语义：结果状态已是目标状态）。
   */
  async removeMember(input: {
    readonly roomId: string
    readonly actorId: string
    readonly targetId: string
  }): Promise<Room> {
    this.requireMembership(input.roomId, input.actorId)
    if (input.actorId === input.targetId) {
      throw new ImError('STATE_CONFLICT', 'removing yourself is not removal; leaving a group is a separate ability')
    }
    return this.options.store.onRoomChain(input.roomId, async () => {
      const room = this.room(input.roomId)
      if (room === undefined) {
        throw new ImError('CONVERSATION_NOT_FOUND', 'the conversation does not exist')
      }
      if (room.kind !== 'group') {
        throw new ImError('STATE_CONFLICT', 'a direct conversation cannot lose a member')
      }
      const members = this.options.store.membersOf(input.roomId)
      const humans = members.filter(row => row.participant_id.startsWith('human:'))
      const target = members.find(row => row.participant_id === input.targetId)
      if (target !== undefined && humans.length <= 1 && target.participant_id.startsWith('human:')) {
        throw new ImError('LAST_HUMAN_MEMBER', 'the last human member cannot be removed')
      }
      await this.options.store.deleteMember(input.roomId, input.targetId)
      await this.options.store.deleteRead(input.roomId, input.targetId)
      return roomOf(await this.refreshProjection(input.roomId))
    })
  }

  /**
   * Point one group room at a DSH workspace, or clear the binding (omit
   * `workspacePath`) so its turns fall back to the deployment default. Only
   * group rooms may switch — a direct room's two seats are the room, so its
   * turns stay where they are. A same-value request is an idempotent no-op
   * that writes nothing and does not bump `updated_at`; a real switch
   * refreshes the projection and `updated_at`.
   * 把一个群聊房间指向一个 DSH 工作区，或清除绑定（省略 `workspacePath`）让其回合回落到
   * 部署默认。只有群聊能切换——私聊的两个座位就是房间，其回合留在原处。同值请求是幂等
   * 无操作，不写、不动 `updated_at`；真正的切换会刷新投影与 `updated_at`。
   */
  async setWorkspace(input: {
    readonly roomId: string
    readonly actorId: string
    readonly workspacePath?: string
  }): Promise<Room> {
    this.requireMembership(input.roomId, input.actorId)
    return this.options.store.onRoomChain(input.roomId, async () => {
      const room = this.room(input.roomId)
      if (room === undefined) {
        throw new ImError('CONVERSATION_NOT_FOUND', 'the conversation does not exist')
      }
      if (room.kind !== 'group') {
        throw new ImError('STATE_CONFLICT', 'a direct conversation cannot switch workspaces')
      }
      if (room.workspacePath === input.workspacePath) return room
      const fresh = await this.refreshProjection(input.roomId, row => withWorkspacePath(row, input.workspacePath))
      return roomOf(fresh)
    })
  }

  /** Read one room; a non-existent room stays a non-existent room. */
  /** 读取一个房间；不存在的房间就保持不存在。 */
  room(roomId: string): Room | undefined {
    const row = this.options.store.getRoom(roomId)
    return row === undefined ? undefined : roomOf(row)
  }

  /** Every room, projection included. */
  /** 全部房间，含投影。 */
  list(): Room[] {
    return this.options.store.rooms().map(roomOf)
  }

  /** One room's membership rows, in roster order. */
  /** 一个房间的成员关系行，按名册顺序。 */
  memberships(roomId: string): RoomMember[] {
    return this.options.store.membersOf(roomId).sort((a, b) => a.ordinal - b.ordinal).map(memberOf)
  }

  /** Whether one participant holds membership in one room. */
  /** 一个参与者是否是一个房间的成员。 */
  isMember(roomId: string, participantId: string): boolean {
    return this.options.store.getMember(roomId, participantId) !== undefined
  }

  /**
   * Guard that a room exists and a human/agent actor holds membership; any
   * other case reads as "not found" (design: 非成员一律视为不存在). System
   * writes skip the check — the server is always allowed to record facts.
   * 守卫：房间存在且人类/智能体行动者持有成员关系；其余一律按「不存在」理解（设计：非成员
   * 一律视为不存在）。系统写入跳过该检查——服务端永远可以记录事实。
   */
  requireMembership(roomId: string, actorId: string): void {
    if (actorId === SYSTEM_AUTHOR) return
    if (this.options.store.getRoom(roomId) === undefined
      || this.options.store.getMember(roomId, actorId) === undefined) {
      throw new ImError('CONVERSATION_NOT_FOUND', 'the conversation does not exist')
    }
  }

  /** Seat every listed member; repeats are no-ops. */
  /** 让列出的每个成员入座；重复入座是无操作。 */
  private async seatAll(roomId: string, memberIds: readonly string[]): Promise<void> {
    const existing = this.options.store.membersOf(roomId)
    let ordinal = existing.reduce((max, row) => Math.max(max, row.ordinal), 0) + 1
    for (const participantId of memberIds) {
      if (this.options.store.getMember(roomId, participantId) !== undefined) continue
      await this.options.store.putMember({
        room_id: roomId,
        participant_id: participantId,
        ordinal,
        joined_at: this.now(),
      })
      ordinal += 1
    }
  }

  /**
   * Rewrite one room's member projection and updated_at, applying an optional
   * row change in the same write; returns the fresh row.
   * 重写一个房间的成员投影与 updated_at，并在同一次写入里应用可选的行变更；返回新行。
   */
  private async refreshProjection(roomId: string, change: (row: RoomRow) => RoomRow = row => row): Promise<RoomRow> {
    const row = this.options.store.getRoom(roomId)
    if (row === undefined) throw new ImError('CONVERSATION_NOT_FOUND', 'the conversation does not exist')
    const members = this.options.store.membersOf(roomId)
      .sort((a, b) => a.ordinal - b.ordinal)
      .map(member => member.participant_id)
    const fresh: RoomRow = { ...change(row), members, updated_at: this.now() }
    await this.options.store.putRoom(fresh)
    return fresh
  }
}

/** Replace one room row's workspace binding; an absent path clears the column. */
/** 替换一行房间的工作区绑定；无路径即清除该列。 */
function withWorkspacePath(row: RoomRow, workspacePath: string | undefined): RoomRow {
  const next: RoomRow = { ...row }
  if (workspacePath === undefined) delete next.workspace_path
  else next.workspace_path = workspacePath
  return next
}

/** The fixed author of system rows (design: system rows are server-written). */
/** 系统行的固定作者（设计：system 行由服务端写入）。 */
export const SYSTEM_AUTHOR = 'system'

/** Project one room row into its public view. */
/** 把一行房间投影成公开视图。 */
export { roomOf } from './rows.ts'
