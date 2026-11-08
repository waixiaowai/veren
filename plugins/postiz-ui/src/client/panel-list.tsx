/**
 * The content list: one focusable row per content group, in schedule order.
 *
 * The list is one focus stop with a roving `tabIndex`, which is what makes arrow
 * navigation inside a long list work without putting a hundred tab stops between
 * the page header and the channel section. A row shows what a reader decides on —
 * moment, channel, state, the body preview, and the failure reason when there is
 * one — and the row itself is the control that opens the detail.
 *
 * 内容列表：按排期顺序，每个内容组一行且可聚焦。
 *
 * 列表是一个焦点停靠点，用流动的 `tabIndex`，这才让长列表里的方向键导航可用，而不至于在页头和渠道区
 * 之间塞进上百个 tab 停靠点。一行展示读者据以判断的东西——时刻、渠道、状态、正文预览，以及有失败时的
 * 原因——行本身就是打开详情的控件。
 *
 * @module @veren/postiz-ui/client/panel-list
 */

import { Fragment } from 'react'
import { StateDot } from '@deepseek-ai/dsh-client-ui-primitives'
import { channelNameOf, previewOf } from './derive.ts'
import { postDot, postStateKey } from './marks.ts'
import type { PostizTranslate } from './panel-types.ts'
import { formatRelativeMoment, formatUtcClock, uiLocaleOf } from './time-local.ts'
import { listGroupsOf, type ListGroupKey } from './list-groups.ts'
import type { CalendarRow, ChannelView, PostState } from './types.ts'

/** Props of {@link ContentList}. {@link ContentList} 的 props。 */
export interface ContentListProps {
  /** The rows, already in schedule order. 已按排期顺序排好的行。 */
  readonly rows: readonly CalendarRow[]
  /** The channels of the same read, for the channel names. 同一次读取的渠道，用于渠道名。 */
  readonly channels: readonly ChannelView[]
  /** The open row, if any. 已打开的行。 */
  readonly selectedId: string | undefined
  /** The row that owns the list's single tab stop. 持有列表唯一 tab 停靠点的行。 */
  readonly activeIndex: number
  /** Open one row. 打开一行。 */
  readonly onActivate: (index: number, rowId: string) => void
  /** Register one row's DOM node, so arrow keys can move focus to it. 注册行的 DOM 节点，供方向键移动焦点。 */
  readonly setRowRef: (index: number, element: HTMLButtonElement | null) => void
  /** The bound translator. 绑定的翻译函数。 */
  readonly t: PostizTranslate
  /** The current instant, so "today" is decided once per read. 当前瞬时，让"今天"按这次读取判定。 */
  readonly nowMs: number
}

/** Props of one row button. 单个行按钮的 props。 */
interface RowButtonProps {
  readonly row: CalendarRow
  readonly index: number
  readonly channelName: string
  readonly selected: boolean
  readonly active: boolean
  readonly onActivate: ContentListProps['onActivate']
  readonly setRowRef: ContentListProps['setRowRef']
  readonly t: PostizTranslate
  /** 当前瞬时（决定"今天/明天"）/ the current instant (decides "today/tomorrow") */
  readonly nowMs: number
}

/**
 * Render one state badge.
 * @param props - the post state, its in-flight flag, and the translator.
 * @returns the badge with its dot.
 */
function StateBadge({ state, inFlight, t }: { readonly state: PostState, readonly inFlight: boolean, readonly t: PostizTranslate }) {
  return (
    <span className={inFlight ? 'pz-badge pz-badge-inflight' : 'pz-badge'} data-state={state}>
      <StateDot state={postDot(state)} />
      {t(postStateKey(state))}
      {inFlight ? ` · ${t('inFlight')}` : null}
    </span>
  )
}

/**
 * Render one content group as a row.
 * @param props - the row, its channel name, its focus state, and the callbacks.
 * @returns the row button.
 */
function RowButton(props: RowButtonProps) {
  const { row, index, channelName, selected, active, onActivate, setRowRef, t, nowMs } = props
  return (
    <button type="button" className="pz-row" data-row-index={index} tabIndex={active ? 0 : -1}
      aria-current={selected} ref={element => { setRowRef(index, element) }}
      onClick={() => { onActivate(index, row.id) }} aria-label={t('openRow', { content: previewOf(row.content) })}>
      <span className="pz-row-body">{previewOf(row.content)}</span>
      <span className="pz-row-head">
        <span className="pz-moment" title={formatUtcClock(row.publishAtUtc)}>
          <span className="pz-moment-main">{formatRelativeMoment(row.publishAtUtc, nowMs, uiLocaleOf())}</span>
          <span className="pz-moment-sub">{formatUtcClock(row.publishAtUtc)}</span>
        </span>
        <span className="pz-channel">{t('rowChannel', { name: channelName })}</span>
        <StateBadge state={row.state} inFlight={row.inFlight} t={t} />
      </span>
      {row.error === undefined ? null : <span className="pz-row-error">{t('rowError', { message: row.error })}</span>}
    </button>
  )
}

/**
 * Render the content list.
 * @param props - the rows, the channels, the selection, and the callbacks.
 * @returns the list of row buttons.
 */
export function ContentList(props: ContentListProps) {
  const { rows, channels, selectedId, activeIndex, onActivate, setRowRef, t, nowMs } = props
  const groups = listGroupsOf(rows, nowMs)
  return (
    <ul className="pz-list" aria-label={t('listLabel')}>
      {groups.map((group) => (
        <Fragment key={group.key}>
          <li className="pz-list-group" aria-hidden="true">{t(groupLabelOf(group.key))}</li>
          {group.rows.map((row, offset) => {
            const index = group.startIndex + offset
            return (
              <li key={row.id}>
                <RowButton row={row} index={index} nowMs={nowMs} channelName={channelNameOf(channels, row.channelId)}
                  selected={row.id === selectedId} active={index === activeIndex}
                  onActivate={onActivate} setRowRef={setRowRef} t={t} />
              </li>
            )
          })}
        </Fragment>
      ))}
    </ul>
  )
}

/** 分组标题的文案键 / the group heading's copy key */
function groupLabelOf(key: ListGroupKey): 'listGroupToday' | 'listGroupThisWeek' | 'listGroupEarlier' {
  if (key === 'today') return 'listGroupToday'
  if (key === 'thisWeek') return 'listGroupThisWeek'
  return 'listGroupEarlier'
}
