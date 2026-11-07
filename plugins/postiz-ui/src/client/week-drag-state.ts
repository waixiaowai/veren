/**
 * 拖拽的瞬时视图状态（从 week-board 拆出：一个文件一个职责，且行数守 30 行）。
 * The transient drag view state (split out of week-board: one responsibility per file,
 * and the function stays under 30 lines).
 * @module @veren/postiz-ui/client/week-drag-state
 */
import { useState } from 'react'
import type { CalendarRow } from './types.ts'
import type { MoveToDay } from './week-drag.ts'

/** 周视图拖拽的视图状态（本组件树内的临时状态，不属于业务数据）/ the week view's drag state (temporary tree state, never business data) */
export interface WeekDragState {
  readonly draggingId: string | undefined
  readonly overDay: string | undefined
  readonly moveError: string | undefined
  readonly start: (id: string) => void
  readonly end: () => void
  readonly overDaySet: (day: string) => void
  readonly overDayClear: () => void
  readonly drop: (row: CalendarRow, day: string) => void
}

/**
 * 拖拽的四个瞬时状态与投放动作：投放后清掉拖拽态、把失败句子交给视图就地展示。
 * The four transient drag states plus the drop action: a drop clears the drag state
 * and hands any failure sentence to the view to show in place.
 */
export function useWeekDragState(onMoveToDay: MoveToDay): WeekDragState {
  const [draggingId, setDraggingId] = useState<string | undefined>(undefined)
  const [overDay, setOverDay] = useState<string | undefined>(undefined)
  const [moveError, setMoveError] = useState<string | undefined>(undefined)
  return {
    draggingId,
    overDay,
    moveError,
    start: (id) => { setDraggingId(id); setMoveError(undefined) },
    end: () => { setDraggingId(undefined); setOverDay(undefined) },
    overDaySet: (day) => { setOverDay(day) },
    overDayClear: () => { setOverDay(undefined) },
    drop: (row, day) => {
      setDraggingId(undefined)
      setOverDay(undefined)
      setMoveError(undefined)
      void onMoveToDay(row, day).then((failure) => { setMoveError(failure) })
    },
  }
}
