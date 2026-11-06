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

import { useEffect, useRef, useState } from 'react'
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

/**
 * The width below which the stylesheet stacks the workspace into one column and
 * hides the rail. Mirrors the `@media (max-width: 768px)` block in panel.css.
 * 样式表把工作区塌成一栏并隐藏信息栏时的宽度阈值。对应 panel.css 的
 * `@media (max-width: 768px)` 块。
 */
const STACK_BELOW = 768

/**
 * How far the fold button sits past its pane's own edge, so it clears the
 * divider's pointer target instead of sitting under it.
 * 折叠按钮越过所在窗格边缘的距离，让它避开分隔条的指针热区而不是被压在下面。
 */
const HANDLE_GAP = 28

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

/** The three-pane workspace: the room list, the chat area and the info rail. */
function RoomsWorkspace({ props }: { props: RoomsViewProps }): React.JSX.Element {
  const panes = usePanes()
  const stacked = useStacked(panes.boxRef)
  const room = props.state.rooms.find(candidate => candidate.id === props.state.openRoomId)
  const sideOpen = panes.collapsed !== 'side'
  const railOpen = room !== undefined && panes.collapsed !== 'rail' && !stacked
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
      <div className="im-chat-area">
        <RoomsMain
          state={props.state}
          t={props.t}
          people={props.people}
          participants={props.participants}
          activities={props.activities}
          onSend={props.onSend}
          onRefresh={props.onRefresh}
        />
        {railOpen && room !== undefined && (
          <RoomInfo
            room={room}
            t={props.t}
            people={props.people}
            participants={props.participants}
            onInvite={props.onInvite}
            onRemoveMember={props.onRemoveMember}
          />
        )}
      </div>
      {!stacked && (
        <WorkspaceEdges
          panes={panes}
          t={props.t}
          sideOpen={sideOpen}
          railOpen={railOpen}
          hasRoom={room !== undefined}
        />
      )}
    </div>
  )
}

/**
 * The two draggable edges and the fold buttons that ride on them. They are
 * absolutely positioned on the workspace's own edges, so folding a pane never
 * moves the handle that brings it back.
 * 两条可拖动边以及长在边上的折叠按钮。它们绝对定位在工作区自己的边上，所以收起一个窗格
 * 时，把它叫回来的把手不会跟着挪走。
 */
function WorkspaceEdges(props: {
  readonly panes: ReturnType<typeof usePanes>
  readonly t: (key: ImKey) => string
  readonly sideOpen: boolean
  readonly railOpen: boolean
  readonly hasRoom: boolean
}): React.JSX.Element {
  const { panes, t, sideOpen, railOpen, hasRoom } = props
  const side = panes.widths.side
  const rail = panes.widths.rail
  const railCollapsed = panes.collapsed === 'rail'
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
        placement={{ left: sideOpen ? `${side - HANDLE_GAP}px` : '4px' }}
        onClick={() => panes.toggle('side')}
      />
      {hasRoom && (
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
            label={railCollapsed ? t('expandRail') : t('collapseRail')}
            collapsed={railCollapsed}
            placement={{ right: railCollapsed ? '8px' : `${rail - HANDLE_GAP}px` }}
            onClick={() => panes.toggle('rail')}
          />
        </>
      )}
    </>
  )
}

/**
 * Whether the workspace is too narrow to hold its three columns. The stylesheet
 * stacks below the same threshold; this hook lets the markup stop rendering the
 * rail (and its handles) instead of leaving them behind a hidden column.
 * 工作区是否窄到放不下三列。样式表在同一阈值处塌成一栏；本钩子让结构层直接不渲染信息栏
 * （及其把手），而不是把它们留在被隐藏的列里。
 */
function useStacked(boxRef: React.RefObject<HTMLDivElement | null>): boolean {
  const [stacked, setStacked] = useState(false)
  useEffect(() => {
    const element = boxRef.current
    if (element === null) return
    const measure = (): void => {
      setStacked(element.clientWidth > 0 && element.clientWidth < STACK_BELOW)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => { observer.disconnect() }
  }, [boxRef])
  return stacked
}
