/**
 * One inbox message row: its headline, its meta line and the actions that ride there.
 *
 * Split from `inbox.tsx` because a row's layout and the inbox's list chrome are
 * separate jobs: the inbox decides which rows exist, the row decides how one
 * reads. The actions live in the meta line's reserved right slot, so they can
 * never cover anything.
 *
 * 一条收件箱消息行：标题区、meta 行，以及长在那里的操作。
 *
 * 从 `inbox.tsx` 拆出，因为一行的布局与收件箱的列表外壳是两件事：收件箱决定有哪些行，行决定一行怎么读。
 * 操作住在 meta 行右侧的保留槽位里，物理上不可能遮挡任何内容。
 *
 * @module @veren/mail-ui/client/message-row
 */

import type { MailKey } from './locales.ts'
import { channelKeyOf, deliveryBadgeOf, fillCount, relativeTimeLabel } from './format.ts'
import type { MailPanelInjected, MessageView } from './remote.ts'

/** The row's headline: the unread dot, the subject line and the quiet badges. 行的标题区：未读圆点、标题与安静徽标。 */
function MessageRowTop(props: {
  readonly message: MessageView
  readonly t: (key: MailKey) => string
  readonly unread: boolean
  readonly delivery: ReturnType<typeof deliveryBadgeOf>
}): React.JSX.Element {
  const { message, t, unread, delivery } = props
  return (
    <div className="mail-item-top">
      {unread && <span className="mail-unread-dot" aria-hidden="true" />}
      <p className="mail-item-subject">{message.subject ?? message.content}</p>
      {unread && <span className="mail-badge mail-badge-quiet">{t('unread')}</span>}
      {message.archived && <span className="mail-badge mail-badge-quiet">{t('archived')}</span>}
      {delivery !== undefined && <span className={`mail-badge mail-badge-${delivery.tone}`}>{t(delivery.key)}</span>}
    </div>
  )
}

/**
 * The visible-state actions, living in the meta line's reserved right slot.
 *
 * They occupy layout space, so nothing is ever covered. A message that names its
 * source session earns the "open session" jump ahead of the rest.
 * 可见状态操作，住在 meta 行右侧的保留槽位：它们占据布局空间，因此永远不会遮住任何内容。指明来源会话的消息，
 * 把「打开会话」跳转排在其余操作之前。
 */
function RowActions(props: {
  readonly message: MessageView
  readonly t: (key: MailKey) => string
  readonly onMark: MailPanelInjected['onMark']
  readonly onOpenSession: MailPanelInjected['onOpenSession']
}): React.JSX.Element {
  const { message, t, onMark, onOpenSession } = props
  return (
    <span className="mail-item-actions">
      {message.sourceSessionId !== undefined && (
        <button
          type="button"
          className="mail-action"
          onClick={() => onOpenSession(message.sourceSessionId as string)}
        >
          {t('openSession')}
        </button>
      )}
      <button
        type="button"
        className="mail-action"
        onClick={() => onMark(message.messageId, message.read ? 'unread' : 'read')}
      >
        {message.read ? t('markUnread') : t('markRead')}
      </button>
      <button
        type="button"
        className="mail-action"
        onClick={() => onMark(message.messageId, message.archived ? 'unarchive' : 'archive')}
      >
        {message.archived ? t('unarchive') : t('archive')}
      </button>
    </span>
  )
}

/**
 * One inbox message.
 *
 * An unread row shows the dot, the heavier subject, and the quiet badge;
 * everything else stays silent.
 * 一条收件箱消息。未读行显示圆点、更重的标题与一枚安静徽标；其余一切保持沉默。
 * @param props - the row's props / 行属性
 * @returns the row / 行
 */
export function MessageRow(props: {
  readonly message: MessageView
  readonly t: (key: MailKey) => string
  readonly onMark: MailPanelInjected['onMark']
  readonly onOpenSession: MailPanelInjected['onOpenSession']
  /** Whether the reader has picked this row. / 读者是否选中了这一行。 */
  readonly chosen: boolean
  /** Flip this row's selection. / 翻转这一行的选中状态。 */
  readonly onToggle: () => void
  /** Rendering time, injected so the relative label stays pure. / 渲染时刻，注入以保持相对时间标签纯净。 */
  readonly now: number
}): React.JSX.Element {
  const { message, t, onMark, onOpenSession, chosen, onToggle, now } = props
  const time = relativeTimeLabel(message.createdAt, now)
  const unread = !message.read && !message.archived
  const delivery = deliveryBadgeOf(message)
  return (
    <li className={unread ? 'mail-item mail-item-unread' : 'mail-item'}>
      <input
        type="checkbox"
        className="mail-item-check"
        checked={chosen}
        onChange={onToggle}
        aria-label={t('selectRow')}
      />
      <div className="mail-item-body">
        <MessageRowTop message={message} t={t} unread={unread} delivery={delivery} />
        {message.subject !== undefined && <p className="mail-item-content">{message.content}</p>}
        <div className="mail-item-meta">
          <span className="mail-item-channel">{t(channelKeyOf(message.channel))}</span>
          <span className="mail-item-time">{fillCount(t(time.key), time.n)}</span>
          <span className="mail-item-spacer" />
          <RowActions message={message} t={t} onMark={onMark} onOpenSession={onOpenSession} />
        </div>
      </div>
    </li>
  )
}
