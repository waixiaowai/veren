/**
 * The channel section: what is connected, what state it is in, and what may be done
 * to it.
 *
 * A channel is a first-class thing in this application — a content group cannot be
 * published without one — so the page shows the whole roster, the plan's quota, and
 * the four governance actions of one channel in one place. The buttons are not
 * filtered by state: the gateway owns which transition is legal and answers with its
 * own sentence when one is refused, and a hidden button would make a refused
 * transition look like a missing feature.
 *
 * 渠道区：接了什么、处于什么状态、可以做什么。
 *
 * 在这个应用里渠道是一等对象——没有渠道就无法发布内容组——因此页面在一处展示完整名册、本档配额，
 * 以及一个渠道的四个治理动作。按钮不按状态过滤：合法转换由网关裁决，被拒绝时它给出自己的句子；而藏起
 * 一个按钮会让被拒绝的转换看起来像缺失的功能。
 *
 * @module @veren/postiz-ui/client/channels
 */

import { Button, StateDot } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PostizPanelKey } from './locales.ts'
import { channelDot, channelStateKey } from './marks.ts'
import type { PostizTranslate } from './panel-types.ts'
import { formatPostingTime } from './time.ts'
import type { ChannelAction, ChannelView, QuotaView } from './types.ts'

/** Props of {@link ChannelSection}. {@link ChannelSection} 的 props。 */
export interface ChannelSectionProps {
  /** The channels of the same read. 同一次读取的渠道。 */
  readonly channels: readonly ChannelView[]
  /** The plan's quota, when the read carried one. 本档配额。 */
  readonly quota: QuotaView | undefined
  /** The channel with a write in flight, if any. 正在写入的渠道。 */
  readonly busyId: string | undefined
  /** Apply one action to one channel. 对一个渠道施加一个动作。 */
  readonly onAction: (channelId: string, action: ChannelAction) => void
  /** The bound translator. 绑定的翻译函数。 */
  readonly t: PostizTranslate
}

/** The four governance actions, in the order the column shows them. 四个治理动作及其列内顺序。 */
const CHANNEL_ACTIONS: readonly { readonly action: ChannelAction, readonly label: PostizPanelKey, readonly hint: PostizPanelKey }[] = [
  { action: 'disable', label: 'channelActionDisable', hint: 'channelActionDisableHint' },
  { action: 'enable', label: 'channelActionEnable', hint: 'channelActionEnableHint' },
  { action: 'disconnect', label: 'channelActionDisconnect', hint: 'channelActionDisconnectHint' },
  { action: 'reconnect', label: 'channelActionReconnect', hint: 'channelActionReconnectHint' },
]

/** Props of one channel card. 单个渠道卡片的 props。 */
interface ChannelCardProps {
  readonly channel: ChannelView
  readonly busy: boolean
  readonly onAction: ChannelSectionProps['onAction']
  readonly t: PostizTranslate
}

/**
 * Render one channel's posting times.
 * @param props - the stored minutes and the translator.
 * @returns the reading, or the "not set" line.
 */
function PostingTimes({ times, t }: { readonly times: readonly number[], readonly t: PostizTranslate }) {
  if (times.length === 0) return <p className="pz-note">{t('channelPostingTimesNone')}</p>
  return <p className="pz-note">{t('channelPostingTimes', { times: times.map(formatPostingTime).join(', ') })}</p>
}

/**
 * Render one channel with its state and its four actions.
 * @param props - the channel, its busy flag, the action callback, and the translator.
 * @returns the channel card.
 */
function ChannelCard({ channel, busy, onAction, t }: ChannelCardProps) {
  return (
    <li className="pz-channel-card">
      <span className="pz-channel-head">
        <span className="pz-channel-name">{channel.name}</span>
        <span className="pz-badge" data-state={channel.state}><StateDot state={channelDot(channel.state)} />{t(channelStateKey(channel.state))}</span>
      </span>
      <p className="pz-note">{t('channelProvider', { provider: channel.provider })}</p>
      <PostingTimes times={channel.postingTimes} t={t} />
      <div className="pz-actions">
        {CHANNEL_ACTIONS.map(entry => (
          <Button key={entry.action} variant="ghost" disabled={busy}
            onClick={() => { onAction(channel.id, entry.action) }}>{t(entry.label)}</Button>
        ))}
      </div>
    </li>
  )
}

/**
 * Render the channel roster with the plan's quota.
 * @param props - the channels, the quota, and the action callback.
 * @returns the channel section.
 */
export function ChannelSection(props: ChannelSectionProps) {
  const { channels, quota, busyId, onAction, t } = props
  const quotaText = quota === undefined ? '' : t('channelsQuota', { used: quota.used, limit: quota.limit })
  return (
    <section className="pz-channels" aria-label={t('channelsTitle')}>
      <div className="pz-channel-head">
        <h3 className="pz-channel-name">{t('channelsTitle')}</h3>
        <span className="pz-badge">{quotaText}</span>
      </div>
      {channels.length === 0 ? <p className="pz-note">{t('channelsEmpty')}</p> : null}
      <ul className="pz-list">
        {channels.map(channel => (
          <ChannelCard key={channel.id} channel={channel} busy={busyId === channel.id} onAction={onAction} t={t} />
        ))}
      </ul>
    </section>
  )
}
