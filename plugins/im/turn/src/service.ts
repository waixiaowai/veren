/**
 * The turn service: the read face over run records for observability and the
 * panel. Runs are written only by the runner; this face never mutates.
 *
 * 回合服务：运行记录之上的只读面，供观测面与面板使用。运行只由执行器写入；这一面绝不
 * 变更。
 *
 * @module @veren/im-turn/service
 */

import { defineToken } from '@veren/core'
import type { RunEventView, RunView } from './types.ts'
import type { RunStore, AgentSessionRow } from './runs.ts'
import type { ActivityBoard, ActivityView } from './activity.ts'
import { placeOfKey } from './session-workspace.ts'

/** Where one session lives: the agent participant and the room. */
/** 一个会话的位置：智能体参与者与房间。 */
export interface SessionPlace {
  readonly agentParticipantId: string
  readonly roomId: string
}

/** The concrete read face over the run store and the session map. */
/** 运行存储与会话映射之上的具体只读面。 */
export class TurnService {
  private readonly store: RunStore
  private readonly sessionRows: () => AgentSessionRow[]
  private readonly board: ActivityBoard

  /**
   * @param store - the run store.
   * @param sessionRows - the agent-session map rows (reverse lookups only).
   * @param board - the live-activity board the panel polls.
   */
  constructor(store: RunStore, sessionRows: () => AgentSessionRow[], board: ActivityBoard) {
    this.store = store
    this.sessionRows = sessionRows
    this.board = board
  }

  /** Every run, newest first. */
  /** 全部运行，从新到旧。 */
  runs(): RunView[] {
    return this.store.list()
  }

  /** Every event of one run, oldest first. */
  /** 一次运行的全部事件，从旧到新。 */
  eventsOf(runId: string): RunEventView[] {
    return this.store.eventsOf(runId)
  }

  /**
   * The live activity of running turns, optionally narrowed to one room. The
   * panel polls this while the agent works; a settled run is absent.
   * 运行中回合的实时活动，可收窄到一个房间。智能体工作期间面板轮询它；已落定的运行不在其中。
   * @param roomId - when given, only that room's live turns.
   * @returns live turns, oldest first.
   */
  activity(roomId?: string): ActivityView[] {
    return roomId === undefined ? this.board.all() : this.board.ofRoom(roomId)
  }

  /**
   * Reverse-lookup one session: which agent participant runs it, in which
   * room. This is how model tools attribute themselves (the calling agent's
   * session resolves to its participant and room). A workspace-scoped key's
   * third segment is the directory the turn ran in, not part of the room id.
   * 反查一个会话：哪个智能体参与者在哪个房间里运行它。模型工具就是这样归属自己的
   * （调用方的会话解析出其参与者与房间）。工作区范围键的第三段是回合运行的目录，不是房间 id
   * 的一部分。
   */
  sessionPlaceOf(sessionId: string): SessionPlace | undefined {
    const row = this.sessionRows().find(candidate => candidate.session_id === sessionId)
    return row === undefined ? undefined : placeOfKey(row.key)
  }
}

/** The turn service token. */
/** 回合服务令牌。 */
export const TurnToken = defineToken<TurnService>('imTurn')
declare module '@deepseek-ai/cordis' {
  interface Context {
    /** The turn service provided by @veren/im-turn. */
    /** 由 @veren/im-turn 提供的回合服务。 */
    imTurn: TurnService
  }
}
