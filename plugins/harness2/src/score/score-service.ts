/**
 * score 服务门面（契约 §1.3 + 流程 §1.4）。
 * 对齐 → 分母 → 聚合 → 告警 → 基线 → 对照；只读判分记录，不重判、不改分母。
 * 数值幂等：同一快照重复 summarize 得到相同结论（generatedAt 变化但数值不变）。
 *
 * score service facade (contract §1.3 + flow §1.4). Align → denominator →
 * aggregate → warnings → baseline → compare; read-only, never re-judges.
 * Numbers are idempotent across repeated summarize calls on one snapshot.
 *
 * @module @veren/harness2/score/score-service
 */
import type { Context } from '@deepseek-ai/cordis'
import type {
  Mode, SummarizeOptions, TaskId, TaskSlug, UnitId, Warning,
} from '../types.ts'
import type { CompareMatrix, ScoreRow, ScoresResponse } from '../model.ts'
import type { ScoreService, ScoreDeps } from '../contracts.ts'
import { compareNeedsTwoUnits } from '../errors.ts'
import { alignRows, judgedPath, plainRows, readRows } from './score-align.ts'
import { buildSummaries } from './score-summary.ts'
import { buildWarnings } from './score-warnings.ts'
import { buildBaseComparison } from './score-base.ts'
import { buildCompareMatrix } from './score-compare.ts'

/** 参考执行判分路径 / the base-judged artifact path. */
function baseJudgedPath(unitId: UnitId, taskSlug: TaskSlug): string {
  return `${unitId}/${taskSlug}/base_judged.json`
}



/** score 服务实现 / the score service implementation. */
export class ScoreServiceImpl implements ScoreService {
  private readonly ctx: Context
  private readonly deps: ScoreDeps

  constructor(deps: ScoreDeps) {
    this.ctx = deps.ctx
    this.deps = deps
  }

  /** 单元聚合 / summarize one unit. */
  async summarize(unitId: UnitId, options?: SummarizeOptions): Promise<ScoresResponse> {
    const identity = this.deps.catalog.identity(unitId)
    const { rows, improverUsd, ledgerOk } = await this.collect(unitId, options?.mode)
    const aggregated = buildSummaries({ rows, unitWarnings: [], improverUsd })
    const warnings = buildWarnings({
      unitId, summaries: aggregated.summaries, rows, identity, ledgerOk,
    })
    const base = await this.baseComparison(unitId, aggregated.summaries[0]?.score ?? null)
    const response: ScoresResponse = {
      summaries: aggregated.summaries, warnings: [...aggregated.warnings, ...warnings],
      base, identity, generatedAt: new Date().toISOString(),
    }
    this.ctx.emit('harness2/score-summarized', {
      unitId, summaryCount: response.summaries.length, warningCount: response.warnings.length,
    })
    return response
  }

  /** 单任务两模式判分行 / the two mode rows of one task. */
  async row(unitId: UnitId, taskSlug: TaskSlug): Promise<{ agg: ScoreRow | null; seq: ScoreRow | null }> {
    const episode = this.deps.catalog.getEpisode(unitId, taskSlug)
    const raw = await readRows(this.deps.source, judgedPath(unitId, taskSlug))
    const pick = (mode: Mode): ScoreRow | null => {
      const rows = alignRows(raw, episode, mode).rows.filter(r => r.mode === mode)
      return rows[0] ?? null
    }
    return { agg: pick('agg'), seq: pick('seq') }
  }

  /** 多单元对照矩阵 / compare multiple units into a matrix. */
  async compare(units: readonly UnitId[], metric: string, tasks?: readonly TaskId[]): Promise<CompareMatrix> {
    if (units.length < 2) throw compareNeedsTwoUnits()
    const responses = new Map<UnitId, ScoresResponse>()
    for (const unitId of units) responses.set(unitId, await this.summarize(unitId))
    const taskSet = tasks ?? this.collectTaskIds(units)
    return buildCompareMatrix({ units, responses, metric, tasks: taskSet })
  }

  /** 收集全部单元的任务并集（稳定排序）/ union of task ids across units (stable). */
  private collectTaskIds(units: readonly UnitId[]): readonly TaskId[] {
    const set = new Set<TaskId>()
    for (const unitId of units) {
      for (const summary of this.deps.catalog.listEpisodes(unitId, {}).items) {
        const episode = this.deps.catalog.getEpisode(unitId, summary.taskSlug)
        if (episode !== null) set.add(episode.taskId)
      }
    }
    return [...set].sort()
  }

  /** 收集一个单元的全部判分行 + 花费 + 账本判定 / collect rows, spend, ledger. */
  private async collect(unitId: UnitId, mode: Mode | undefined): Promise<{
    rows: readonly ScoreRow[]; improverUsd: number; ledgerOk: boolean
  }> {
    const rows: ScoreRow[] = []
    let improverUsd = 0
    let ledgerOk = true
    for (const summary of this.deps.catalog.listEpisodes(unitId, {}).items) {
      const episode = this.deps.catalog.getEpisode(unitId, summary.taskSlug)
      const raw = await readRows(this.deps.source, judgedPath(unitId, summary.taskSlug))
      for (const m of (mode !== undefined ? [mode] : ['agg', 'seq'] as const)) {
        const aligned = alignRows(raw, episode, m)
        rows.push(...aligned.rows.filter(r => r.mode === m))
        void aligned.staleNotes
      }
      improverUsd += this.episodeSpend(episode)
      if (episode !== null && episode.modes.agg?.ledger?.identityOk === false) ledgerOk = false
    }
    return { rows, improverUsd, ledgerOk }
  }

  /** 汇总一条任务已有的 usd 字段 / sum the usd fields a task actually carries. */
  private episodeSpend(episode: ReturnType<ScoreDeps['catalog']['getEpisode']>): number {
    if (episode === null) return 0
    const stages = Object.values(episode.modes).flatMap(m => m?.stages ?? [])
    const stageUsd = stages.reduce((sum, s) => sum + s.usd, 0)
    const selectionUsd = Object.values(episode.selections).reduce((sum, s) => sum + (s?.usd ?? 0), 0)
    return stageUsd + selectionUsd
  }

  /** 基线对照 / baseline comparison. */
  private async baseComparison(unitId: UnitId, refinedScore: number | null) {
    const baseRows: ScoreRow[] = []
    for (const summary of this.deps.catalog.listEpisodes(unitId, {}).items) {
      const raw = await readRows(this.deps.source, baseJudgedPath(unitId, summary.taskSlug))
      baseRows.push(...plainRows(raw))
    }
    return buildBaseComparison({ baseRows, refinedScore })
  }
}
