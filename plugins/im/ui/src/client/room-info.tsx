/**
 * The conversation info rail: kind, creation time, the seated members, and the
 * invite control every group room carries.
 *
 * Mirrors the design's right slot (a single panel at a time); v1 shows the room
 * facts the host already exposes — nothing inferred, no presence state.
 *
 * 会话信息侧栏：类型、创建时间、已入座成员，以及每个群聊都带的邀请控件。
 *
 * 对应设计里的右槽（同一时刻只一个面板）；v1 只显示宿主已经暴露的房间事实——不推断、
 * 不虚构在线状态。
 *
 * @module @veren/im-ui/client/room-info
 */

import { useState } from 'react'
import { Avatar } from './avatar.tsx'
import { roomStampOf } from './format.ts'
import { InviteMembers } from './invite-members.tsx'
import type { ImKey } from './locales.ts'
import type { ImParticipant, ImPersonView, Room } from './remote.ts'
import { participantLabel } from './participant-label.ts'
import type { RoomWorkspaceView } from './workspace-label.ts'

/** Props of {@link RoomInfo}. */
export interface RoomInfoProps {
  readonly room: Room
  readonly t: (key: ImKey) => string
  readonly people: readonly ImPersonView[]
  readonly participants: readonly ImParticipant[]
  /** The room's workspace binding as the panel reads it; absent when unknown. */
  /** 面板读出的房间工作区绑定；未知时缺省。 */
  readonly workspace: RoomWorkspaceView | undefined
  /** Seat picked ids into this room; the rail only offers it for a group. */
  /** 让选中的 id 进入这个房间；侧栏只对群聊提供。 */
  readonly onInvite: (roomId: string, memberIds: readonly string[]) => Promise<boolean>
  /** Unseat one member from this room; the rail only offers it for a group. */
  /** 把一名成员移出这个房间；侧栏只对群聊提供。 */
  readonly onRemoveMember: (roomId: string, memberId: string) => Promise<boolean>
}

/** One room's information panel. */
export function RoomInfo(props: RoomInfoProps): React.JSX.Element {
  const { room, t, people, participants } = props
  return (
    <aside className="im-room-rail">
      <h3 className="im-heading">{t('roomInfo')}</h3>
      <RoomFacts room={room} workspace={props.workspace} t={t} />
      <h4 className="im-info-sub">{t('membersLabel')}</h4>
      <SeatedMembers room={room} t={t} people={people} participants={participants} onRemoveMember={props.onRemoveMember} />
      <InviteMembers
        room={room}
        t={t}
        people={people}
        participants={participants}
        onInvite={props.onInvite}
      />
    </aside>
  )
}

/**
 * The fact rows: the room kind, its creation stamp, and the workspace its agent
 * turns run in. The workspace row is read-only here — the switcher lives in the
 * header, so the rail never duplicates the write.
 * 事实行：房间类型、创建时间，以及智能体回合运行的工作区。工作区这一行在侧栏只读——切换器
 * 在页头，侧栏因此不重复提供写入。
 */
function RoomFacts(props: {
  readonly room: Room
  readonly workspace: RoomWorkspaceView | undefined
  readonly t: (key: ImKey) => string
}): React.JSX.Element {
  const { room, workspace, t } = props
  return (
    <dl className="im-info">
      <div className="im-info-row">
        <dt>{t('roomKindLabel')}</dt>
        <dd>{room.kind === 'direct' ? t('roomDirect') : t('roomGroup')}</dd>
      </div>
      <div className="im-info-row">
        <dt>{t('roomCreatedLabel')}</dt>
        <dd>{roomStampOf(room.createdAt)}</dd>
      </div>
      {workspace !== undefined && (
        <>
          <div className="im-info-row">
            <dt>{t('workspaceLabel')}</dt>
            <dd className="im-info-workspace" title={workspace.title}>{workspace.title}</dd>
          </div>
          {workspace.path !== undefined && (
            <div className="im-info-row">
              <dt>{t('workspacePathLabel')}</dt>
              <dd className="im-info-path" title={workspace.path}>{workspace.path}</dd>
            </div>
          )}
        </>
      )}
    </dl>
  )
}

/**
 * The seated member list, one row per participant. A group room offers a
 * remove action on every row except the viewer's own seat — the direct
 * conversation offers none, because its two seats are the room.
 * 已入座成员列表，一名参与者一行。群聊的每一行（除查看者自己的座位）都有移除动作；私聊
 * 没有任何移除入口，因为它的两个座位就是房间本身。
 */
/** One seat: avatar, label, and the remove action when the viewer may take it. 一个座位：头像、标签，以及查看者可执行时的移除动作。 */
function SeatedMemberRow(props: {
  readonly id: string
  readonly label: string
  readonly removable: boolean
  readonly removeLabel: string
  readonly onRemove: () => void
}): React.JSX.Element {
  return (
    <li className="im-member">
      <Avatar name={props.label} kind={props.id.startsWith('agent:') ? 'agent' : 'human'} size="sm" glyph />
      <span>{props.label}</span>
      {props.removable && (
        <button
          type="button"
          className="im-member-remove"
          title={props.removeLabel}
          aria-label={props.removeLabel}
          onClick={props.onRemove}
        >
          ×
        </button>
      )}
    </li>
  )
}

function SeatedMembers(props: {
  readonly room: Room
  readonly t: (key: ImKey) => string
  readonly people: readonly ImPersonView[]
  readonly participants: readonly ImParticipant[]
  readonly onRemoveMember: (roomId: string, memberId: string) => Promise<boolean>
}): React.JSX.Element {
  const { room, t, people, participants } = props
  const [removing, setRemoving] = useState<string | undefined>(undefined)
  const viewerId = 'human:owner'
  return (
    <div className="im-member-block">
      <ul className="im-member-list" role="list">
        {room.members.map(id => (
          <SeatedMemberRow
            key={id}
            id={id}
            label={participantLabel(id, people, t, participants)}
            removable={room.kind === 'group' && id !== viewerId}
            removeLabel={t('removeMember')}
            onRemove={() => { setRemoving(id) }}
          />
        ))}
      </ul>
      {removing !== undefined && (
        <RemoveConfirm
          roomId={room.id}
          memberId={removing}
          label={participantLabel(removing, people, t, participants)}
          t={t}
          onCancel={() => { setRemoving(undefined) }}
          onRemoveMember={props.onRemoveMember}
        />
      )}
    </div>
  )
}

/**
 * The removal confirmation: a low-frequency, high-impact write deserves a
 * conscious click, unlike the low-impact invite.
 * 移除确认：与低影响的邀请不同，低频高影响的写入值得一次有意识的点击。
 */
function RemoveConfirm(props: {
  readonly roomId: string
  readonly memberId: string
  readonly label: string
  readonly t: (key: ImKey) => string
  readonly onCancel: () => void
  readonly onRemoveMember: (roomId: string, memberId: string) => Promise<boolean>
}): React.JSX.Element {
  const [sending, setSending] = useState(false)
  const confirm = async (): Promise<void> => {
    setSending(true)
    await props.onRemoveMember(props.roomId, props.memberId)
    setSending(false)
    props.onCancel()
  }
  return (
    <div className="im-remove-confirm" role="alertdialog" aria-label={props.t('removeMember')}>
      <p>{props.t('removeConfirmText').replace('{name}', props.label)}</p>
      <div className="im-remove-actions">
        <button type="button" onClick={props.onCancel}>{props.t('removeCancel')}</button>
        <button type="button" className="im-remove-danger" disabled={sending} onClick={() => { void confirm() }}>
          {props.t('removeConfirm')}
        </button>
      </div>
    </div>
  )
}
