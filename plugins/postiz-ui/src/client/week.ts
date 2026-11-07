/**
 * 周视图的纯函数（不碰 React）：按**本地日**分组排期行，并算出某一周的范围。
 *
 * 库里存的是 UTC（`publishAtUtc`），对；但读者看到的"周"是他自己的周，因此分组、
 * 列头、拖拽落点的"那一天"都按本地日算：同一张卡片不会因为时差被分到相邻的两列，
 * 拖到"周三"也确实落在本地周三。UTC 仍完整保留在行数据与详情的次行里。
 * The week view's pure functions (no React): group rows by **local day** and work out
 * a week's range. The store keeps UTC (`publishAtUtc`), which is right, but the week a
 * reader sees is their own week, so grouping, the column headers and a drop's "that
 * day" all use the local day: one card never lands in two neighbouring columns because
 * of an offset, and dropping on "Wednesday" really lands on local Wednesday. UTC is
 * still kept in full in the row data and on the detail's second line.
 * @module @veren/postiz-ui/client/week
 */

import type { CalendarRow } from './types.ts'
import { localDayOf, localPartsOf } from './time-local.ts'

/** 一周 7 天 / seven days per week */
const DAYS_PER_WEEK = 7

/** 一天的状态（行按发布时刻排序）/ one day and the rows that fall in it (schedule order) */
export interface DayBucket {
  /** 本地日期 YYYY-MM-DD / the local date */
  readonly day: string
  readonly rows: readonly CalendarRow[]
}

/** 某天本地零点 / the local midnight of one day */
function localMidnight(year: number, month: number, day: number): number {
  return new Date(year, month - 1, day, 0, 0, 0, 0).getTime()
}

/** 当前位置所在周的周一零点（本地），再按 offset 前后平移整周 / the local Monday 00:00 of the week containing `nowMs`, shifted by whole weeks */
export function weekStartOf(nowMs: number, offsetWeeks = 0): number {
  const at = new Date(nowMs)
  /** getDay: 0=周日…6=周六；周一为一周之始 → 周日回退 6 天 / Monday-first: Sunday steps back 6 days */
  const sinceMonday = (at.getDay() + 6) % 7
  return localMidnight(at.getFullYear(), at.getMonth() + 1, at.getDate() - sinceMonday + offsetWeeks * DAYS_PER_WEEK)
}

/** 一周的 7 个本地日期 / the seven local dates of one week */
export function daysOfWeek(weekStartMs: number): readonly string[] {
  const start = new Date(weekStartMs)
  return Array.from({ length: DAYS_PER_WEEK }, (_, index) => {
    const at = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index)
    return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`
  })
}

/** 把一个时刻映射到周内第几天（0..6）；不在本周返回 -1 / maps an instant to its local day index (0..6), or -1 when outside the week */
export function dayIndexOf(publishAtUtc: string, weekStartMs: number): number {
  return daysOfWeek(weekStartMs).indexOf(localDayOf(publishAtUtc))
}

/** 按周内天分组；不在本周的行被丢弃（它们属于别的周）/ groups by day index; rows outside the week are dropped (they belong elsewhere) */
export function bucketsOf(rows: readonly CalendarRow[], weekStartMs: number): readonly DayBucket[] {
  const days = daysOfWeek(weekStartMs)
  return days.map((day, index) => ({
    day,
    rows: rows.filter((row) => dayIndexOf(row.publishAtUtc, weekStartMs) === index),
  }))
}

/** 周范围的可读标签（本地）/ the week's readable label (local) */
export function weekLabelOf(weekStartMs: number): string {
  const days = daysOfWeek(weekStartMs)
  return `${days[0] ?? ''} → ${days[days.length - 1] ?? ''}`
}

/**
 * 拖拽改期的目标时刻：换到目标那一天，**保留原来的本地时分秒**。
 * 周视图的列只表达"哪一天"，列内没有小时刻度，因此把时刻换成拖到的那一天而保留原时间，
 * 是唯一不需要猜测的语义（并写进提示文案，让用户知道拖拽只改日期）。
 * The target moment of a drag-reschedule: move to the target local day and **keep the
 * original local time of day**. A column only says "which day" (there is no hour scale
 * in it), so keeping the time and changing only the date is the one semantic that needs
 * no guessing — and the copy says so, so a drag never silently changes the hour.
 * @param originalIso - the row's stored moment
 * @param targetDay - the local date `YYYY-MM-DD` the card was dropped on
 * @returns the new UTC instant, or the original when either side is unreadable
 */
export function momentInDayOf(originalIso: string, targetDay: string): string {
  const parts = localPartsOf(originalIso)
  if (parts === undefined || !/^\d{4}-\d{2}-\d{2}$/.test(targetDay)) return originalIso
  const [year, month, day] = targetDay.split('-').map(Number)
  const at = new Date(year ?? 0, (month ?? 1) - 1, day ?? 1, parts.hour, parts.minute, 0, 0)
  if (Number.isNaN(at.getTime())) return originalIso
  return `${at.toISOString().slice(0, 19)}Z`
}
