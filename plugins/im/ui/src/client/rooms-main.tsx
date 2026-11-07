/**
 * The conversations tab's right pane: the room header, the timeline, and the
 * composer.
 *
 * Presentation only. New messages follow the reader's position (stuck to the
 * bottom or offered as a "jump to latest" pill), and a failed load keeps the
 * pane with a retry action (design §27.4: failures keep context and offer retry).
 *
 * 会话页右栏：房间页头、时间线与输入区。
 *
 * 纯展示。新消息跟随读者的位置（贴底或给出「回到最新」胶囊），读取失败保留上下文并给重试
 * （设计 §27.4：失败保留上下文并给重试）。
 *
 * @module @veren/im-ui/client/rooms-main
 */

import { Composer } from './composer.tsx'
import { ActivityRow } from './activity-row.tsx'
import { visibleActivities } from './activity-filter.ts'
import { Avatar } from './avatar.tsx'
import type { ImKey } from './locales.ts'
import type { ImParticipant } from './remote.ts'
import { MessageRow } from './message-row.tsx'
import { participantLabel } from './participant-label.ts'
import type { ImPersonView, Room, RoomsSnapshot } from './remote.ts'
import { useStickToBottom } from './stick-to-bottom.ts'
import type { RoomActivity } from './turn-remote.ts'
import { WorkspaceChip } from './workspace-chip.tsx'

/** Props of {@link RoomsMain}. */
export interface RoomsMainProps {
  readonly state: RoomsSnapshot
  readonly t: (key: ImKey) => string
  readonly people: readonly ImPersonView[]
  readonly participants: readonly ImParticipant[]
  /** Live turns across every room; the open room's rows render as the working row. */
  /** 所有房间的实时回合；打开房间的那些渲染成工作行。 */
  readonly activities: readonly RoomActivity[]
  readonly onSend: (body: string) => Promise<boolean>
  readonly onRefresh: () => void
  /** Bind the open group room to a DSH workspace; direct rooms never offer it. */
  /** 把打开中的群聊绑定到某个 DSH 工作区；私聊不提供。 */
  readonly onSetRoomWorkspace: (roomId: string, workspacePath: string) => Promise<boolean>
}

/**
 * The open room: header, timeline, composer, all inside one reading column.
 * 打开的房间：页头、时间线与输入区，全部装在同一个阅读列里。
 */
export function RoomsMain(props: RoomsMainProps): React.JSX.Element {
  const { state, t } = props
  const open = state.rooms.find(room => room.id === state.openRoomId)
  if (open === undefined) {
    return <section className="im-rooms-main"><p className="im-muted">{t('roomsPick')}</p></section>
  }
  return (
    <section className="im-rooms-main">
      <div className="im-chat-column">
        <RoomHead room={open} props={props} />
        <Timeline {...props} />
        <Composer room={open} t={t} people={props.people} participants={props.participants} sending={state.sending} onSend={props.onSend} />
        {state.status === 'error' && (
          <div className="im-error-row">
            <p className="im-error">{t('errorPrefix')}：{state.error}</p>
            <button type="button" className="im-button" onClick={props.onRefresh}>{t('retry')}</button>
          </div>
        )}
      </div>
    </section>
  )
}

/**
 * The room header: title and avatar stack on the first line, the workspace
 * affordance and the member line on the second. The member line is a single
 * ellipsized line; its `title` keeps the full roster readable on hover.
 * 房间页头：第一行是标题与头像栈，第二行是工作区入口与成员行。成员行单行省略，`title` 保留
 * 完整名册供悬停查看。
 */
function RoomHead({ room, props }: { room: Room, props: RoomsMainProps }): React.JSX.Element {
  const { t, state } = props
  return (
    <header className="im-room-head">
      <div className="im-room-head-line">
        <h2 className="im-heading">{room.title ?? t('roomUntitled')}</h2>
        <MemberStack room={room} props={props} />
      </div>
      <div className="im-room-head-sub">
        <WorkspaceChip
          room={room}
          t={t}
          workspaces={state.workspaces}
          defaultWorkspacePath={state.defaultWorkspacePath}
          onPick={workspacePath => props.onSetRoomWorkspace(room.id, workspacePath)}
        />
        <MemberLine room={room} props={props} />
      </div>
    </header>
  )
}

/** The first four seats as a stacked avatar row. / 前四个座位组成的头像栈。 */
function MemberStack({ room, props }: { room: Room, props: RoomsMainProps }): React.JSX.Element {
  return (
    <span className="im-stack">
      {room.members.slice(0, 4).map(id => (
        <Avatar
          key={id}
          name={participantLabel(id, props.people, props.t, props.participants)}
          kind={id.startsWith('agent:') ? 'agent' : 'human'}
          size="sm"
        />
      ))}
    </span>
  )
}

/** The roster line: one ellipsized line whose title carries the full list. */
/** 名册行：单行省略，完整名单留在 title 里。 */
function MemberLine({ room, props }: { room: Room, props: RoomsMainProps }): React.JSX.Element {
  const { t } = props
  const labels = room.members.map(id => participantLabel(id, props.people, t, props.participants))
  return (
    <p className="im-room-members" title={`${t('membersLabel')}：${labels.join('、')}`}>
      {t('membersLabel')}：{labels.join('、')}
    </p>
  )
}

/** The message list with the pinning rule and the jump-to-latest affordance. */
function Timeline(props: RoomsMainProps): React.JSX.Element {
  const { state, t } = props
  // 工作行也算新内容：它出现时读者若贴底，应当跟着滚到底。用「消息数:工作行数」作签名，
  // 工作行被回复替换时签名仍会变化，回复因此一定会滚进视野。
  // A working row is new content too: a reader at the bottom follows it. The
  // signature carries both counts, so replacing the row with its reply still
  // changes it and the reply scrolls into view.
  const working = visibleActivities(props.activities, state.messages, state.openRoomId)
  const stick = useStickToBottom(`${state.messages.length}:${working.length}`)
  return (
    <>
      <div className="im-timeline-wrap">
        <MessageList props={props} working={working} listRef={stick.ref} />
      </div>
      {!stick.pinned && (
        <div className="im-jump-bar">
          <button type="button" className="im-jump" onClick={stick.jump}>
            <JumpIcon />
            {t('jumpLatest')}
          </button>
        </div>
      )}
    </>
  )
}

/** The scrolling list itself: messages, working rows, and the first-read skeleton. */
function MessageList(props: {
  readonly props: RoomsMainProps
  readonly working: readonly RoomActivity[]
  readonly listRef: React.RefObject<HTMLOListElement | null>
}): React.JSX.Element {
  const { state, t } = props.props
  return (
    <ol className="im-timeline" role="list" ref={props.listRef}>
      {state.messages.map((message, index) => (
        <MessageRow
          key={message.id}
          message={message}
          startOfDay={index === 0 || !sameDay(message.createdAt, state.messages[index - 1]!.createdAt)}
          t={t}
          people={props.props.people}
          participants={props.props.participants}
        />
      ))}
      <WorkingRows working={props.working} t={t} people={props.props.people} participants={props.props.participants} />
      {state.messages.length === 0 && state.status === 'loading' && <SkeletonLines />}
      {state.messages.length === 0 && state.status !== 'loading' && <p className="im-muted">{t('timelineEmpty')}</p>}
    </ol>
  )
}

/** The downward arrow on the jump-to-latest button. / 「回到最新」按钮上的向下箭头。 */
function JumpIcon(): React.JSX.Element {
  return (
    <svg className="im-jump-icon" viewBox="0 0 12 12" width="10" height="10" fill="none" aria-hidden="true">
      <path d="M6 2v8M2.5 7L6 10.5 9.5 7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** One working row per live turn in the open room. */
/** 打开房间里每个实时回合一条工作行。 */
function WorkingRows(props: {
  readonly working: readonly RoomActivity[]
  readonly t: (key: ImKey) => string
  readonly people: readonly ImPersonView[]
  readonly participants: readonly ImParticipant[]
}): React.JSX.Element {
  return (
    <>
      {props.working.map(activity => (
        <ActivityRow
          key={activity.runId}
          activity={activity}
          t={props.t}
          people={props.people}
          participants={props.participants}
        />
      ))}
    </>
  )
}

/** Three placeholder bubbles while the first read is in flight. */
function SkeletonLines(): React.JSX.Element {
  return (
    <>
      <li className="im-skeleton im-skeleton-wide" aria-hidden="true" />
      <li className="im-skeleton im-skeleton-short" aria-hidden="true" />
      <li className="im-skeleton im-skeleton-mid" aria-hidden="true" />
    </>
  )
}

/** Whether two timestamps fall on the same local day. */
function sameDay(left: number, right: number): boolean {
  return new Date(left).toDateString() === new Date(right).toDateString()
}
