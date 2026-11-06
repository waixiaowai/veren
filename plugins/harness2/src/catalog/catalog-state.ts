/**
 * catalog 任务状态派生（功能清单 4）。
 * 由 summary.status、完成标记 .adapt_complete 与输入指纹派生 episodeStatus /
 * markerState。绝不根据「目录存在」推断成功（不变量 6：缺证据不补猜）。
 *
 * catalog task-state derivation (Function Inventory 4). Derives episodeStatus
 * and markerState from summary.status, the .adapt_complete marker and the input
 * fingerprint. Never infers success from a directory's existence.
 *
 * @module @veren/harness2/catalog/catalog-state
 */
import type { EpisodeStatus, MarkerState, TaskId, Warning } from '../types.ts'
import { bool, field, num, str } from '../util.ts'

/** 完成标记的当前版本 / current completion-marker version. */
export const MARKER_VERSION = 1

/** status 字符串 → EpisodeStatus 闭集 / narrow a status string to the closed union. */
export function toEpisodeStatus(raw: string): EpisodeStatus {
  const allowed: readonly EpisodeStatus[] = ['running', 'skipped', 'ok', 'partial', 'base-failed']
  return allowed.includes(raw as EpisodeStatus) ? (raw as EpisodeStatus) : 'partial'
}

/**
 * 由标记对象与当前树/输入指纹推导 markerState（数据字典 1.12）。
 * Derive markerState from a marker object + current tree/input fingerprints.
 */
export function deriveMarkerState(
  marker: unknown, inputsFingerprint: string | null, treeFingerprint: string | null,
): MarkerState {
  if (marker === null || marker === undefined) return 'missing'
  if (num(marker, 'version', 0) !== MARKER_VERSION) return 'stale'
  const markerInputs = str(marker, 'inputs', '')
  if (markerInputs !== '' && inputsFingerprint !== null && markerInputs !== inputsFingerprint) return 'stale'
  const markerHarness = str(marker, 'harness', '')
  if (treeFingerprint !== null && markerHarness !== '' && markerHarness !== treeFingerprint) return 'mismatch'
  return 'present'
}

/** markerState 对应的告警（无标记给 missing 说明）/ warnings for a marker state. */
export function markerWarnings(
  taskId: TaskId, state: MarkerState, warnings: Warning[],
): void {
  if (state === 'missing') {
    warnings.push({
      code: 'MARKER_MISSING', severity: 'warning', scope: taskId, taskId,
      message: 'no .adapt_complete: unfinished or interrupted / 未完成或完成前中断',
    })
  } else if (state === 'stale' || state === 'mismatch') {
    warnings.push({
      code: state === 'stale' ? 'MARKER_STALE' : 'MARKER_MISMATCH',
      severity: 'warning', scope: taskId, taskId,
      message: `completion marker ${state} / 完成标记 ${state}`,
    })
  }
}

/** 账本恒等式：R==4k 且 P==3k（不变量 4）/ budget identity: R==4k, P==3k. */
export function ledgerIdentityOk(ledger: unknown, k: number): boolean {
  if (ledger === null || ledger === undefined) return true
  return num(ledger, 'R') === 4 * k && num(ledger, 'P') === 3 * k
}

/** 账本漂移告警 / a budget-drift warning. */
export function budgetDriftWarning(taskId: TaskId): Warning {
  return {
    code: 'BUDGET_DRIFT', severity: 'blocking', scope: taskId, taskId,
    message: 'ledger R/P ≠ 4k/3k: score unusable for conclusions / 账本不成立，分数不可用于结论',
  }
}

/** 从标记对象取 version（供诊断）/ read a marker's version. */
export function markerVersion(marker: unknown): number {
  return num(marker, 'version', 0)
}

/** 标记是否声明已交付（产物未序列化时为 null）/ whether the marker claims delivery. */
export function markerDelivered(marker: unknown): boolean | null {
  return typeof field(marker, 'delivered') === 'boolean' ? bool(marker, 'delivered') : null
}
