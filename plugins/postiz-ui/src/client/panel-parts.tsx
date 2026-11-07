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
import { Guide } from './panel-guide.tsx'
import type { ChannelWriteState } from './channel-actions.ts'
import { ChannelSection } from './channels.tsx'
import type { PostizTranslate } from './panel-types.ts'
import type { ChannelView, QuotaView } from './types.ts'

/**
 * Render the page header: the title, what the page is for, and the three steps.
 *
 * A reader who has never seen this page must learn what it does without asking —
 * so the purpose sentence and the three numbered steps are part of the header, not
 * documentation elsewhere. The keyboard grammar stays, but as a labelled secondary
 * line instead of an unexplained row of symbols.
 * 页头：标题、这个页面是做什么的、以及三步上手。
 *
 * 第一次打开这个页面的人应当不用问就知道它做什么——因此用途句与三个步骤编号属于页头本身，而不是
 * 别处的文档。键盘语法保留，但作为带标签的次要说明，而不是一行没有解释的符号。
 * @param props - the translator.
 * @returns the header.
 */
export function PanelHeader({ t }: { readonly t: PostizTranslate }) {
  return (
    <header className="pz-head">
      <h2 className="pz-title">{t('panelTitle')}</h2>
      <p className="pz-subtitle">{t('panelSubtitle')}</p>
      <p className="pz-purpose">{t('panelPurpose')}</p>
      <Guide t={t} />
      <p className="pz-hint"><span className="pz-hint-label">{t('keyboardHintLabel')}</span>{t('keyboardHint')}</p>
    </header>
  )
}

/** Props of {@link PanelToolbar}. {@link PanelToolbar} 的 props。 */
export interface PanelToolbarProps {
  /** How many content groups the read carried. 读取携带的内容组数量。 */
  readonly count: number
  /** The calendar's shape (list or week). 日历的形态（列表或周）。 */
  readonly mode: 'list' | 'week'
  /** Switch the calendar's shape. 切换日历形态。 */
  readonly onMode: (mode: 'list' | 'week') => void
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
export function PanelToolbar({ count, mode, onMode, notice, onNew, t }: PanelToolbarProps) {
  return (
    <div className="pz-actions">
      <span className="pz-badge">{t('countLabel', { count })}</span>
      <span className="pz-mode" role="group" aria-label={t('modeWeek')}>
        <button type="button" className={mode === 'list' ? 'pz-mode-btn pz-mode-active' : 'pz-mode-btn'}
          aria-pressed={mode === 'list'} onClick={() => { onMode('list') }}>{t('modeList')}</button>
        <button type="button" className={mode === 'week' ? 'pz-mode-btn pz-mode-active' : 'pz-mode-btn'}
          aria-pressed={mode === 'week'} onClick={() => { onMode('week') }}>{t('modeWeek')}</button>
      </span>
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
    <section className="pz-section" aria-labelledby="pz-channels-title">
      <h3 id="pz-channels-title" className="pz-section-title">{t('channelsTitle')}</h3>
      <p className="pz-section-hint">{t('channelsHint')}</p>
      <ChannelSection channels={channels} quota={quota} busyId={write.busyId} onAction={write.run} t={t} />
      {write.failure === undefined ? null : <p className="pz-error" role="alert">{write.failure}</p>}
    </section>
  )
}
