/**
 * The host bridge: turn the host's per-session token usage into per-person economy
 * usage rows.
 *
 * The host reports cumulative provider usage per session; this bridge reads that
 * projection when a model response is committed and asks the storage side to
 * record the increment. It only reports for sessions a page bound to a person —
 * a session nobody bound is not attributed to a guessed owner.
 *
 * 宿主桥：把宿主的按会话 token 用量变成按人的经济用量行。
 *
 * 宿主按会话报告累计提供方用量；本桥在一条模型回复提交时读该投影，并请存储侧记录增量。它只为页面绑定过主体的
 * 会话上报——没有绑定的会话不会归给猜测的所有者。
 *
 * @module @veren/economy/session-bridge
 */

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-projection'
import type {} from '@deepseek-ai/dsh-token-meter/client'
import type { Session, SessionEvent } from '@deepseek-ai/dsh-session'
import { isUsageEmpty, usageFromHost, type ModelUsage } from '@veren/economy-domain'
import type { EconomyRuntime } from './runtime.ts'
import { recordSessionUsage } from './session-usage.ts'

/** Whether a projection value carries the four host buckets. 一个投影值是否携带宿主四个桶。 */
function isTokenUsage(value: unknown): value is ModelUsage {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Readonly<Record<string, unknown>>
  return ['uncachedInputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens']
    .every(key => typeof record[key] === 'number' && Number.isSafeInteger(record[key]))
}

/**
 * Read the host projection's token usage out of one snapshot value.
 * @param value - the projection value, whose shape this module validates.
 * @returns the aggregate, or `undefined` when the projection is absent.
 */
export function tokenUsageOf(value: unknown): ModelUsage | undefined {
  if (!isTokenUsage(value)) return undefined
  return usageFromHost(value)
}

/**
 * Attribute one committed model response to its bound session's person.
 *
 * A session without a binding, or a projection without the four buckets, records
 * nothing: the bridge never invents an owner and never turns an unreadable
 * projection into a zero cost.
 * @param runtime - the activated runtime.
 * @param sessionId - the host session id.
 * @param projectionValue - the host's `tokenUsage` projection value, unvalidated.
 * @returns true when one usage row was written.
 */
export async function attributeSessionUsage(
  runtime: EconomyRuntime, sessionId: string, projectionValue: unknown,
): Promise<boolean> {
  const usage = tokenUsageOf(projectionValue)
  if (usage === undefined) return false
  const recorded = await recordSessionUsage(runtime, {
    sessionId, cumulative: usage, reported: !isUsageEmpty(usage),
  })
  return recorded !== undefined
}

/**
 * Mount the bridge on the host's session projection service.
 *
 * `sessionProjections` is optional: a host without it still runs the economy and
 * pages simply record usage manually. The event subscription lives on the
 * injected context's fiber, so unloading the plugin unsubscribes.
 * @param ctx - the plugin context.
 * @param runtimeOf - reads the activated runtime.
 */
export function mountSessionUsageBridge(ctx: Context, runtimeOf: () => EconomyRuntime): void {
  let warned = false
  ctx.inject(['sessionProjections'], injected => {
    injected.effect(() => injected.on('session/event', (session: Session, event: SessionEvent) => {
      if (event.type !== 'assistant/message') return
      const projection = injected.sessionProjections.snapshot(session).values['tokenUsage']
      void attributeSessionUsage(runtimeOf(), session.id, projection).catch((error: unknown) => {
        if (warned) return
        warned = true
        process.stderr.write(`economy: session usage attribution failed: ${error instanceof Error ? error.message : String(error)}\n`)
      })
    }), 'economy:session-usage')
  })
}
