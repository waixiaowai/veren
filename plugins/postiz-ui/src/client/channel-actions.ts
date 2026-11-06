/**
 * The channel section's write state.
 *
 * One channel action at a time: the busy channel is named so only its own four
 * buttons go quiet, and a refusal keeps the gateway's sentence until the next action
 * replaces it. Success needs no message — the channel's own state badge changes when
 * the injected callback re-reads the calendar.
 *
 * 渠道区的写入状态。
 *
 * 同一时刻只做一个渠道动作：忙碌渠道被点名，因此只有它自己的四个按钮变灰；被拒绝时保留网关的句子，
 * 直到下一个动作替换它。成功不需要消息——注入回调重读日历后，渠道自己的状态徽标就会变化。
 *
 * @module @veren/postiz-ui/client/channel-actions
 */

import { useState } from 'react'
import type { PostizTranslate } from './panel-types.ts'
import type { ChannelAction, WriteOutcome } from './types.ts'

/** What the channel section reads and calls. 渠道区读取与调用的内容。 */
export interface ChannelWriteState {
  /** The channel with a write in flight, if any. 正在写入的渠道。 */
  readonly busyId: string | undefined
  /** The last refusal, or `undefined` when the last action was taken. 上次拒绝，或已生效时的 undefined。 */
  readonly failure: string | undefined
  /** Apply one action to one channel. 对一个渠道施加一个动作。 */
  readonly run: (channelId: string, action: ChannelAction) => void
}

/**
 * Build the channel section's write state.
 * @param apply - the injected callback that reaches the gateway.
 * @param t - the bound translator, for the fallback sentence.
 * @returns the busy channel, the last refusal, and the action runner.
 */
export function useChannelActions(
  apply: (channelId: string, action: ChannelAction) => Promise<WriteOutcome>,
  t: PostizTranslate,
): ChannelWriteState {
  const [busyId, setBusyId] = useState<string | undefined>(undefined)
  const [failure, setFailure] = useState<string | undefined>(undefined)
  const run = (channelId: string, action: ChannelAction): void => {
    setBusyId(channelId)
    setFailure(undefined)
    void apply(channelId, action).then(outcome => {
      setBusyId(undefined)
      if (!outcome.ok) setFailure(outcome.message === '' ? t('genericFailure') : outcome.message)
    })
  }
  return { busyId, failure, run }
}
