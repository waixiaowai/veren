/**
 * The page's stateless parts: the header, the toolbar, and the channel block.
 *
 * They are separated from the page composition so that file stays about wiring, and
 * because none of them holds state: a part that only projects props onto markup
 * cannot acquire a second source of truth by accident.
 *
 * 页面的无状态部件：页头、工具条与渠道区。
 *
 * 它们与页面组合分开，是为了让那个文件只谈接线；也是因为它们都不持有状态：一个只把 props 投影成标记的
 * 部件，不会意外获得第二个事实来源。
 *
 * @module @veren/postiz-ui/client/panel-parts
 */

import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ChannelWriteState } from './channel-actions.ts'
import { ChannelSection } from './channels.tsx'
import type { PostizTranslate } from './panel-types.ts'
import type { ChannelView, QuotaView } from './types.ts'

/**
 * Render the page header: title, purpose, and the keyboard grammar.
 * @param props - the translator.
 * @returns the header.
 */
export function PanelHeader({ t }: { readonly t: PostizTranslate }) {
  return (
    <header className="pz-head">
      <h2 className="pz-title">{t('panelTitle')}</h2>
      <p className="pz-subtitle">{t('panelSubtitle')}</p>
      <p className="pz-hint">{t('keyboardHint')}</p>
    </header>
  )
}

/** Props of {@link PanelToolbar}. {@link PanelToolbar} 的 props。 */
export interface PanelToolbarProps {
  /** How many content groups the read carried. 读取携带的内容组数量。 */
  readonly count: number
  /** The last successful write's message, if any. 上次成功写入的消息。 */
  readonly notice: string | undefined
  /** Open the new-content dialog. 打开新建内容对话框。 */
  readonly onNew: () => void
  /** The bound translator. 绑定的翻译函数。 */
  readonly t: PostizTranslate
}

/**
 * Render the toolbar: the count, the last notice, and the creation entry.
 * @param props - the count, the notice, and the creation callback.
 * @returns the toolbar row.
 */
export function PanelToolbar({ count, notice, onNew, t }: PanelToolbarProps) {
  return (
    <div className="pz-actions">
      <span className="pz-badge">{t('countLabel', { count })}</span>
      {notice === undefined ? null : <span className="pz-done" role="status">{notice}</span>}
      <span className="pz-spacer" />
      <Button variant="primary" onClick={onNew}>{t('newContent')}</Button>
    </div>
  )
}

/** Props of {@link PanelChannels}. {@link PanelChannels} 的 props。 */
export interface PanelChannelsProps {
  /** The channels of the read. 读取的渠道。 */
  readonly channels: readonly ChannelView[]
  /** The plan's quota. 本档配额。 */
  readonly quota: QuotaView | undefined
  /** The channel write state and its runner. 渠道写入状态与其执行器。 */
  readonly write: ChannelWriteState
  /** The bound translator. 绑定的翻译函数。 */
  readonly t: PostizTranslate
}

/**
 * Render the channel block with the last refusal, when there is one.
 * @param props - the channels, the quota, and the write state.
 * @returns the channel block.
 */
export function PanelChannels({ channels, quota, write, t }: PanelChannelsProps) {
  return (
    <div>
      <ChannelSection channels={channels} quota={quota} busyId={write.busyId} onAction={write.run} t={t} />
      {write.failure === undefined ? null : <p className="pz-error" role="alert">{write.failure}</p>}
    </div>
  )
}
