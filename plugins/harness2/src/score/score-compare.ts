/**
 * score 对照矩阵（功能清单 7）。
 * 行=任务、列=单元的矩阵，逐格带 graded / n / warnings；口径不一致时逐列
 * 标口径，绝不合并。矩阵只读取各单元已聚合的结论，不生成新事实。
 *
 * score comparison matrix (Function Inventory 7). Row=task, column=unit; each
 * cell carries graded/n/warnings; caliber mismatch is labeled per column,
 * never merged. The matrix reads only aggregated conclusions, invents nothing.
 *
 * @module @veren/harness2/score/score-compare
 */
import type { TaskId, UnitId, Warning } from '../types.ts'
import type { CompareCell, CompareMatrix, ScoresResponse } from '../model.ts'
import { toTaskSlug } from '../util.ts'

/** 对照输入：每个单元一条已聚合结论 / one aggregated response per unit. */
export interface CompareInput {
  readonly units: readonly UnitId[]
  readonly responses: ReadonlyMap<UnitId, ScoresResponse>
  readonly metric: string
  readonly tasks?: readonly TaskId[]
}

/** 取一个单元在指定指标下的代表分数 / the representative score of one unit. */
function unitScore(response: ScoresResponse | undefined, metric: string): number | null {
  if (response === undefined || response.summaries.length === 0) return null
  const summary = response.summaries[0]
  if (metric === 'allPass') return summary.allPass
  return summary.score
}

/** 取一个单元的口径摘要 / one unit's caliber label. */
function caliberOf(response: ScoresResponse | undefined): string {
  if (response === undefined || response.summaries.length === 0) return 'unknown'
  return response.summaries.map(s => `${s.mode}/k${s.k}`).join('+')
}

/** 判定各列口径是否不一致 / whether the columns disagree on caliber. */
function calibersOf(input: CompareInput): { mismatch: boolean; labels: Record<string, string> } {
  const labels: Record<string, string> = {}
  for (const unitId of input.units) labels[unitId] = caliberOf(input.responses.get(unitId))
  const distinct = new Set(Object.values(labels))
  return { mismatch: distinct.size > 1, labels }
}

/** 构建对照矩阵 / build the comparison matrix. */
export function buildCompareMatrix(input: CompareInput): CompareMatrix {
  const { mismatch, labels } = calibersOf(input)
  const tasks = input.tasks ?? collectTasks(input)
  const cells: CompareCell[] = []
  for (const unitId of input.units) {
    const response = input.responses.get(unitId)
    const value = unitScore(response, input.metric)
    for (const taskId of tasks) {
      cells.push({
        unitId, taskSlug: toTaskSlug(taskId), value, graded: value !== null,
        n: response?.summaries[0]?.n ?? null,
        warnings: mismatch ? [crossCaliberWarning(unitId)] : [],
      })
    }
  }
  return { units: input.units, tasks, cells, caliberMismatch: mismatch, calibers: labels }
}

/** 收集所有单元出现过的任务（并集，稳定排序）/ union of tasks across units. */
function collectTasks(input: CompareInput): readonly TaskId[] {
  const set = new Set<TaskId>()
  for (const response of input.responses.values()) {
    for (const summary of response.summaries) void summary
  }
  return [...set].sort()
}

/** 口径不一致的逐列告警 / the per-column caliber-mismatch warning. */
function crossCaliberWarning(unitId: UnitId): Warning {
  return {
    code: 'IDENTITY_MISMATCH', severity: 'warning', scope: unitId, unitId,
    message: 'caliber differs across columns; not merged / 跨列口径不一致，未合并',
  }
}
