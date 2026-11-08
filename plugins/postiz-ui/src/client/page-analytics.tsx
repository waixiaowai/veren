/**
 * 指标页（analytics 档，面板内）：渠道与天数选择、按日序列与环比。
 * 空序列如实呈现为空态（渠道不支持或平台取不到数），不是发布失败。
 * The metrics page (the analytics archetype, inside the panel): the channel and
 * day-range selectors, the daily series and its change. An empty series renders as
 * an empty state (no support, or the platform is unreachable) — never a publish
 * failure.
 * @module @veren/postiz-ui/client/page-analytics
 */
import { useCallback, useEffect, useState } from 'react'
import { readAnalytics } from './api-extra.ts'
import type { AnalyticsAnswer, MetricSeriesView } from './types-extra.ts'
import type { ChannelView } from './types.ts'
import type { PostizTranslate } from './panel-types.ts'
import { ANALYTICS_RANGES, type PanelViewState } from './view-state.ts'
import { SkeletonCards } from './skeleton.tsx'
import { localClockOf } from './time-local.ts'

/** Props of {@link AnalyticsPage}. {@link AnalyticsPage} 的 props。 */
export interface AnalyticsPageProps {
  readonly t: PostizTranslate
  readonly fetchImpl: typeof fetch
  readonly channels: readonly ChannelView[]
  readonly state: PanelViewState
  readonly onFilter: (patch: Partial<Pick<PanelViewState, 'channel' | 'range'>>) => void
}

/** 一页指标 / the analytics page */
export function AnalyticsPage({ t, fetchImpl, channels, state, onFilter }: AnalyticsPageProps) {
  const channelId = state.channel.length > 0 ? state.channel : (channels[0]?.id ?? '')
  const answer = useSeries(fetchImpl, channelId, state.range, t)
  if (channels.length === 0) return <p className="pz-note">{t('analyticsNoChannels')}</p>
  return (
    <div className="pz-page-body">
      <p className="pz-section-hint">{t('analyticsHint')}</p>
      <Selectors t={t} channels={channels} channelId={channelId} range={state.range} onFilter={onFilter} />
      {answer.loading ? <SkeletonCards cards={2} /> : null}
      {answer.error === undefined ? null : <p className="pz-error" role="alert">{answer.error}</p>}
      {answer.answer === undefined || answer.answer.series.length === 0
        ? (answer.loading || answer.error !== undefined ? null : <AnalyticsEmpty t={t} />)
        : <>
          <KpiRow t={t} answer={answer.answer} days={state.range} />
          {answer.loadedAt === undefined ? null : (
            <p className="pz-note pz-analytics-updated">{t('analyticsUpdatedAt', { time: localClockOf(answer.loadedAt) })}</p>
          )}
        </>}
    </div>
  )
}

/** 渠道与天数选择器 / the channel and day-range selectors */
function Selectors({ t, channels, channelId, range, onFilter }: {
  readonly t: PostizTranslate
  readonly channels: readonly ChannelView[]
  readonly channelId: string
  readonly range: number
  readonly onFilter: AnalyticsPageProps['onFilter']
}) {
  return (
    <div className="pz-actions">
      <label className="pz-note">{t('analyticsChannel')}
        <select className="pz-input" value={channelId} onChange={(event) => { onFilter({ channel: event.target.value }) }}>
          {channels.map((channel) => <option key={channel.id} value={channel.id}>{channel.name}</option>)}
        </select>
      </label>
      <label className="pz-note">{t('analyticsRange')}
        <select className="pz-input" value={String(range)} onChange={(event) => { onFilter({ range: Number(event.target.value) }) }}>
          {ANALYTICS_RANGES.map((days) => <option key={days} value={String(days)}>{String(days)}</option>)}
        </select>
      </label>
    </div>
  )
}

/** 空序列的空态：说清"这不是失败、以及为什么可能没有数" / the empty-series state: say this is not a failure and why numbers may be missing */
function AnalyticsEmpty({ t }: { readonly t: PostizTranslate }) {
  return (
    <div className="pz-state pz-empty-compact">
      <h3 className="pz-state-title">{t('analyticsEmptyTitle')}</h3>
      <p className="pz-state-body">{t('analyticsEmpty')}</p>
      <p className="pz-state-body pz-empty-steps">{t('analyticsEmptySteps')}</p>
    </div>
  )
}

/** 一条序列的最新值与环比（KPI 卡用）/ one series' latest value and change (for the KPI cards) */
function latestOf(series: MetricSeriesView): string {
  const last = series.points.at(-1)
  return last === undefined ? '—' : last.total
}

/** 环比的方向符号（不只靠颜色）/ the change's direction sign (colour is never the only carrier) */
function arrowOf(change: number): string {
  if (change > 0) return '↑'
  if (change < 0) return '↓'
  return '→'
}

/** KPI 行：每个指标一张卡，数字 tabular，环比带方向符号，趋势用真折线（SVG）/
 * the KPI row: one card per metric, tabular numerals, the change carries its
 * direction, and the trend is a real line drawn in SVG */
function KpiRow({ t, answer, days }: { readonly t: PostizTranslate, readonly answer: AnalyticsAnswer, readonly days: number }) {
  return (
    <div className="pz-kpis">
      {answer.series.map((series) => (
        <div key={series.label} className="pz-kpi">
          <span className="pz-kpi-label">{series.label}</span>
          <span className="pz-kpi-value">{latestOf(series)}</span>
          <span className="pz-kpi-delta" data-down={series.percentageChange < 0} data-flat={series.percentageChange === 0}>
            <span className="pz-kpi-arrow" aria-hidden="true">{arrowOf(series.percentageChange)}</span>
            {String(Math.abs(series.percentageChange))}% {t('analyticsVersus', { days: String(days) })}
          </span>
          <SparkLine points={series.points.map((point) => Number(point.total))} label={series.label} />
        </div>
      ))}
    </div>
  )
}

/** 真折线：把序列归一到 0..100 的坐标，画一条折线 + 末点；空/单点序列也不崩 /
 * a real line: normalises the series into 0..100 coordinates, draws the polyline and
 * the last point; an empty or single-point series must not break */
function SparkLine({ points, label }: { readonly points: readonly number[], readonly label: string }) {
  const values = points.filter((value) => Number.isFinite(value))
  if (values.length === 0) return <span className="pz-spark-empty" aria-hidden="true" />
  const max = Math.max(...values, 1)
  const min = Math.min(...values, 0)
  const span = max - min === 0 ? 1 : max - min
  const step = values.length === 1 ? 0 : 100 / (values.length - 1)
  const coords = values.map((value, index) => `${(index * step).toFixed(2)},${(28 - ((value - min) / span) * 24).toFixed(2)}`)
  const last = coords.at(-1)?.split(',') ?? ['100', '4']
  return (
    <svg className="pz-spark" viewBox="0 0 100 32" preserveAspectRatio="none" role="img" aria-label={label}>
      <polyline className="pz-spark-line" points={coords.join(' ')} />
      <circle className="pz-spark-dot" cx={last[0]} cy={last[1]} r="1.6" />
    </svg>
  )
}

/** 序列读取的状态（渠道或范围一变就重读）/ the series read state (re-read when the channel or the range moves) */
function useSeries(fetchImpl: typeof fetch, channelId: string, range: number, t: PostizTranslate) {
  const [answer, setAnswer] = useState<AnalyticsAnswer | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)
  const [loading, setLoading] = useState(false)
  const [loadedAt, setLoadedAt] = useState<string | undefined>(undefined)
  const load = useCallback(async () => {
    if (channelId.length === 0) return
    setLoading(true)
    setError(undefined)
    const result = await readAnalytics(fetchImpl, channelId, range)
    setLoading(false)
    if (result.ok) {
      setAnswer(result.value)
      setLoadedAt(new Date().toISOString())
    }
    /** 网络层失败给可读的一句话，其余保留网关原句 / a network failure gets a readable sentence; otherwise the gateway's own sentence stays */
    else setError(result.error.code === 'NETWORK' ? t('loadFailed') : (result.error.message.length > 0 ? result.error.message : result.error.code))
  }, [fetchImpl, channelId, range, t])
  useEffect(() => { void load() }, [load])
  return { answer, error, loading, loadedAt }
}
