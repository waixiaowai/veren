/**
 * The reschedule dialog.
 *
 * It edits one thing — the moment — and asks one question that only a published row
 * raises: whether the gateway should deliver it again. A published row therefore
 * gets an explicit checkbox instead of a silent second delivery, and the dialog keeps
 * the gateway's refusal on screen so a rejected moment never looks accepted.
 *
 * 改期对话框。
 *
 * 它只编辑一件事——时刻——并问一个只有已发布行才会出现的问题：网关是否要重新投递它。因此已发布行得到
 * 一个显式复选框，而不是一次静默的二次投递；对话框把网关的拒绝留在屏幕上，被拒的时刻因此绝不会看起来
 * 已被接受。
 *
 * @module @veren/postiz-ui/client/dialog-reschedule
 */

import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { Dialog, MomentField } from './dialog.tsx'
import { useRescheduleForm } from './dialog-reschedule-form.ts'
import type { PostizTranslate } from './panel-types.ts'
import { previewOf } from './derive.ts'
import type { CalendarRow, RescheduleRequest, WriteOutcome } from './types.ts'

/** Props of {@link RescheduleDialog}. {@link RescheduleDialog} 的 props。 */
export interface RescheduleDialogProps {
  /** The row being rescheduled. 正在改期的行。 */
  readonly row: CalendarRow
  /** Close the dialog without submitting. 不提交直接关闭。 */
  readonly onClose: () => void
  /** Submit one reschedule to the gateway. 向网关提交一次改期。 */
  readonly onSubmit: (request: RescheduleRequest) => Promise<WriteOutcome>
  /** Report the moment the gateway settled on. 报告网关落定的时刻。 */
  readonly onDone: (moment: string) => void
  /** The bound translator. 绑定的翻译函数。 */
  readonly t: PostizTranslate
}

/**
 * Render the republish question, for a row that is already published.
 * @param props - the form's two bindings and the translator.
 * @returns the checkbox row, or `null` for an unpublished row.
 */
function RepublishField({ published, checked, onChange, t }: {
  readonly published: boolean
  readonly checked: boolean
  readonly onChange: (value: boolean) => void
  readonly t: PostizTranslate
}) {
  if (!published) return null
  return (
    <label className="pz-check">
      <input className="pz-check-input" type="checkbox" checked={checked}
        onChange={event => { onChange(event.target.checked) }} />
      <span>{t('rescheduleRepublish')} — {t('rescheduleRepublishHint')}</span>
    </label>
  )
}

/**
 * Render the reschedule dialog.
 * @param props - the row, the close and submit callbacks, and the translator.
 * @returns the dialog.
 */
export function RescheduleDialog(props: RescheduleDialogProps) {
  const { row, onClose, onSubmit, onDone, t } = props
  const form = useRescheduleForm({
    rowId: row.id, publishAtUtc: row.publishAtUtc, onSubmit, onDone, t,
  })
  return (
    <Dialog title={t('rescheduleTitle', { content: previewOf(row.content) })} onClose={onClose} t={t}>
      <MomentField label={t('rescheduleMoment')} value={form.moment} onChange={form.setMoment}
        hint={t('rescheduleMomentHint')} example={t('rescheduleMomentExample')} />
      <RepublishField published={row.state === 'PUBLISHED'} checked={form.republish}
        onChange={form.setRepublish} t={t} />
      {form.failure === undefined ? null : <p className="pz-error" role="alert">{form.failure}</p>}
      <div className="pz-actions">
        <Button variant="primary" disabled={form.busy} onClick={form.submit}>
          {form.busy ? t('rescheduleBusy') : t('rescheduleSubmit')}
        </Button>
        <Button variant="ghost" onClick={onClose}>{t('dialogCancel')}</Button>
      </div>
    </Dialog>
  )
}
