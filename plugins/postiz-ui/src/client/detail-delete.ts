/**
 * 删除详情里那一条内容组的接线：调用网关、成功后关详情并重读日历、留一句"历史仍保留"。
 * 失败句子原样交给详情卡就地显示，因此删除失败时界面不会关掉当前上下文。
 * The wiring behind deleting the group of the open detail: call the gateway, and on
 * success close the detail, re-read the calendar and leave a "history stays" note. A
 * failure sentence goes back to the detail card so a refused delete never tears the
 * open context away.
 * @module @veren/postiz-ui/client/detail-delete
 */
import { deletePostOf } from './api-extra.ts'
import type { PanelView } from './panel-view.ts'
import type { PostizTranslate } from './panel-types.ts'
import type { CalendarRow } from './types.ts'

/** 删除一行需要的四个面 / the four faces deleting a row needs */
export interface DeleteRowFaces {
  readonly fetchImpl: typeof fetch
  readonly view: PanelView
  readonly onRetry: () => void
  readonly setNotice: (notice: string | undefined) => void
  readonly t: PostizTranslate
}

/** 删除一行的处理函数 / the delete handler for one row */
export type DeleteRow = (row: CalendarRow) => Promise<string | undefined>

/**
 * 构造删除处理函数。
 * Builds the delete handler.
 * @param faces - the gateway caller, the view, the refresh and the copy
 * @returns the handler the detail card calls
 */
export function makeDeleteRow(faces: DeleteRowFaces): DeleteRow {
  return async (row) => {
    const outcome = await deletePostOf(faces.fetchImpl, row.id)
    if (!outcome.ok) return outcome.error.message === '' ? faces.t('genericFailure') : outcome.error.message
    faces.view.closeDetail()
    faces.setNotice(faces.t('detailDeleted'))
    faces.onRetry()
    return undefined
  }
}
