/**
 * Pure derivations over one calendar read.
 *
 * The page holds one snapshot and derives everything it draws from it, so these
 * functions are the whole of the page's data logic: order, channel names, row
 * previews, and the reschedule target. They are pure, so they are pinned by tests
 * rather than by reading the screen.
 *
 * 对一次日历读取的纯派生。
 *
 * 页面持有一份快照，并从它派生所画的一切，因此这些函数就是页面全部的数据逻辑：顺序、渠道名、
 * 行预览，以及改期目标。它们是纯函数，由测试钉住，而不是靠看屏幕。
 *
 * @module @veren/postiz-ui/client/derive
 */

import type { CalendarRow, CalendarView, ChannelView } from './types.ts'

/** How much of a row's body the list previews before the reader opens it. 列表预览的正文长度，超过即折叠。 */
const PREVIEW_LENGTH = 80

/**
 * Order the rows by publish moment, earliest first.
 *
 * The gateway already answers in that order; sorting again is what keeps the
 * contract local, so a host that changes its ordering cannot reorder the page.
 * @param rows - the rows of one read.
 * @returns a new array, ordered by `publishAtUtc` ascending.
 */
export function rowsInScheduleOrder(rows: readonly CalendarRow[]): readonly CalendarRow[] {
  return [...rows].sort((one, other) => one.publishAtUtc.localeCompare(other.publishAtUtc))
}

/**
 * The display name of one channel.
 * @param channels - the channels of one read.
 * @param channelId - the channel a row points at.
 * @returns the channel's name, or its id when the read carried no such channel.
 */
export function channelNameOf(channels: readonly ChannelView[], channelId: string): string {
  return channels.find(channel => channel.id === channelId)?.name ?? channelId
}

/**
 * Cut a row's body down to the list preview.
 * @param content - the row's body.
 * @returns the body, unchanged when short, otherwise the first {@link PREVIEW_LENGTH} characters.
 */
export function previewOf(content: string): string {
  const single = content.replaceAll(/\s+/gu, ' ').trim()
  return single.length <= PREVIEW_LENGTH ? single : `${single.slice(0, PREVIEW_LENGTH)}…`
}

/**
 * Whether a read has nothing to show.
 * @param view - the last successful read, or `undefined` before one.
 * @returns whether there is at least one row.
 */
export function hasRows(view: CalendarView | undefined): boolean {
  return view !== undefined && view.rows.length > 0
}

/**
 * Find the row a selection points at.
 * @param view - the last successful read, or `undefined`.
 * @param rowId - the selected row, or `undefined`.
 * @returns the row, or `undefined` when the selection no longer exists.
 */
export function rowOf(view: CalendarView | undefined, rowId: string | undefined): CalendarRow | undefined {
  if (view === undefined || rowId === undefined) return undefined
  return view.rows.find(row => row.id === rowId)
}
