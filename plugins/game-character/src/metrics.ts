/**
 * Run metrics: the real cost and outcome of one verified run, so a second run of
 * the same kind can be compared on facts instead of memory.
 *
 * Tokens come from the host's `tokenUsage` projection; when the projection is
 * absent they stay unknown (zero here) rather than being invented. Duration comes
 * from the durable run timestamps.
 *
 * 运行指标：一次已验收运行的真实成本与结果，使同类型第二次运行可以按事实比较而不是凭记忆。
 *
 * token 来自宿主 `tokenUsage` 投影；投影缺失时保持未知（此处为零），绝不编造。时长来自持久运行时间戳。
 *
 * @module @veren/game-character/metrics
 */

import type { DataSource } from '@veren/orm'
import { RunMetricSchema, type RunMetricEntity } from './entities.ts'

/** What the runner records after one verdict. 一次裁决后运行器记录的内容。 */
export interface RunMetricInput {
  readonly runId: string
  readonly goalId: string
  readonly goalTitle: string
  readonly owner?: string
  readonly success: boolean
  readonly durationMs: number
  readonly tokens: {
    readonly uncachedInputTokens: number
    readonly outputTokens: number
    readonly cacheReadTokens: number
    readonly cacheWriteTokens: number
  }
  readonly evidenceCount: number
}

/** One public metric row. 一行公开指标。 */
export interface RunMetricRow {
  readonly runId: string
  readonly goalId: string
  readonly goalTitle: string
  readonly owner: string
  readonly success: boolean
  readonly durationMs: number
  readonly tokens: number
  readonly evidenceCount: number
}

/** One group summary for comparing similar runs. 用于比较同型运行的汇总。 */
export interface MetricSummaryRow {
  readonly goalTitle: string
  readonly runs: number
  readonly successes: number
  readonly averageDurationMs: number
  readonly averageTokens: number
}

/** The metrics book over one data source. 建在一个数据源上的指标簿。 */
export class RunMetricBook {
  /** @param source - the data source carrying the metrics table. */
  constructor(readonly source: DataSource, readonly now: () => number = Date.now) {}

  /**
   * Record one verified run; recording the same run twice keeps the first fact.
   * @param input - the metric facts.
   */
  async record(input: RunMetricInput): Promise<void> {
    const repo = this.source.manager.getRepository(RunMetricSchema)
    const existing = await repo.findOneBy({ run_id: input.runId })
    if (existing !== undefined) return
    const row: RunMetricEntity = {
      run_id: input.runId, goal_id: input.goalId, goal_title: input.goalTitle, owner: input.owner ?? '',
      success: input.success ? 1 : 0, duration_ms: Math.max(0, Math.round(input.durationMs)),
      uncached_input_tokens: input.tokens.uncachedInputTokens, output_tokens: input.tokens.outputTokens,
      cache_read_tokens: input.tokens.cacheReadTokens, cache_write_tokens: input.tokens.cacheWriteTokens,
      evidence_count: input.evidenceCount, create_time: this.now(),
    }
    await repo.save(row)
  }

  /** Attribute ownerless rows through a goal-id map; returns how many changed. 用 goal 映射回填无主指标行，返回改动数。 */
  async backfillOwners(owners: ReadonlyMap<string, string>): Promise<number> {
    if (owners.size === 0) return 0
    const repo = this.source.manager.getRepository(RunMetricSchema)
    const rows = await repo.find()
    let changed = 0
    for (const row of rows) {
      if (row.owner !== '') continue
      const owner = owners.get(row.goal_id)
      if (owner === undefined) continue
      await repo.save({ ...row, owner })
      changed++
    }
    return changed
  }

  /** List recorded metrics, newest first, optionally for one owner. 列出已记录指标，新行在前，可按拥有者过滤。 */
  async list(owner?: string, limit = 50): Promise<readonly RunMetricRow[]> {
    const rows = await this.source.manager.getRepository(RunMetricSchema).find()
    return rows.map(toRow)
      .filter(row => owner === undefined || owner === '' || row.owner === owner)
      .sort((left, right) => left.runId.localeCompare(right.runId)).slice(0, limit)
  }

  /** Summarise metrics by goal title for cost/quality comparison, optionally for one owner. 按目标标题汇总指标，可按拥有者过滤。 */
  async summary(owner?: string): Promise<readonly MetricSummaryRow[]> {
    const rows = (await this.source.manager.getRepository(RunMetricSchema).find()).map(toRow)
      .filter(row => owner === undefined || owner === '' || row.owner === owner)
    const groups = new Map<string, RunMetricRow[]>()
    for (const row of rows) {
      groups.set(row.goalTitle, [...(groups.get(row.goalTitle) ?? []), row])
    }
    return [...groups.entries()].map(([goalTitle, items]) => ({
      goalTitle, runs: items.length,
      successes: items.filter(item => item.success).length,
      averageDurationMs: Math.round(items.reduce((sum, item) => sum + item.durationMs, 0) / items.length),
      averageTokens: Math.round(items.reduce((sum, item) => sum + item.tokens, 0) / items.length),
    })).sort((left, right) => left.goalTitle.localeCompare(right.goalTitle))
  }
}

/** Map one metric row onto the public shape. 把指标行映射为公开形状。 */
function toRow(row: RunMetricEntity): RunMetricRow {
  return {
    runId: row.run_id, goalId: row.goal_id, goalTitle: row.goal_title, owner: row.owner,
    success: Number(row.success) === 1,
    durationMs: Number(row.duration_ms),
    tokens: Number(row.uncached_input_tokens) + Number(row.output_tokens)
      + Number(row.cache_read_tokens) + Number(row.cache_write_tokens),
    evidenceCount: Number(row.evidence_count),
  }
}
