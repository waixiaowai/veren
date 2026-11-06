/**
 * score 判分行对齐（功能清单 1）。
 * 判分行按 (taskId, mode, k) 归组，并校验 runId 与 selectedAt 是否与该任务
 * 选择记录一致；不一致的行标 stale（旧判分），不参与聚合，给 JUDGE_UNGRADED。
 *
 * score judged-row alignment (Function Inventory 1). Rows are grouped by
 * (taskId, mode, k) and validated against the selection's runId + selectedAt;
 * a mismatch is a stale "old judgment", excluded from aggregation.
 *
 * @module @veren/harness2/score/score-align
 */
import type { ArtifactSource } from '../artifact-source.ts'
import type { Mode, TaskId, TaskSlug, UnitId } from '../types.ts'
import type { ScoreRow, Selection, TaskEpisode } from '../model.ts'
import { asTaskId, bool, deepCamelize, field, num, str } from '../util.ts'

/** 原始判分行（已 camelize）/ a raw judged row (camelized). */
interface RawRow {
  readonly taskId: string
  readonly mode: Mode
  readonly k: number
  readonly label: string
  readonly runId: string
  readonly chosenIsBase: boolean
  readonly selectedAt: string | null
  readonly nPassed: number | null
  readonly nCriteria: number | null
  readonly allPass: boolean
  readonly metric: string | null
  readonly frac: number | null
  readonly graded: boolean
  readonly error: string | null
}

/** 读一个 JSON 数组产物（camelize 后的行）/ read a JSON-array artifact. */
export async function readRows(source: ArtifactSource, path: string): Promise<readonly RawRow[]> {
  try {
    const parsed = deepCamelize(JSON.parse(await source.readText(path)) as unknown)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(r => typeof r === 'object' && r !== null).map(rawRowFields)
  } catch {
    return []
  }
}

/** 原始行 → ScoreRow / raw row → ScoreRow. */
export function toScoreRow(raw: RawRow, stale = false): ScoreRow {
  return {
    taskId: asTaskId(raw.taskId), mode: raw.mode, k: raw.k, label: raw.label,
    runId: raw.runId, chosenIsBase: raw.chosenIsBase, selectedAt: raw.selectedAt,
    nPassed: raw.nPassed, nCriteria: raw.nCriteria, allPass: raw.allPass,
    metric: raw.metric, frac: raw.frac, graded: raw.graded, error: raw.error, stale,
  }
}

/** 一行是否与选择记录对齐 / whether one row aligns with the selection. */
function aligns(raw: RawRow, selection: Selection | undefined): boolean {
  if (selection === undefined) return false
  if (selection.chosenRunId !== '' && raw.runId !== selection.chosenRunId) return false
  if (selection.selectedAt !== null && raw.selectedAt !== selection.selectedAt) return false
  return true
}

/** 对齐结果 / alignment result. */
export interface AlignedRows {
  readonly rows: readonly ScoreRow[]
  /** 每个 stale 行一条 JUDGE_UNGRADED 说明 / a note per stale row. */
  readonly staleNotes: readonly string[]
}

/** 不做对齐的行→ScoreRow（参考执行没有选择记录）/ rows without alignment (base runs have no selection). */
export function plainRows(rawRows: readonly RawRow[]): readonly ScoreRow[] {
  return rawRows.map(raw => toScoreRow(raw))
}

/** 对齐一个任务的判分行 / align one task's judged rows. */
export function alignRows(
  rawRows: readonly RawRow[], episode: TaskEpisode | null, mode: Mode,
): AlignedRows {
  const selection = episode?.selections[mode]
  const rows: ScoreRow[] = []
  const staleNotes: string[] = []
  for (const raw of rawRows) {
    const stale = !aligns(raw, selection)
    rows.push(toScoreRow(raw, stale))
    if (stale) staleNotes.push(`stale judgment excluded / 旧判分不计入分母: ${raw.taskId}/${raw.label}`)
  }
  return { rows, staleNotes }
}

/** 原始行字段提取（结构化，避免 any）/ typed extraction of one raw row. */
export function rawRowFields(value: unknown): RawRow {
  const o = (typeof value === 'object' && value !== null) ? value as Record<string, unknown> : {}
  const raw = field(o, 'raw')
  return {
    taskId: str(o, 'taskId'), mode: (str(o, 'mode', 'agg') === 'seq' ? 'seq' : 'agg') as Mode,
    k: num(o, 'k'), label: str(o, 'label'), runId: str(o, 'runId'),
    chosenIsBase: bool(o, 'chosenIsBase'),
    selectedAt: typeof field(o, 'selectedAt') === 'string' ? str(o, 'selectedAt') : null,
    nPassed: typeof field(o, 'nPassed') === 'number' ? num(o, 'nPassed') : null,
    nCriteria: typeof field(o, 'nCriteria') === 'number' ? num(o, 'nCriteria') : null,
    allPass: bool(o, 'allPass'),
    metric: typeof field(raw, 'metric') === 'string' ? str(raw, 'metric') : null,
    frac: typeof field(o, 'frac') === 'number' ? num(o, 'frac') : null,
    graded: bool(o, 'graded'),
    error: typeof field(o, 'error') === 'string' ? str(o, 'error') : null,
  }
}

/** 路径：`unit/task/judged.json` / the judged.json path of one task. */
export function judgedPath(unitId: UnitId, taskSlug: TaskSlug): string {
  return `${unitId}/${taskSlug}/judged.json`
}

/** 分组键 (taskId, mode, k) / the group key. */
export function groupKey(row: ScoreRow): string {
  return `${row.taskId}/${row.mode}/${row.k}`
}

export type { RawRow }
export type { TaskId }
