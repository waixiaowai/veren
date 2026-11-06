/**
 * catalog 归一化（功能清单 1 的「归一化」半部）。
 * 把产物原生 snake_case JSON 转成 camelCase 读模型；这是全仓唯一发生
 * snake→camel 转换的地方。缺字段一律标「不可用」（null + 原因），不补猜。
 *
 * catalog normalization (the "normalize" half of Function Inventory 1).
 * Converts native snake_case artifact JSON into the camelCase read model;
 * this is the ONLY place snake→camel happens in the package. Missing fields
 * are marked unavailable (null + reason), never guessed.
 *
 * @module @veren/harness2/catalog/catalog-normalize
 */
import type {
  MarkerState, Mode, RunId, StageLabel, TaskId, TaskSlug, UnitId, Warning,
} from '../types.ts'
import type {
  BaseRun, Experience, Ledger, ModeRecord, Selection, Similarity, Stage, TaskEpisode,
} from '../model.ts'
import {
  asFingerprint, asRunId, asStageLabel, asTaskId, asTaskSlug, bool, deepCamelize,
  deriveStageOutcome, field, num, str, strArray, toTaskSlug,
} from '../util.ts'
import { toEpisodeStatus, deriveMarkerState, markerWarnings, ledgerIdentityOk, budgetDriftWarning } from './catalog-state.ts'

/** 原始对象（已 deepCamelize）/ a raw object (already deepCamelize'd). */
type Obj = Record<string, unknown>

/** 把 unknown 收成 Obj / narrow unknown to an object. */
function obj(value: unknown): Obj {
  return (typeof value === 'object' && value !== null && !Array.isArray(value))
    ? value as Obj : {}
}

/** 数组逐项转 Obj / an array of objects. */
function arr(value: unknown): readonly Obj[] {
  return Array.isArray(value) ? value.map(obj) : []
}

/** 归一化一条参考执行 / normalize one base run. */
function baseRun(raw: unknown, markerState: MarkerState): BaseRun {
  const o = obj(raw)
  return {
    label: asStageLabel(str(o, 'label')), runId: asRunId(str(o, 'runId')),
    runDir: str(o, 'runDir'),
    probeOk: typeof field(o, 'probeOk') === 'boolean' ? bool(o, 'probeOk') : null,
    delivered: typeof field(o, 'delivered') === 'boolean' ? bool(o, 'delivered') : null,
    costUsd: typeof field(o, 'costUsd') === 'number' ? num(o, 'costUsd') : null,
    wallSeconds: typeof field(o, 'wallSeconds') === 'number' ? num(o, 'wallSeconds') : null,
    error: typeof field(o, 'error') === 'string' ? str(o, 'error') : null,
    markerState,
  }
}

/** 归一化一个阶段 / normalize one stage. */
function stage(raw: unknown, finals: readonly string[], adoptedLabel: string | null): Stage {
  const o = obj(raw)
  const fellBack = bool(o, 'fellBack')
  const label = str(o, 'label')
  return {
    label: asStageLabel(label), dim: normalizeDim(str(o, 'dim')),
    outcome: deriveStageOutcome(label, finals, fellBack, adoptedLabel),
    fellBack, keptBase: bool(o, 'keptBase'), executionFailed: bool(o, 'executionFailed'),
    attempts: num(o, 'attempts', 1), usd: num(o, 'usd'), cached: bool(o, 'cached'),
    notes: typeof field(o, 'notes') === 'string' ? str(o, 'notes') : null,
    error: typeof field(o, 'error') === 'string' ? str(o, 'error') : null,
  }
}

/** dim 收窄到闭集 / narrow dim to the closed union. */
function normalizeDim(raw: string): Stage['dim'] {
  const dims: readonly Stage['dim'][] = ['INV', 'DOM', 'AGG', 'COMPOSE', 'BASE']
  return dims.includes(raw as Stage['dim']) ? (raw as Stage['dim']) : 'INV'
}

/** 归一化账本 / normalize the ledger. */
function ledger(raw: unknown, k: number): Ledger | null {
  const o = obj(raw)
  if (Object.keys(o).length === 0) return null
  const R = num(o, 'R'), P = num(o, 'P')
  return {
    R, expectedR: num(o, 'expectedR', 4 * k), P, expectedP: num(o, 'expectedP', 3 * k),
    sessionAttempts: num(o, 'sessionAttempts'), usd: num(o, 'usd'),
    rolloutUsd: num(o, 'rolloutUsd'), sessionUsd: num(o, 'sessionUsd'),
    rollouts: strArray(o, 'rollouts'), sessions: strArray(o, 'sessions'),
    identityOk: ledgerIdentityOk(o, k),
  }
}

/** 归一化多样性统计 / normalize similarity. */
function similarity(raw: unknown): Similarity | null {
  const o = obj(raw)
  if (Object.keys(o).length === 0) return null
  return { n: num(o, 'n'), nDistinct: num(o, 'nDistinct'), meanLineJaccard: num(o, 'meanLineJaccard') }
}

/** 归一化模式记录 / normalize one mode record. */
function modeRecord(raw: unknown, adoptedLabel: string | null, k: number): ModeRecord {
  const o = obj(raw)
  const finals = strArray(o, 'finals')
  return {
    mode: str(o, 'mode', 'agg') as Mode, finals, ok: bool(o, 'ok'),
    fellBack: strArray(o, 'fellBack'), keptBase: strArray(o, 'keptBase'),
    similarity: similarity(field(o, 'similarity')), ledger: ledger(field(o, 'ledger'), k),
    stages: arr(field(o, 'stages')).map(s => stage(s, finals, adoptedLabel)),
    errors: strArray(o, 'errors'),
  }
}

/** 归一化经验 / normalize experience. */
function experience(raw: unknown): Experience | null {
  const o = obj(raw)
  if (Object.keys(o).length === 0) return null
  return { cue: str(o, 'cue'), lesson: str(o, 'lesson'), evidence: str(o, 'evidence'), confidence: str(o, 'confidence') }
}

/** 归一化选择记录 / normalize a selection. */
function selection(raw: unknown): Selection {
  const o = obj(raw)
  const idMap: Record<string, string> = {}
  for (const [key, value] of Object.entries(obj(field(o, 'idMap')))) {
    if (typeof value === 'string') idMap[key] = value
  }
  const fingerprint = str(o, 'harnessFingerprint')
  return {
    chosenLabel: str(o, 'chosenLabel'), chosenRunId: str(o, 'chosenRunId'),
    chosenRunDir: typeof field(o, 'chosenRunDir') === 'string' ? str(o, 'chosenRunDir') : null,
    chosenIsBase: bool(o, 'chosenIsBase'),
    chosenTreeIsBase: typeof field(o, 'chosenTreeIsBase') === 'boolean' ? bool(o, 'chosenTreeIsBase') : null,
    harnessFingerprint: fingerprint === '' ? null : asFingerprint(fingerprint),
    why: str(o, 'why'), idMap, dropped: strArray(o, 'dropped'),
    nCandidates: num(o, 'nCandidates'), ok: bool(o, 'ok'), fallback: bool(o, 'fallback'),
    trivial: bool(o, 'trivial'), evidence: str(o, 'evidence'),
    experience: experience(field(o, 'experience')),
    selectedAt: typeof field(o, 'selectedAt') === 'string' ? str(o, 'selectedAt') : null,
    usd: num(o, 'usd'), error: typeof field(o, 'error') === 'string' ? str(o, 'error') : null,
  }
}

/** 归一化结果 / normalized output of one summary.json. */
export interface NormalizedEpisode {
  readonly episode: TaskEpisode
  readonly warnings: readonly Warning[]
}

/** 模式/选择记录的归一化中间结果 / intermediate normalized modes + selections. */
interface ModeSelectionPair {
  readonly modes: Partial<Record<Mode, ModeRecord>>
  readonly selections: Partial<Record<Mode, Selection>>
  readonly adoptedFingerprint: string | null
}

/** 归一化一份 summary 的 modes/selections（单一职责）/ normalize modes/selections. */
function normalizeModeSelections(rawSummary: Obj, k: number): ModeSelectionPair {
  const selectionsRaw = obj(field(rawSummary, 'selections'))
  const modesRaw = obj(field(rawSummary, 'modes'))
  const modes: Partial<Record<Mode, ModeRecord>> = {}
  const selections: Partial<Record<Mode, Selection>> = {}
  let adoptedLabel: string | null = null
  for (const mode of ['agg', 'seq'] as const) {
    if (field(selectionsRaw, mode) !== undefined) {
      const sel = selection(field(selectionsRaw, mode))
      selections[mode] = sel
      if (mode === 'agg' && sel.chosenLabel !== '') adoptedLabel = sel.chosenLabel
    }
    if (field(modesRaw, mode) !== undefined) modes[mode] = modeRecord(field(modesRaw, mode), adoptedLabel, k)
  }
  return { modes, selections, adoptedFingerprint: selections.agg?.harnessFingerprint ?? null }
}

/** 账本/标记相关告警（单一职责）/ marker + ledger warnings. */
function stateWarnings(
  taskId: TaskId, marker: unknown, inputs: string | null,
  fingerprint: string | null, ledger: Ledger | null | undefined, warnings: Warning[],
): MarkerState {
  // 完成标记的 harness 应与采纳树指纹比对，不是与采纳标签比对（数据字典 1.12）。
  // The marker's harness is compared with the adopted tree fingerprint, not the label.
  const markerState = deriveMarkerState(marker, inputs, fingerprint)
  markerWarnings(taskId, markerState, warnings)
  if (ledger !== null && ledger !== undefined && !ledger.identityOk) {
    warnings.push(budgetDriftWarning(taskId))
  }
  return markerState
}

/**
 * 把一份 summary.json（已 deepCamelize）+ 标记归一条 TaskEpisode。
 * Normalize one summary.json (+ marker) into a TaskEpisode.
 */
export function normalizeEpisode(
  unitId: UnitId, taskSlug: TaskSlug, rawSummary: Obj, marker: unknown, warnings: Warning[],
): NormalizedEpisode {
  const taskId = asTaskId(str(rawSummary, 'taskId'))
  const k = num(rawSummary, 'k', 1)
  const inputs = str(rawSummary, 'inputs')
  const pair = normalizeModeSelections(rawSummary, k)
  const markerState = stateWarnings(taskId, marker, inputs || null,
    pair.adoptedFingerprint, pair.modes.agg?.ledger, warnings)
  const episode: TaskEpisode = {
    unitId, taskId, taskSlug, domain: str(rawSummary, 'domain'), k,
    seed: typeof field(rawSummary, 'seed') === 'number' ? num(rawSummary, 'seed') : null,
    episodeStatus: toEpisodeStatus(str(rawSummary, 'status', 'partial')),
    inputsFingerprint: inputs || null,
    baseRuns: arr(field(rawSummary, 'base')).map(b => baseRun(b, markerState)),
    modes: pair.modes, selections: pair.selections,
    errors: strArray(rawSummary, 'errors'), markerState,
  }
  return { episode, warnings }
}

/** 解析并归一化一份 summary.json 文本 / parse + normalize one summary.json text. */
export function parseSummary(
  unitId: UnitId, taskSlug: TaskSlug, text: string, marker: unknown, warnings: Warning[],
): NormalizedEpisode | null {
  const parsed = deepCamelize(JSON.parse(text) as unknown)
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null
  return normalizeEpisode(unitId, taskSlug, parsed as Obj, marker, warnings)
}

/** taskId → taskSlug 的再导出（扫描层用）/ re-export for the scan layer. */
export { toTaskSlug }
export type { TaskId, TaskSlug, UnitId, RunId, StageLabel }
