/**
 * The conversations tab: the three-pane workspace (room list, chat, info rail)
 * or the empty state before the first room exists.
 *
 * Both side panes resize by dragging their inner edge, and either can be folded
 * away; the rail also folds itself when the window gets too narrow to hold it.
 * The widths live in `use-pane-state.ts`, the arithmetic in `pane-layout.ts` —
 * this file is the arrangement only.
 *
 * 会话页：三栏工作区（房间列表、聊天、会话信息栏），或还没有任何房间时的空态。
 *
 * 两个侧栏都可拖动内侧边调宽，也都可以收起；窗口窄到装不下时信息栏还会自己收起来。宽度
 * 状态在 `use-pane-state.ts`，算术在 `pane-layout.ts`——本文件只负责摆位。
 *
 * @module @veren/im-ui/client/views-rooms
 */

import { EmptyState } from './empty-state.tsx'
import type { ImKey } from './locales.ts'
import { PaneCollapseButton, PaneDivider } from './pane-controls.tsx'
import { RAIL_MAX, RAIL_MIN, SIDE_MAX, SIDE_MIN } from './pane-layout.ts'
import type { ImParticipant, ImPersonView, RoomsSnapshot } from './remote.ts'
import { RoomInfo } from './room-info.tsx'
import { RoomsMain } from './rooms-main.tsx'
import { RoomsSide } from './rooms-side.tsx'
import type { RoomActivity } from './turn-remote.ts'
import { usePanes } from './use-pane-state.ts'
import { roomWorkspaceOf } from './workspace-label.ts'

/** Props of {@link RoomsView}: the rooms snapshot plus the locale seat. */
export interface RoomsViewProps {
  readonly state: RoomsSnapshot
  readonly t: (key: ImKey) => string
  readonly people: readonly ImPersonView[]
  readonly participants: readonly ImParticipant[]
  /** Live turns, so the open room can show its working row. */
  /** 实时回合，打开的房间据此显示工作行。 */
  readonly activities: readonly RoomActivity[]
  readonly onOpenRoom: (roomId: string | undefined) => void
  readonly onRefresh: () => void
  readonly onSend: (body: string) => Promise<boolean>
  readonly onCreateRoom: (input: {
    readonly title?: string
    readonly kind?: 'direct' | 'group'
    readonly memberIds?: readonly string[]
  }) => void
  /** Seat more members in the open group room. */
  /** 往打开中的群聊里追加成员。 */
  readonly onInvite: (roomId: string, memberIds: readonly string[]) => Promise<boolean>
  /** Unseat one member from the open group room. */
  /** 把一名成员移出打开中的群聊。 */
  readonly onRemoveMember: (roomId: string, memberId: string) => Promise<boolean>
  /** Bind the open group room to a DSH workspace. */
  /** 把打开中的群聊绑定到某个 DSH 工作区。 */
  readonly onSetRoomWorkspace: (roomId: string, workspacePath: string) => Promise<boolean>
}

/** Render the workspace, or the empty state before the first room exists. */
export function RoomsView(props: RoomsViewProps) {
  if (props.state.status === 'ready' && props.state.rooms.length === 0) {
    return <RoomsEmpty props={props} />
  }
  return <RoomsWorkspace props={props} />
}

/** The empty state: no room exists yet, so offer to create the first one. */
function RoomsEmpty({ props }: { props: RoomsViewProps }): React.JSX.Element {
  return (
    <EmptyState
      title={props.t('emptyTitle')}
      hint={props.t('emptyHint')}
      actionLabel={props.t('newRoom')}
      onAction={() => props.onCreateRoom({})}
    />
  )
}

/**
 * The three-pane workspace: the room list, the chat area and the info rail.
 * 三栏工作区：房间列表、聊天区与会话信息栏。
 */
/**
 * The chat column: the conversation, plus the info rail when it is open.
 * 聊天列：对话本身，以及打开时的会话信息栏。
 */
function RoomsChatArea(props: {
  readonly props: RoomsViewProps
  readonly room: Room | undefined
  readonly railOpen: boolean
}): React.JSX.Element {
  const { props, room, railOpen } = props
  return (
    <div className="im-chat-area">
      <RoomsMain
        state={props.state}
        t={props.t}
        people={props.people}
        participants={props.participants}
        activities={props.activities}
        onSend={props.onSend}
        onRefresh={props.onRefresh}
        onSetRoomWorkspace={props.onSetRoomWorkspace}
      />
      {railOpen && room !== undefined && (
        <RoomInfo
          room={room}
          t={props.t}
          people={props.people}
          participants={props.participants}
          workspace={roomWorkspaceOf(room, props.state.workspaces, props.state.defaultWorkspacePath, props.t('workspaceDefault'))}
          onInvite={props.onInvite}
          onRemoveMember={props.onRemoveMember}
        />
      )}
    </div>
  )
}

function RoomsWorkspace({ props }: { props: RoomsViewProps }): React.JSX.Element {
  const panes = usePanes()
  const room = props.state.rooms.find(candidate => candidate.id === props.state.openRoomId)
  const sideOpen = !panes.sideFolded
  const railOpen = room !== undefined && panes.railOpen
  return (
    <div
      ref={panes.boxRef}
      className="im-rooms"
      style={panes.cssVars}
      data-side={sideOpen ? 'open' : 'closed'}
      data-rail={railOpen ? 'open' : 'closed'}
    >
      {sideOpen && (
        <RoomsSide
          state={props.state}
          t={props.t}
          people={props.people}
          participants={props.participants}
          onOpenRoom={props.onOpenRoom}
          onCreateRoom={props.onCreateRoom}
        />
      )}
      <RoomsChatArea props={props} room={room} railOpen={railOpen} />
      {!panes.stacked && (
        <WorkspaceEdges panes={panes} t={props.t} sideOpen={sideOpen} railOpen={railOpen} hasRoom={room !== undefined} />
      )}
    </div>
  )
}

/**
 * The two draggable edges and the fold buttons that ride on them. The buttons
 * sit centred on the pane seams, on top of the same seam the divider draws, so a
 * handle never covers a title, a heading, or a message column.
 * 两条可拖动边以及长在边上的折叠按钮。按钮居中压在窗格接缝上，与分隔条画的是同一条缝，因此
 * 把手永远不会盖住标题、小标题或消息列。
 */
/** The left seam: its divider (while open) and the fold button that always rides there. 左接缝：打开时的分隔条，以及常驻的折叠按钮。 */
function SideEdge(props: {
  readonly panes: ReturnType<typeof usePanes>
  readonly t: (key: ImKey) => string
  readonly sideOpen: boolean
}): React.JSX.Element {
  const { panes, t, sideOpen } = props
  const side = panes.widths.side
  return (
    <>
      {sideOpen && (
        <PaneDivider
          label={t('resizeSide')}
          width={side}
          min={SIDE_MIN}
          max={SIDE_MAX}
          placement={{ left: `${side}px` }}
          onWidth={clientX => panes.setWidth('side', clientX)}
          onDone={clientX => panes.setWidth('side', clientX)}
        />
      )}
      <PaneCollapseButton
        label={sideOpen ? t('collapseSide') : t('expandSide')}
        collapsed={!sideOpen}
        fold="left"
        placement={{ left: sideOpen ? `${side}px` : '0' }}
        onClick={panes.toggleSide}
      />
    </>
  )
}

/** The right seam, drawn only while a room is open. 仅在打开房间时绘制的右接缝。 */
function RailEdge(props: {
  readonly panes: ReturnType<typeof usePanes>
  readonly t: (key: ImKey) => string
  readonly railOpen: boolean
}): React.JSX.Element {
  const { panes, t, railOpen } = props
  const rail = panes.widths.rail
  return (
    <>
      {railOpen && (
        <PaneDivider
          label={t('resizeRail')}
          width={rail}
          min={RAIL_MIN}
          max={RAIL_MAX}
          placement={{ left: `calc(100% - ${rail}px)` }}
          onWidth={clientX => panes.setWidth('rail', clientX)}
          onDone={clientX => panes.setWidth('rail', clientX)}
        />
      )}
      <PaneCollapseButton
        label={railOpen ? t('collapseRail') : t('expandRail')}
        collapsed={!railOpen}
        fold="right"
        placement={{ left: railOpen ? `calc(100% - ${rail}px)` : '100%' }}
        onClick={panes.toggleRail}
      />
    </>
  )
}

function WorkspaceEdges(props: {
  readonly panes: ReturnType<typeof usePanes>
  readonly t: (key: ImKey) => string
  readonly sideOpen: boolean
  readonly railOpen: boolean
  readonly hasRoom: boolean
}): React.JSX.Element {
  const { panes, t, sideOpen, railOpen, hasRoom } = props
  return (
    <>
      <SideEdge panes={panes} t={t} sideOpen={sideOpen} />
      {hasRoom && <RailEdge panes={panes} t={t} railOpen={railOpen} />}
    </>
  )
}
