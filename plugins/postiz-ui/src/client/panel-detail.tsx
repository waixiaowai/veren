/**
 * The detail of one open content group.
 *
 * The pane answers what a reader needs before acting: which channel, which moment
 * (local first, UTC beneath), the whole body (not the preview), the failure reason
 * verbatim, and where it was published when it was. Its actions are split on purpose:
 * reschedule is the everyday one and sits on its own line, while delete is destructive
 * — below a divider, in the danger colour, and behind a second confirmation that says
 * a published post is never withdrawn.
 *
 * 一个已打开内容组的详情。
 *
 * 这个面板回答读者在动手之前需要知道的事：哪个渠道、哪个时刻（本地优先，UTC 在次行）、完整正文
 * （不是预览）、原样的失败原因，以及发布过的落点。动作是刻意分区的：改期是日常动作，独占一行；
 * 删除是破坏性的——放在分隔线之下、用危险色、并且要二次确认，确认文案明说"已发布的帖子不会撤回"。
 *
 * @module @veren/postiz-ui/client/panel-detail
 */

import { useState, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { postStateKey } from './marks.ts'
import type { PostizTranslate } from './panel-types.ts'
import { formatRelativeMoment, formatUtcClock, localZoneName, uiLocaleOf } from './time-local.ts'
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
  /** 软删这行所属的内容组；返回失败句子或 undefined / soft-deletes this row's group; answers a failure sentence or undefined */
  readonly onDelete: () => Promise<string | undefined>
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
function DetailFields({ row, t, nowMs }: { readonly row: CalendarRow, readonly t: PostizTranslate, readonly nowMs: number }) {
  return (
    <>
      <Field label={t('detailMoment')}>
        <span className="pz-moment" title={row.publishAtUtc}>
          {formatRelativeMoment(row.publishAtUtc, nowMs, uiLocaleOf())}
        </span>
        <span className="pz-moment-sub">{formatUtcClock(row.publishAtUtc)} · {localZoneName()}</span>
      </Field>
      <Field label={t('detailState')}>{t(postStateKey(row.state))}</Field>
      <Field label={t('detailContent')}>{row.content}</Field>
      {row.error === undefined ? null : <Field label={t('detailError')}>{row.error}</Field>}
      {row.intervalInDays === undefined ? null : <Field label={t('detailInterval')}>{row.intervalInDays}</Field>}
      <Field label={t('detailGroup')}>{row.groupId}</Field>
      {row.releaseUrl === undefined || row.releaseUrl === ''
        ? null
        : (
          <Field label={t('detailReleaseUrl')}>
            <a className="pz-link" href={row.releaseUrl} target="_blank" rel="noreferrer" title={row.releaseUrl}>
              {t('detailOpenRelease')}
            </a>
          </Field>
        )}
    </>
  )
}

/**
 * Render the destructive action behind its own confirmation.
 * @param props - the delete callback and the translator.
 * @returns the delete row, or the confirmation strip once asked.
 */
function DeleteAction({ onDelete, t }: { readonly onDelete: () => Promise<string | undefined>, readonly t: PostizTranslate }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | undefined>(undefined)
  const run = (): void => {
    setBusy(true)
    void onDelete().then((message) => {
      setBusy(false)
      setFailure(message)
      if (message === undefined) setConfirming(false)
    })
  }
  if (!confirming) {
    return (
      <button type="button" className="pz-danger" onClick={() => { setConfirming(true) }}>
        {t('detailDelete')}
      </button>
    )
  }
  return (
    <div className="pz-confirm" role="group" aria-label={t('detailDeleteConfirm')}>
      <p className="pz-confirm-text">{t('detailDeleteConfirm')}</p>
      <div className="pz-actions">
        <button type="button" className="pz-danger pz-danger-solid" disabled={busy} onClick={run}>
          {t('detailDeleteYes')}
        </button>
        <Button variant="ghost" onClick={() => { setConfirming(false); setFailure(undefined) }}>{t('detailDeleteNo')}</Button>
      </div>
      {failure === undefined ? null : <p className="pz-error" role="alert">{failure}</p>}
    </div>
  )
}

/**
 * Render one content group's detail.
 * @param props - the row, its channel name, and the actions.
 * @returns the detail pane.
 */
export function RowDetail(props: RowDetailProps) {
  const { row, channelName, onClose, onReschedule, onDelete, t } = props
  return (
    <aside className="pz-detail" aria-label={t('detailTitle')}>
      <div className="pz-detail-head">
        <h3 className="pz-detail-title">{t('detailTitle')}</h3>
        <span className="pz-spacer" />
        <Button variant="ghost" onClick={onClose} aria-label={t('detailClose')}>{t('detailCloseShort')}</Button>
      </div>
      <Field label={t('detailChannel')}>{channelName}</Field>
      <DetailFields row={row} t={t} nowMs={Date.now()} />
      <div className="pz-actions pz-actions-primary">
        <Button variant="primary" onClick={onReschedule}>{t('reschedule')}</Button>
      </div>
      <div className="pz-actions-danger">
        <DeleteAction onDelete={onDelete} t={t} />
      </div>
    </aside>
  )
}
