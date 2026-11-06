/**
 * The detail of one open content group.
 *
 * The pane answers what a reader needs before acting: which channel, which moment,
 * the whole body (not the preview), the failure reason verbatim, and where it was
 * published when it was. Its two actions are the row's own — reschedule, or close
 * and go back to the list — so the pane never becomes a second place where a
 * content group can be changed.
 *
 * 一个已打开内容组的详情。
 *
 * 这个面板回答读者在动手之前需要知道的事：哪个渠道、哪个时刻、完整正文（不是预览）、原样的失败原因，
 * 以及发布过的落点。它的两个动作就是这一行自己的——改期，或关闭回到列表——因此这个面板不会变成第二个
 * 能改动内容组的地方。
 *
 * @module @veren/postiz-ui/client/panel-detail
 */

import type { ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { postStateKey } from './marks.ts'
import type { PostizTranslate } from './panel-types.ts'
import { formatMoment } from './time.ts'
import type { CalendarRow } from './types.ts'

/** Props of {@link RowDetail}. {@link RowDetail} 的 props。 */
export interface RowDetailProps {
  /** The open row. 已打开的行。 */
  readonly row: CalendarRow
  /** The channel's display name. 渠道的显示名。 */
  readonly channelName: string
  /** Close the detail. 关闭详情。 */
  readonly onClose: () => void
  /** Open the reschedule dialog for this row. 为这行打开改期对话框。 */
  readonly onReschedule: () => void
  /** The bound translator. 绑定的翻译函数。 */
  readonly t: PostizTranslate
}

/**
 * Render one labelled value.
 * @param props - the label and the value.
 * @returns the field.
 */
function Field({ label, children }: { readonly label: string, readonly children: ReactNode }) {
  return (
    <div className="pz-field">
      <span className="pz-field-label">{label}</span>
      <span className="pz-field-value">{children}</span>
    </div>
  )
}

/**
 * Render the row's stored facts.
 * @param props - the row and the translator.
 * @returns the field list.
 */
function DetailFields({ row, t }: { readonly row: CalendarRow, readonly t: PostizTranslate }) {
  return (
    <>
      <Field label={t('detailMoment')}>{formatMoment(row.publishAtUtc)}</Field>
      <Field label={t('detailState')}>{t(postStateKey(row.state))}</Field>
      <Field label={t('detailContent')}>{row.content}</Field>
      {row.error === undefined ? null : <Field label={t('detailError')}>{row.error}</Field>}
      {row.intervalInDays === undefined ? null : <Field label={t('detailInterval')}>{row.intervalInDays}</Field>}
      <Field label={t('detailGroup')}>{row.groupId}</Field>
      {row.releaseUrl === undefined ? null : <a className="pz-link" href={row.releaseUrl} target="_blank" rel="noreferrer">{t('detailReleaseUrl')}</a>}
    </>
  )
}

/**
 * Render one content group's detail.
 * @param props - the row, its channel name, and the two actions.
 * @returns the detail pane.
 */
export function RowDetail(props: RowDetailProps) {
  const { row, channelName, onClose, onReschedule, t } = props
  return (
    <aside className="pz-detail" aria-label={t('detailTitle')}>
      <div className="pz-detail-head">
        <h3 className="pz-detail-title">{t('detailTitle')}</h3>
        <span className="pz-spacer" />
        <Button variant="ghost" onClick={onClose} aria-label={t('detailClose')}>{t('detailCloseShort')}</Button>
      </div>
      <Field label={t('detailChannel')}>{channelName}</Field>
      <DetailFields row={row} t={t} />
      <div className="pz-actions">
        <Button variant="primary" onClick={onReschedule}>{t('reschedule')}</Button>
      </div>
    </aside>
  )
}
