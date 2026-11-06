/**
 * 指标统计服务（analytics.md §2–§4）：渠道序列、令牌过期先续期、取不到就降级空态。
 *
 * 三条规则原样落地：指标只按需读取（不缓存、不归档）、取不到不等于发布失败（返回空并记日志）、
 * 指标缺失不阻塞界面（空数组由界面渲染空态）。
 * The analytics service (analytics.md §2–§4): the channel series, a renewal first
 * when the token is near expiry, and an empty answer when the fetch cannot
 * happen. Three rules land as written: metrics are read on demand (no cache, no
 * archive), a failed fetch is not a publish failure (an empty answer plus a log),
 * and a missing metric never blocks the screen (the empty array becomes the empty
 * state).
 * @module @veren/postiz/analytics/service
 */
import { DomainError } from '../domain/errors.ts'
import type { MetricSeries, ChannelContext } from '../domain/contract.ts'
import type { IntegrationRow } from '../store/rows.ts'
import type { PublishingStorage } from '../store/store.ts'
import type { ChannelRegistry } from '../channel/registry.ts'
import { clampDays } from './metrics.ts'

/** 指标服务依赖 / the analytics service's faces */
export interface AnalyticsFaces {
  readonly store: PublishingStorage
  readonly registry: ChannelRegistry
  readonly nowMs: () => number
  /** 令牌续期（投递时刷新同一份实现；被拒即转"需重连"）/ the token renewal (the same implementation as the delivery-time refresh; a refusal becomes "reconnect needed") */
  readonly refresh: (integration: IntegrationRow) => Promise<{ readonly integration: IntegrationRow, readonly retryable: boolean }>
  readonly logger: { warn: (message: string) => void }
}

/** 一次渠道指标查询 / one channel analytics query */
export interface ChannelAnalyticsQuery {
  readonly organizationId: string
  readonly channelId: string
  readonly days?: number
}

/** 查询结果：序列 + 是否发生了续期 / the answer: the series plus whether a renewal happened */
export interface ChannelAnalyticsAnswer {
  readonly series: readonly MetricSeries[]
  readonly renewed: boolean
  readonly days: number
}

/** 续期窗口：剩余寿命不足 5 分钟就先续 / the renewal window: renew when under five minutes remain */
const RENEW_WINDOW_MS = 5 * 60_000

/**
 * 取一个渠道的指标。渠道不存在 = 404；渠道没有指标能力、或平台取不到，
 * 都返回空序列（并记日志），绝不把"没有指标"说成"发布失败"。
 * Reads one channel's metrics. An unknown channel is a 404; a channel without the
 * analytics capability, or a failed fetch, answers an empty series (and a log) —
 * a missing metric is never reported as a publish failure.
 */
export async function channelAnalytics(faces: AnalyticsFaces, query: ChannelAnalyticsQuery): Promise<ChannelAnalyticsAnswer> {
  const days = clampDays(query.days)
  const channel = faces.store.integrations().find((row) => row.id === query.channelId
    && row.organizationId === query.organizationId && row.deletedAt === undefined)
  if (channel === undefined) throw new DomainError('CHANNEL_NOT_FOUND', { message: '找不到该渠道' })
  const adapter = faces.registry.adapterOf(channel.providerIdentifier)
  if (adapter?.analytics === undefined) return { series: [], renewed: false, days }
  const ready = await ensureFreshToken(faces, channel)
  if (ready === undefined) return { series: [], renewed: true, days }
  try {
    const series = await adapter.analytics(ready.token, days, contextOf(ready))
    return { series, renewed: ready.renewed, days }
  } catch (error: unknown) {
    faces.logger.warn(`postiz: the analytics fetch failed for ${channel.id}: ${error instanceof Error ? error.message : String(error)}`)
    return { series: [], renewed: ready.renewed, days }
  }
}

/** 续期结果 / the renewal's result */
interface ReadyChannel {
  readonly token: string
  readonly instanceUrl?: string
  readonly renewed: boolean
}

/** 令牌过期先续期；续期被拒返回 undefined（渠道已转"需重连"）/ renews first when the token is near expiry; a refusal answers undefined (the channel already moved to "reconnect needed") */
async function ensureFreshToken(faces: AnalyticsFaces, channel: IntegrationRow): Promise<ReadyChannel | undefined> {
  const expiry = channel.tokenExpiration === undefined ? undefined : Date.parse(channel.tokenExpiration)
  if (expiry === undefined || !Number.isFinite(expiry) || expiry - faces.nowMs() > RENEW_WINDOW_MS) {
    return { token: channel.token, renewed: false, ...(channel.instanceUrl === undefined ? {} : { instanceUrl: channel.instanceUrl }) }
  }
  const refreshed = await faces.refresh(channel)
  if (!refreshed.retryable) return undefined
  const next = refreshed.integration
  return { token: next.token, renewed: true, ...(next.instanceUrl === undefined ? {} : { instanceUrl: next.instanceUrl }) }
}

/** 适配器上下文 / the adapter context */
function contextOf(ready: ReadyChannel): ChannelContext {
  return ready.instanceUrl === undefined ? {} : { instanceUrl: ready.instanceUrl }
}
