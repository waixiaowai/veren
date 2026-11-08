/**
 * 列表按时间分组：今天 / 本周 / 更早。
 *
 * 一屏二十行如果全是平铺的卡片，读者的第一件事是"从头往下扫"；按时间分段能让人直接跳到
 * "今天的还在不在""下周还空不空"。分组只是阅读层，行本身仍按排期顺序持有原来的下标——
 * 方向键的移动语义因此不变。
 * Grouping the list by time: today / this week / earlier. With twenty flat cards the
 * reader's first job is scanning from the top; segments let them jump straight to
 * "is today covered" or "is next week empty". Grouping is a reading layer only: rows
 * keep their original indices in schedule order, so arrow-key movement is unchanged.
 * @module @veren/postiz-ui/client/list-groups
 */
import type { CalendarRow } from './types.ts'
import { localDayOf } from './time-local.ts'

/** 分组名 / the group names */
export type ListGroupKey = 'today' | 'thisWeek' | 'earlier'

/** 一个分组 / one group */
export interface ListGroup {
  readonly key: ListGroupKey
  /** 该组第一行在完整列表里的下标 / the index of this group's first row in the whole list */
  readonly startIndex: number
  readonly rows: readonly CalendarRow[]
}

/** 一天的毫秒数 / one day in milliseconds */
const DAY_MS = 24 * 60 * 60 * 1000

/** 本地日期的零点 / the local midnight of one date */
function midnightOf(day: string): number {
  const [year, month, date] = day.split('-').map(Number)
  return new Date(year ?? 0, (month ?? 1) - 1, date ?? 1).getTime()
}

/** 今天（本地）/ today (local) */
function todayOf(nowMs: number): string {
  return localDayOf(new Date(nowMs).toISOString())
}

/** 某一行属于哪个分组 / which group one row belongs to */
function groupOf(day: string, today: string): ListGroupKey {
  const delta = Math.round((midnightOf(day) - midnightOf(today)) / DAY_MS)
  if (delta === 0) return 'today'
  if (delta > 0 && delta <= 7) return 'thisWeek'
  return 'earlier'
}

/**
 * 把已排好序的行切成三组（空组不出现；顺序保持原样）。
 * @param rows - the rows, already in schedule order
 * @param nowMs - the current instant, so "today" is decided once
 * @returns the groups in display order
 */
export function listGroupsOf(rows: readonly CalendarRow[], nowMs: number): readonly ListGroup[] {
  const today = todayOf(nowMs)
  const groups: { key: ListGroupKey, startIndex: number, rows: CalendarRow[] }[] = []
  rows.forEach((row, index) => {
    const key = groupOf(localDayOf(row.publishAtUtc), today)
    const last = groups.at(-1)
    if (last !== undefined && last.key === key) {
      last.rows.push(row)
      return
    }
    groups.push({ key, startIndex: index, rows: [row] })
  })
  return groups
}
