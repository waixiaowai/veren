/**
 * score 八类告警判定（功能清单 5）。
 * NOISE_FLOOR / FINAL_PICK_LOW / BASE_PICK_HIGH / FELL_BACK / MIXED_UNITS /
 * LEDGER_DRIFT / IDENTITY_MISMATCH / SCORE_NO_GRADED；告警与分数同层，不折叠。
 *
 * score eight warning judgments (Function Inventory 5). Warnings share the
 * same layer as the score — never folded into a footnote.
 *
 * @module @veren/harness2/score/score-warnings
 */
import type { IdentityVerdict, Mode, Warning } from '../types.ts'
import type { ScoreRow, ScoreSummary } from '../model.ts'

/** 告警输入 / warning input. */
export interface WarningInput {
  readonly unitId: string
  readonly summaries: readonly ScoreSummary[]
  readonly rows: readonly ScoreRow[]
  readonly identity: IdentityVerdict
  readonly ledgerOk: boolean
}

/** 告警集合：输入 → Warning[] / warnings from the input. */
export function buildWarnings(input: WarningInput): Warning[] {
  const warnings: Warning[] = []
  addNoiseFloor(warnings, input.summaries)
  addPickRates(warnings, input.summaries)
  addFellBack(warnings, input.summaries)
  addMixedUnits(warnings, input.summaries)
  addLedgerDrift(warnings, input.ledgerOk, input.unitId)
  addIdentityMismatch(warnings, input.identity, input.unitId)
  for (const note of staleNotes(input.rows)) warnings.push(note)
  return warnings
}

/** NOISE_FLOOR：同批 agg 与 seq 都 k=1 / both modes at k=1. */
function addNoiseFloor(warnings: Warning[], summaries: readonly ScoreSummary[]): void {
  const agg1 = summaries.some(s => s.mode === 'agg' && s.k === 1)
  const seq1 = summaries.some(s => s.mode === 'seq' && s.k === 1)
  if (agg1 && seq1) warnings.push({
    code: 'NOISE_FLOOR', severity: 'info', scope: 'batch',
    message: 'agg/seq both k=1 are the same flow; the delta is a noise floor / 两模式在 k=1 是同一流程，差额是噪声地板',
  })
}

/** FINAL_PICK_LOW / BASE_PICK_HIGH：采纳率告警 / adoption-rate warnings. */
function addPickRates(warnings: Warning[], summaries: readonly ScoreSummary[]): void {
  for (const s of summaries) {
    const total = s.choseFinal + s.choseCandidate + s.keptBase
    if (total === 0) continue
    const finalRate = s.choseFinal / total
    const baseRate = s.keptBase / total
    if (finalRate <= 0.25) warnings.push({
      code: 'FINAL_PICK_LOW', severity: 'warning', scope: `${s.mode}/k${s.k}`,
      message: 'self-produced final adoption ≤ 25% / 自产终稿采纳率 ≤ 25%',
    })
    if (baseRate >= 0.8) warnings.push({
      code: 'BASE_PICK_HIGH', severity: 'warning', scope: `${s.mode}/k${s.k}`,
      message: 'reference-output adoption ≥ 80% / 参考输出采纳率 ≥ 80%',
    })
  }
}

/** FELL_BACK：存在回退阶段 / fallback stages present. */
function addFellBack(warnings: Warning[], summaries: readonly ScoreSummary[]): void {
  for (const s of summaries) {
    if (s.fellBack > 0) warnings.push({
      code: 'FELL_BACK', severity: 'info', scope: `${s.mode}/k${s.k}`,
      message: `${s.fellBack} fallback stage(s) / 回退阶段 ${s.fellBack} 个`,
    })
  }
}

/** MIXED_UNITS：同组 metric 多于一种 / more than one metric per group. */
function addMixedUnits(warnings: Warning[], summaries: readonly ScoreSummary[]): void {
  for (const s of summaries) {
    if (s.metrics.length > 1) warnings.push({
      code: 'MIXED_UNITS', severity: 'warning', scope: `${s.mode}/k${s.k}`,
      message: 'mixed scoring units: not comparable / 混合计分单位，不可横向比较',
    })
  }
}

/** LEDGER_DRIFT：预算恒等式不成立 / budget identity failed. */
function addLedgerDrift(warnings: Warning[], ledgerOk: boolean, unitId: string): void {
  if (!ledgerOk) warnings.push({
    code: 'LEDGER_DRIFT', severity: 'blocking', scope: unitId,
    message: 'R/P ≠ 4k/3k / 账本恒等式不成立',
  })
}

/** IDENTITY_MISMATCH：config 与当前口径不符 / config vs caliber mismatch. */
function addIdentityMismatch(warnings: Warning[], identity: IdentityVerdict, unitId: string): void {
  if (!identity.ok) warnings.push({
    code: 'IDENTITY_MISMATCH', severity: 'blocking', scope: unitId,
    message: `config.json differs: ${identity.mismatchedKeys.join(', ')} / 口径不一致`,
  })
}

/** stale 行的 JUDGE_UNGRADED 说明 / JUDGE_UNGRADED notes for stale rows. */
function staleNotes(rows: readonly ScoreRow[]): Warning[] {
  return rows.filter(r => r.stale).map(r => ({
    code: 'JUDGE_UNGRADED', severity: 'info', scope: `${r.taskId}/${r.label}`,
    message: 'old judgment excluded by selectedAt/runId mismatch / 旧判分不计入分母',
  }))
}

/** 闭集 mode 收尾（供对照列标签）/ mode narrowing for compare column labels. */
export function modeLabel(mode: Mode): string {
  return mode === 'agg' ? 'parallel' : 'sequential'
}
