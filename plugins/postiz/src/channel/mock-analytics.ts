/**
 * mock 渠道的指标面：确定性的假序列（无网络时也能把 N1–N4 的链路走通）。
 * 数值按渠道与天数派生，因此同一请求永远得到同一结果——趋势可断言。
 * The mock channel's analytics face: deterministic fake series (the N1–N4 chain
 * turns over without a network). The values derive from the channel and the day
 * count, so one request always yields one answer — a trend is assertable.
 * @module @veren/postiz/channel/mock-analytics
 */
import { createHash } from 'node:crypto'
import type { MetricSeries } from '../domain/contract.ts'
import { seriesOf } from '../analytics/metrics.ts'

/** 指标序列的起点（固定，让测试的日期稳定）/ the series' start (fixed, so test dates stay stable) */
const SERIES_START_MS = Date.parse('2026-01-01T00:00:00.000Z')

/** 渠道号 → 一个稳定的基数 / channel id → a stable base number */
function baseOf(channelSeed: string, label: string): number {
  const digest = createHash('sha256').update(`${channelSeed}:${label}`, 'utf8').digest()
  return 100 + (digest[0] ?? 0) * 3
}

/**
 * 造一段指标：每天在基数上按固定步长增长（线性的假趋势，读起来像真的但显然可算）。
 * Builds one metric: a fixed daily step over the base (a linear fake trend, plainly
 * computable yet readable).
 */
export function mockAnalytics(token: string, days: number): MetricSeries[] {
  const seed = token.length === 0 ? 'anon' : token
  return ['impressions', 'followers'].map((label) => {
    const base = baseOf(seed, label)
    return seriesOf(label, SERIES_START_MS, days, (index) => base + Math.max(0, index + 1) * 7)
  })
}
