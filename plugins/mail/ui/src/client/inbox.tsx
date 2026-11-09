/**
 * The inbox view: one filterable list of what reached the station.
 *
 * The list is flat — hairline dividers between rows, no per-row cards — and
 * an unread row is expressed by the dot, the weight, and one quiet badge,
 * never by a tinted background. The row actions live in the meta line's
 * reserved right slot, so they can never cover anything.
 *
 * 收件箱视图：抵达站内的内容的可筛选列表。
 *
 * 列表是扁平的——行间只有发丝分隔线，没有逐行卡片；未读用「圆点 + 字重 + 一枚安静徽标」
 * 表达，绝不用整行底色。行操作住在 meta 行右侧的保留槽位里，物理上不可能遮挡任何内容。
 *
 * @module @veren/mail-ui/client/inbox
 */

import { useState } from 'react'
import type { MailKey } from './locales.ts'
import {
  channelKeyOf,
  deliveryBadgeOf,
  fillCount,
  inboxCounts,
  matchesFilter,
  relativeTimeLabel,
  type InboxFilter,
} from './format.ts'
import type { MailPanelInjected, MailSnapshot, MessageView } from './remote.ts'
import { MessageRow } from './message-row.tsx'

/** Everything the inbox needs: the data, the copy, and the actions. / 收件箱所需：数据、文案与动作。 */
export interface InboxViewProps {
  /** The snapshot's messages, newest first. / 快照里的消息，最新在前。 */
  readonly messages: MailSnapshot['messages']
  /** The localized copy. / 本地化文案。 */
  readonly t: (key: MailKey) => string
  /** The panel's callbacks. / 面板回调。 */
  readonly actions: Omit<MailPanelInjected, 'hooks'>
}

/** The three slices the filter tabs offer, in display order. / 筛选页签提供的三个切片，按展示顺序。 */
const FILTERS: readonly InboxFilter[] = ['all', 'unread', 'archived']

/** The dictionary key each slice's tab shows. / 每个切片页签展示的词典键。 */
const FILTER_LABELS: Record<InboxFilter, MailKey> = {
  all: 'filterAll',
  unread: 'filterUnread',
  archived: 'filterArchived',
}

/**
 * The inbox: filter chips and bulk actions, then the matching rows, then the
 * right empty state.
 *
 * Selection is view state and lives here, keyed by message id so it survives a
 * poll that repaints the list. It is pruned against the current filter: a row
 * the filter hides is not really "selected" from the reader's point of view,
 * and acting on an invisible selection is a surprise.
 *
 * 收件箱：筛选芯片与批量操作、匹配的行、以及正确的空态。
 *
 * 选择是视图状态，住在这一层，按消息 id 记，因此轮询重绘后仍在。它会按当前筛选收窄：
 * 被筛选藏起来的行在读者眼里并不算"选中"，对看不见的选择动手是个惊吓。
 *
 * @param props - the view's props / 视图属性
 * @returns the view / 视图
 */
export function InboxView(props: InboxViewProps): React.JSX.Element {
  const { messages, t, actions } = props
  const [filter, setFilter] = useState<InboxFilter>('all')
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set())
  const counts = inboxCounts(messages)
  const shown = messages.filter((message) => matchesFilter(message, filter))
  if (messages.length === 0) {
    return <EmptyState title={t('inboxEmpty')} sub={t('inboxEmptySub')} />
  }
  const selected = shown.filter((message) => chosen.has(message.messageId))
  const unread = messages.filter((message) => !message.read)
  return (
    <div className="mail-inbox">
      <FilterTabs counts={counts} filter={filter} t={t} onPick={setFilter} />
      <BulkBar
        t={t}
        shownCount={shown.length}
        selectedCount={selected.length}
        unreadCount={unread.length}
        allShownChosen={shown.length > 0 && selected.length === shown.length}
        {...bulkHandlersOf(shown, chosen, setChosen, selected, actions)}
      />
      <InboxList
        shown={shown}
        t={t}
        chosen={chosen}
        actions={actions}
        onToggle={id => { setChosen((current) => toggleIn(current, id)) }}
      />
    </div>
  )
}

/** The three bulk callbacks, kept out of the view so its JSX stays a layout. 三个批量回调，移出视图使它的 JSX 保持为布局。 */
function bulkHandlersOf(
  shown: readonly MessageView[],
  chosen: ReadonlySet<string>,
  setChosen: (next: ReadonlySet<string>) => void,
  selected: readonly MessageView[],
  actions: InboxViewProps['actions'],
): Pick<BulkBarProps, 'onToggleAll' | 'onMarkSelected' | 'onMarkAll'> {
  return {
    onToggleAll: () => {
      setChosen(shown.every((message) => chosen.has(message.messageId))
        ? new Set()
        : new Set(shown.map((message) => message.messageId)))
    },
    onMarkSelected: () => {
      actions.onMarkRead(selected.map((message) => message.messageId))
      setChosen(new Set())
    },
    onMarkAll: () => {
      actions.onMarkRead()
      setChosen(new Set())
    },
  }
}

/** The filtered rows, or the filtered-empty state when nothing survives the chips. 筛选后的行；无一行通过时给出筛选空态。 */
function InboxList(props: {
  readonly shown: readonly MessageView[]
  readonly t: (key: MailKey) => string
  readonly chosen: ReadonlySet<string>
  readonly actions: InboxViewProps['actions']
  readonly onToggle: (id: string) => void
}): React.JSX.Element {
  if (props.shown.length === 0) {
    return <EmptyState title={props.t('filterEmpty')} sub={props.t('filterEmptySub')} />
  }
  return (
    <ul className="mail-list">
      {props.shown.map((message) => (
        <MessageRow
          key={message.messageId}
          message={message}
          t={props.t}
          onMark={props.actions.onMark}
          onOpenSession={props.actions.onOpenSession}
          chosen={props.chosen.has(message.messageId)}
          onToggle={() => { props.onToggle(message.messageId) }}
          now={Date.now()}
        />
      ))}
    </ul>
  )
}

/**
 * Add or remove one id, returning a new set so React sees the change.
 *
 * 加入或移除一个 id，返回新集合，好让 React 看到变化。
 *
 * @param current - the current selection / 当前选择
 * @param id - the id to flip / 要翻转的 id
 * @returns the next selection / 下一个选择
 */
function toggleIn(current: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(current)
  if (!next.delete(id)) next.add(id)
  return next
}

/**
 * The bulk action bar: select-everything-visible on the left, the two bulk
 * reads on the right. A bulk action that would touch nothing is disabled
 * rather than hidden — a control that vanishes teaches nobody where it went.
 *
 * 批量操作栏：左边全选可见项，右边两个批量已读。什么都动不了的操作置灰而不是消失——
 * 会凭空消失的控件教不会人它去哪了。
 *
 * @param props - the bar's props / 栏属性
 * @returns the bar / 栏
 */
export interface BulkBarProps {
  readonly t: (key: MailKey) => string
  readonly shownCount: number
  readonly selectedCount: number
  readonly unreadCount: number
  readonly allShownChosen: boolean
  readonly onToggleAll: () => void
  readonly onMarkSelected: () => void
  readonly onMarkAll: () => void
}

/** The two bulk reads: mark the picked rows, or mark everything unread. 两个批量已读：标记选中的行，或标记全部未读。 */
function BulkActions(props: BulkBarProps): React.JSX.Element {
  const { t, selectedCount, unreadCount, onMarkSelected, onMarkAll } = props
  return (
    <>
      <button
        type="button"
        className="mail-action"
        disabled={selectedCount === 0}
        onClick={onMarkSelected}
      >
        {selectedCount === 0 ? t('bulkMarkRead') : fillCount(t('bulkMarkReadCount'), selectedCount)}
      </button>
      <button
        type="button"
        className="mail-action"
        disabled={unreadCount === 0}
        onClick={onMarkAll}
      >
        {t('markAllRead')}
      </button>
    </>
  )
}

function BulkBar(props: BulkBarProps): React.JSX.Element {
  const { t, shownCount, allShownChosen, onToggleAll } = props
  return (
    <div className="mail-bulk">
      <label className="mail-bulk-select">
        <input
          type="checkbox"
          checked={allShownChosen}
          disabled={shownCount === 0}
          onChange={onToggleAll}
          aria-label={t('selectAll')}
        />
        <span>{t('selectAll')}</span>
      </label>
      <span className="mail-bulk-spacer" />
      <BulkActions {...props} />
    </div>
  )
}

/**
 * The filter chip row: the three slices, each with its live count.
 *
 * 筛选芯片行：三个切片，各带实时计数。
 *
 * @param props - the row's props / 行属性
 * @returns the row / 行
 */
function FilterTabs(props: {
  readonly counts: ReturnType<typeof inboxCounts>
  readonly filter: InboxFilter
  readonly t: (key: MailKey) => string
  readonly onPick: (filter: InboxFilter) => void
}): React.JSX.Element {
  const { counts, filter, t, onPick } = props
  return (
    <div className="mail-filter" role="group" aria-label={t('filterAll')}>
      {FILTERS.map((slice) => (
        <button
          key={slice}
          type="button"
          className={slice === filter ? 'mail-filter-tab mail-filter-tab-active' : 'mail-filter-tab'}
          aria-pressed={slice === filter}
          onClick={() => { onPick(slice) }}
        >
          {t(FILTER_LABELS[slice])}
          <span className="mail-filter-count">{counts[slice]}</span>
        </button>
      ))}
    </div>
  )
}

/**
 * The empty state: one main line, one quiet sub line, no illustration.
 *
 * 空态：一行主文案、一行弱色副文案，无插画。
 *
 * @param props - the title and the sub line / 主文案与副文案
 * @returns the empty state / 空态
 */
function EmptyState(props: { readonly title: string; readonly sub: string }): React.JSX.Element {
  return (
    <div className="mail-empty">
      <p className="mail-empty-title">{props.title}</p>
      <p className="mail-empty-sub">{props.sub}</p>
    </div>
  )
}
