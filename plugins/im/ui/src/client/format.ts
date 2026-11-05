/**
 * Date and time rendering for the panel.
 *
 * One entry point for every timestamp the page shows (design §23.7: dates go
 * through a single formatter, never hand-built strings).
 *
 * 面板的日期与时间渲染。
 *
 * 页面显示的所有时间戳都走这一个入口（设计 §23.7：日期只经一个格式化入口，不手工拼字符串）。
 *
 * @module @veren/im-ui/client/format
 */

import type { ImKey } from './locales.ts'
import type { UnreadCount } from './remote.ts'

/** Milliseconds in one day. */
const DAY_MS = 86_400_000

/**
 * The viewer's unread total across every room: the number the sidebar badge
 * shows.
 *
 * 查看者在所有房间上的未读合计：侧栏角标展示的数字。
 *
 * @param counts - the per-room counts from the conversation namespace / 会话命名空间给出的逐房间计数
 * @returns the total / 合计
 */
export function totalUnread(counts: readonly UnreadCount[]): number {
  return counts.reduce((total, entry) => total + entry.unread, 0)
}

/**
 * The digits a count badge shows: past two digits the pill stops growing.
 *
 * 计数角标展示的数字：超过两位后药丸不再变宽。
 *
 * @param count - how many items the badge counts / 角标统计的条目数
 * @returns the digit text, capped at `99+` / 数字文本，超过两位封顶为 `99+`
 */
export function badgeCountText(count: number): string {
  return count > 99 ? '99+' : String(count)
}

/** Midnight of the timestamp's local day, as a comparable number. */
function startOfDay(timestamp: number): number {
  const date = new Date(timestamp)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

/**
 * Fill a `{name}` placeholder template (design §23.7: interpolation is only
 * `{name}`, and an unknown variable stays literal so the mistake is visible).
 * @param template - copy with `{name}` placeholders.
 * @param values - replacement values keyed by placeholder name.
 * @returns the filled copy.
 */
export function fill(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{([a-zA-Z]+)\}/gu, (match, name: string) =>
    values[name] === undefined ? match : String(values[name]))
}

/** The clock time of one message, in the reader's locale. */
export function clockOf(timestamp: number): string {
  return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(timestamp)
}

/**
 * The divider label above the first message of a day: today, yesterday, or the
 * local date.
 * @param timestamp - the message's creation time.
 * @param t - locale seat.
 * @returns a short day label.
 */
export function dayLabelOf(timestamp: number, t: (key: ImKey) => string): string {
  const day = startOfDay(timestamp)
  const today = startOfDay(Date.now())
  if (day === today) return t('dayToday')
  if (day === today - DAY_MS) return t('dayYesterday')
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(timestamp)
}

/**
 * The compact timestamp beside a room in the list: the clock for today, the
 * date otherwise.
 * @param timestamp - the room's last activity.
 * @returns a short label.
 */
export function roomStampOf(timestamp: number): string {
  if (startOfDay(timestamp) === startOfDay(Date.now())) return clockOf(timestamp)
  return new Intl.DateTimeFormat(undefined, { month: 'numeric', day: 'numeric' }).format(timestamp)
}
