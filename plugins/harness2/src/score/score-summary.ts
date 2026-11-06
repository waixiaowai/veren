/**
 * score 分母口径、聚合与花费（功能清单 2/3/4）。
 * 只把 graded=true 的行计入分母；graded=false 单列 nUngraded，绝不当 0 分；
 * 分母为 0 → SCORE_NO_GRADED。每 (mode,k) 一条结论；金额只聚合已有字段。
 *
 * score denominator, aggregation and spend (Function Inventory 2/3/4).
 * Only graded=true rows enter the denominator; graded=false is listed as
 * nUngraded, never scored as 0; an empty denominator yields SCORE_NO_GRADED.
 * One summary per (mode,k); only fields actually present are summed.
 *
 * @module @veren/harness2/score/score-summary
 */
import type { Mode, Warning } from '../types.ts'
import type { ScoreRow, ScoreSummary } from '../model.ts'
import { round2, mean } from '../util.ts'

/** 聚合输入 / aggregation input. */
export interface SummaryInput {
  readonly rows: readonly ScoreRow[]
  readonly unitWarnings: readonly Warning[]
  /** improver 侧花费（由 catalog 已存在的 usd 字段汇总）/ improver spend from catalog usd fields. */
  readonly improverUsd: number
}

/** 聚合结果 / aggregation result. */
export interface SummaryResult {
  readonly summaries: readonly ScoreSummary[]
  readonly warnings: readonly Warning[]
}

/** 采纳来源分类（标签前缀 + 模式）/ adoption source class (label prefix + mode). */
function sourceClass(row: ScoreRow): 'final' | 'candidate' | 'base' {
  if (row.chosenIsBase || /^base\d+$/.test(row.label)) return 'base'
  if (/^(agg|c)\d+$/.test(row.label)) return 'final'
  return 'candidate'
}

/** 一组行 → 一条 ScoreSummary / one group of rows → one ScoreSummary. */
function summarizeGroup(rows: readonly ScoreRow[], improverUsd: number): ScoreSummary {
  const good = rows.filter(r => r.graded && !r.stale && r.frac !== null)
  const ungraded = rows.filter(r => !r.graded || r.stale)
  const fracs = good.map(r => r.frac as number)
  const meanFrac = mean(fracs)
  const score = meanFrac === null ? null : round2(100 * meanFrac)
  const allPassRate = mean(good.map(r => (r.allPass ? 1 : 0)))
  const metrics = [...new Set(good.map(r => r.metric).filter((m): m is string => m !== null))]
  return {
    mode: (rows[0]?.mode ?? 'agg') as Mode, k: rows[0]?.k ?? 0,
    n: good.length, nUngraded: ungraded.length, score,
    allPass: allPassRate === null ? null : round2(100 * allPassRate),
    keptBase: good.filter(r => sourceClass(r) === 'base').length,
    choseFinal: good.filter(r => sourceClass(r) === 'final').length,
    choseCandidate: good.filter(r => sourceClass(r) === 'candidate').length,
    fellBack: good.filter(r => r.error !== null).length,
    usd: round2(improverUsd),
    metrics,
  }
}

/** 按 (mode,k) 分组聚合 / group by (mode,k) and aggregate. */
export function buildSummaries(input: SummaryInput): SummaryResult {
  const groups = new Map<string, ScoreRow[]>()
  for (const row of input.rows) {
    const key = `${row.mode}/${row.k}`
    groups.set(key, [...(groups.get(key) ?? []), row])
  }
  const summaries = [...groups.values()]
    .map(rows => summarizeGroup(rows, input.improverUsd))
    .sort((a, b) => a.mode.localeCompare(b.mode) || a.k - b.k)
  const warnings: Warning[] = [...input.unitWarnings]
  if (summaries.length === 0) warnings.push(noGradedWarning('unit'))
  for (const summary of summaries) {
    if (summary.n === 0) warnings.push(noGradedWarning(`${summary.mode}/k${summary.k}`))
  }
  return { summaries, warnings }
}

/** 无已判分任务告警（不显示 0.00%）/ the no-graded-rows warning. */
function noGradedWarning(scope: string): Warning {
  return {
    code: 'SCORE_NO_GRADED', severity: 'blocking', scope,
    message: 'no graded tasks / 无已判分任务（不显示 0.00%，请先运行判分）',
  }
}
