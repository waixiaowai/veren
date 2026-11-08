/**
 * The page's overlays: the reschedule dialog and the new-content dialog.
 *
 * One place decides which one is up, so the page composition does not carry a second
 * opinion about it. Both close through the same callback the page root's Escape
 * handler uses, which is what keeps the pointer path and the keyboard path on one
 * piece of state.
 *
 * 页面的浮层：改期对话框与新建内容对话框。
 *
 * 由一个地方决定哪个在上层，页面组合因此不再持有第二份意见。两者都经页面根的 Escape 处理器所用的同一个
 * 回调关闭，指针路径与键盘路径因此落在同一份状态上。
 *
 * @module @veren/postiz-ui/client/panel-dialogs
 */

import type { DialogName } from './panel-view.ts'
import { ComposeDialog } from './dialog-compose.tsx'
import { RescheduleDialog } from './dialog-reschedule.tsx'
import type { PostizTranslate } from './panel-types.ts'
import { formatMoment } from './time.ts'
import type { CalendarRow, ChannelView, ComposeRequest, RescheduleRequest, WriteOutcome } from './types.ts'

/** Props of {@link PanelDialogs}. {@link PanelDialogs} 的 props。 */
export interface PanelDialogsProps {
  /** Which dialog is up, if any. 当前在上层的对话框。 */
  readonly dialog: DialogName | undefined
  /** The open row, which the reschedule dialog edits. 已打开的行，改期对话框编辑它。 */
  readonly selected: CalendarRow | undefined
  /** The channels the new-content dialog offers. 新建内容对话框提供的渠道。 */
  readonly channels: readonly ChannelView[]
  /** The current instant, for the default moment. 当前瞬时，用于默认时刻。 */
  readonly nowMs: number
  /** Close whichever overlay is up. 关闭当前浮层。 */
  readonly onClose: () => void
  /** Submit one reschedule to the gateway. 向网关提交一次改期。 */
  readonly onReschedule: (request: RescheduleRequest) => Promise<WriteOutcome>
  /** Submit one piece of content to the gateway. 向网关提交一条内容。 */
  readonly onSubmit: (request: ComposeRequest) => Promise<WriteOutcome>
  /** Report a completed write to the page. 向页面报告一次完成的写入。 */
  readonly onNotice: (text: string) => void
  /** 新建对话框的预填时刻 / the compose dialog's prefilled moment */
  readonly composeAt?: string | undefined
  /** The bound translator. 绑定的翻译函数。 */
  readonly t: PostizTranslate
}

/**
 * Render whichever overlay is up.
 * @param props - the dialog name, the open row, and the submit callbacks.
 * @returns the dialog, or `null` when none is open.
 */
export function PanelDialogs(props: PanelDialogsProps) {
  const { dialog, selected, channels, nowMs, onClose, onReschedule, onSubmit, onNotice, t } = props
  const rescheduled = (moment: string): void => {
    onNotice(t('rescheduleDone', { moment: formatMoment(moment) }))
    onClose()
  }
  const created = (count: number): void => {
    onNotice(t('composeDone', { count }))
    onClose()
  }
  if (dialog === 'reschedule' && selected !== undefined) {
    return <RescheduleDialog row={selected} onClose={onClose} onSubmit={onReschedule} onDone={rescheduled} t={t} />
  }
  if (dialog === 'compose') {
    return <ComposeDialog channels={channels} nowMs={nowMs} initialMoment={props.composeAt} onClose={onClose} onSubmit={onSubmit} onDone={created} t={t} />
  }
  return null
}
