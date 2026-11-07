/**
 * 周视图拖拽改期的接线（不是业务逻辑，只是把三条既有路径拼起来）：
 * 未发布 → 直接改期；已发布 → 先打开改期对话框（重发必须显式勾选）；失败句子原样返回，
 * 由视图就地展示——卡片不会先动，因此失败天然"回弹"。
 * The week view's drag-reschedule wiring (not business logic — it only joins three
 * existing paths): unpublished content reschedules directly; published content
 * opens the reschedule dialog first (republishing must be ticked explicitly); a
 * failure sentence is returned so the view shows it in place — the card never moved
 * first, so a failure falls back naturally.
 * @module @veren/postiz-ui/client/week-drag
 */
import type { CalendarRow } from './types.ts'
import type { WriteOutcome } from './types.ts'
import type { PanelView } from './panel-view.ts'
import type { PostizTranslate } from './panel-types.ts'
import { momentInDayOf } from './week.ts'

/** 拖拽改期需要的四个面 / the four faces a drag-reschedule needs */
export interface WeekDragFaces {
  readonly rows: readonly CalendarRow[]
  readonly view: PanelView
  readonly onReschedule: (request: { readonly rootPostId: string, readonly publishAt: string, readonly republish: boolean }) => Promise<WriteOutcome>
  readonly t: PostizTranslate
}

/** 拖拽改期的处理函数 / the drag-reschedule handler */
export type MoveToDay = (row: CalendarRow, targetDay: string) => Promise<string | undefined>

/**
 * 构造拖拽改期处理函数（已发布的走对话框，未发布的直接改）。
 * Builds the drag-reschedule handler (published opens the dialog, unpublished moves
 * directly).
 */
export function makeMoveToDay(faces: WeekDragFaces): MoveToDay {
  return async (row, targetDay) => {
    if (row.state === 'PUBLISHED') {
      const index = faces.rows.findIndex((entry) => entry.id === row.id)
      faces.view.openRescheduleFor(index, row.id)
      return undefined
    }
    const outcome = await faces.onReschedule({
      rootPostId: row.id,
      publishAt: momentInDayOf(row.publishAtUtc, targetDay),
      republish: false,
    })
    return outcome.ok ? undefined : (outcome.message === '' ? faces.t('genericFailure') : outcome.message)
  }
}
