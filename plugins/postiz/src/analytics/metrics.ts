/**
 * 指标形状与计算（analytics.md §3）：序列点、环比变化率、范围夹取。
 * 指标只读——它们从不回写发布库，也不改变任何内容状态。
 * The metric shapes and math (analytics.md §3): series points, the period-over-
 * period change and the range clamp. Metrics are read-only — they never write
 * back to the publishing store and never change a content state.
 * @module @veren/postiz/analytics/metrics
 */
import type { MetricSeries } from '../domain/contract.ts'

/** 允许查询的天数范围 / the allowed day range */
export const MIN_DAYS = 1
export const MAX_DAYS = 90

/** 把请求天数夹进 1..90 / clamps the requested days into 1..90 */
export function clampDays(days: number | undefined): number {
  if (days === undefined || !Number.isFinite(days)) return 7
  return Math.min(MAX_DAYS, Math.max(MIN_DAYS, Math.trunc(days)))
}

/**
 * 由两组累计值算环比变化率：前一期为 0 时返回 0（无法计算就不假装）。
 * The period-over-period change from two totals: a zero previous period answers 0
 * (an uncomputable rate is never faked).
 */
export function percentageChange(previous: number, current: number): number {
  if (previous === 0) return 0
  return Math.round(((current - previous) / previous) * 1000) / 10
}

/** 一天的日期（UTC，YYYY-MM-DD）/ one day's date (UTC, YYYY-MM-DD) */
export function dayOf(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

/**
 * 生成一段连续日期的序列（缺数据的日子补 0，不是跳过——跳过会让趋势撒谎）。
 * Builds a continuous series (a day without data is a zero, not a gap — a gap
 * would make the trend lie).
 */
export function seriesOf(label: string, startMs: number, days: number, valueOf: (dayIndex: number) => number): MetricSeries {
  const points = Array.from({ length: days }, (_, index) => ({
    date: dayOf(startMs + index * 86_400_000),
    total: String(valueOf(index)),
  }))
  const previous = valueOf(-1)
  const current = valueOf(days - 1)
  return { label, points, percentageChange: percentageChange(previous, current) }
}

/** 序列总点数的上限（防止一次请求生成过多数据）/ the total-point cap (one request never mints unbounded data) */
export function pointsWithinLimit(series: readonly MetricSeries[], maxPoints = MAX_DAYS * 4): boolean {
  return series.reduce((total, entry) => total + entry.points.length, 0) <= maxPoints
}
