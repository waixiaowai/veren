/**
 * The new-content dialog.
 *
 * Four decisions in one sheet: the body, one or more channels, the intent, and the
 * moment. The channels are checkboxes rather than a multi-select because a content
 * group expands to one row per channel, and a reader who posts to three channels
 * should see all three ticked at once. A refusal from the gateway stays on screen
 * under the controls it belongs to.
 *
 * 新建内容对话框。
 *
 * 一张面板里四个决定：正文、一个或多个渠道、意图、时刻。渠道做成复选框而不是多选下拉，因为一个内容组
 * 会按渠道展开成多行，发往三个渠道的读者应当一眼看到三个都勾上了。网关的拒绝停留在它所属的控件下方。
 *
 * @module @veren/postiz-ui/client/dialog-compose
 */

import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { Dialog } from './dialog.tsx'
import { MomentPicker } from './dialog-moment.tsx'
import { INTENTS, intentOf, useComposeForm } from './dialog-compose-form.ts'
import type { PostizTranslate } from './panel-types.ts'
import type { ChannelView, ComposeRequest, WriteOutcome } from './types.ts'

/** Props of {@link ComposeDialog}. {@link ComposeDialog} 的 props。 */
export interface ComposeDialogProps {
  /** Every channel the calendar read carried. 日历读取携带的每个渠道。 */
  readonly channels: readonly ChannelView[]
  /** The current instant, for the default moment. 当前瞬时，用于默认时刻。 */
  readonly nowMs: number
  /** 预填时刻（周视图"在这天新建"用）/ a prefilled moment (from the week view's "create on this day") */
  readonly initialMoment?: string | undefined
  /** Close the dialog without submitting. 不提交直接关闭。 */
  readonly onClose: () => void
  /** Submit the content to the gateway. 向网关提交内容。 */
  readonly onSubmit: (request: ComposeRequest) => Promise<WriteOutcome>
  /** Report how many channels the submit reached. 报告提交触及的渠道数。 */
  readonly onDone: (count: number) => void
  /** The bound translator. 绑定的翻译函数。 */
  readonly t: PostizTranslate
}

/**
 * Render the channel checkboxes.
 * @param props - the channels, the chosen ids, and the toggle callback.
 * @returns the checkbox fieldset, or the "no channel" line.
 */
function ChannelPicker({ channels, selectedIds, onToggle, t }: {
  readonly channels: readonly ChannelView[]
  readonly selectedIds: readonly string[]
  readonly onToggle: (channelId: string) => void
  readonly t: PostizTranslate
}) {
  if (channels.length === 0) return <p className="pz-note">{t('composeChannelsEmpty')}</p>
  return (
    <fieldset className="pz-field">
      <legend className="pz-field-label">{t('composeChannels')}</legend>
      {channels.map(channel => (
        <label key={channel.id} className="pz-check">
          <input className="pz-check-input" type="checkbox" checked={selectedIds.includes(channel.id)}
            onChange={() => { onToggle(channel.id) }} />
          <span>{channel.name}</span>
        </label>
      ))}
    </fieldset>
  )
}

/**
 * Render the intent select.
 * @param props - the chosen intent, the change callback, and the translator.
 * @returns the labelled select.
 */
function IntentField({ intent, onChange, t }: {
  readonly intent: string
  readonly onChange: (value: string) => void
  readonly t: PostizTranslate
}) {
  return (
    <label className="pz-field">
      <span className="pz-field-label">{t('composeIntent')}</span>
      <select className="pz-field-select" value={intent} onChange={event => { onChange(event.target.value) }}>
        {INTENTS.map(entry => <option key={entry.intent} value={entry.intent}>{t(entry.label)}</option>)}
      </select>
    </label>
  )
}

/**
 * Render the new-content dialog.
 * @param props - the channels and the submit callbacks.
 * @returns the dialog.
 */
export function ComposeDialog(props: ComposeDialogProps) {
  const { channels, nowMs, onClose, onSubmit, onDone, t } = props
  const form = useComposeForm({ nowMs, initialMoment: props.initialMoment, onSubmit, onDone, t })
  return (
    <Dialog title={t('composeTitle')} onClose={onClose} t={t}>
      <label className="pz-field">
        <span className="pz-field-label">{t('composeContent')}</span>
        <textarea className="pz-field-textarea" rows={8} value={form.content}
          placeholder={t('composeContentPlaceholder')}
          onChange={event => { form.setContent(event.target.value) }} />
      </label>
      <ChannelPicker channels={channels} selectedIds={form.selectedIds} onToggle={form.toggleChannel} t={t} />
      <IntentField intent={form.intent} onChange={value => { form.setIntent(intentOf(value)) }} t={t} />
      <MomentPicker label={t('composeMoment')} value={form.moment} onChange={form.setMoment} nowMs={nowMs} t={t} />
      {form.failure === undefined ? null : <p className="pz-error" role="alert">{form.failure}</p>}
      <div className="pz-actions">
        <Button variant="primary" disabled={form.busy} onClick={form.submit}>
          {form.busy ? t('composeBusy') : t('composeSubmit')}
        </Button>
        <Button variant="ghost" onClick={onClose}>{t('dialogCancel')}</Button>
      </div>
    </Dialog>
  )
}
