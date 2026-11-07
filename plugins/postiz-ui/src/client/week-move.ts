/**
 * 周视图里"移动到此日"的可选目标（拖拽的键盘等价入口）。
 *
 * 拖拽对指针用户是顺手，对纯键盘用户不可达；因此每张卡还给出一排日期按钮，语义与拖拽完全一致
 * （保留时分秒、已发布走改期对话框）。这里只算"可选哪些天、哪天是当前天"，不碰 React。
 * The "move to this day" targets in the week view (the keyboard equivalent of a
 * drag). A drag is natural for a pointer but unreachable for a keyboard, so every
 * card also offers a row of day buttons with exactly the drag's semantics (keep the
 * time of day; published content opens the reschedule dialog). This module only
 * works out which days are selectable and which one is current — no React.
 * @module @veren/postiz-ui/client/week-move
 */
import type { CalendarRow } from './types.ts'
import { daysOfWeek } from './week.ts'

/** 一个可移动目标 / one move target */
export interface MoveTarget {
  /** UTC 日期 / the UTC date */
  readonly day: string
  /** 是否就是这一行当前所在的那一天 / whether this is the row's current day */
  readonly current: boolean
}

/** 一行可移动到这一周的哪些天（标出当前天）/ which days of the week one row may move to (the current one is flagged) */
export function moveTargetsOf(row: CalendarRow, weekStartMs: number): readonly MoveTarget[] {
  const currentDay = row.publishAtUtc.slice(0, 10)
  return daysOfWeek(weekStartMs).map((day) => ({ day, current: day === currentDay }))
}
