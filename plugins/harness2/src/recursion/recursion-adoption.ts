/**
 * recursion 采纳归属（功能清单 4）与反思/库关联（功能清单 5）。
 * 匿名映射以 selection.idMap 为准；缺 id_map 标 CANDIDATE_UNRESOLVED，
 * 绝不按顺序猜 A/B/C。采纳标签不在阶段列表中同样标不可解析。
 *
 * recursion adoption attribution (Function Inventory 4) + reflection/library
 * (Function Inventory 5). The anonymous map is authoritative from
 * selection.idMap; a missing map yields CANDIDATE_UNRESOLVED, never a guess.
 *
 * @module @veren/harness2/recursion/recursion-adoption
 */
import type { Adopted, Experience, RecursionNode, Selection } from '../model.ts'
import type { Unavailable } from '../types.ts'

/** 采纳归属构建结果 / adoption build result. */
export interface AdoptionResult {
  readonly adopted: Adopted
  readonly experience: Experience | null
  readonly unavailable: readonly Unavailable[]
}

/** 空采纳（无选择记录）/ empty adoption (no selection). */
export function emptyAdoption(): Adopted {
  return { label: null, runId: null, isBase: false, reason: '', idMap: {} }
}

/** 由选择记录构建采纳归属 / build adoption from a selection. */
export function buildAdoption(
  selection: Selection, nodes: readonly RecursionNode[],
): AdoptionResult {
  const unavailable: Unavailable[] = []
  const label = selection.chosenLabel === '' ? null : selection.chosenLabel
  if (Object.keys(selection.idMap).length === 0) {
    unavailable.push({
      path: 'selections/agg/idMap', code: 'CANDIDATE_UNRESOLVED',
      reason: 'id_map missing: anonymous→label mapping unavailable / 匿名映射缺失',
    })
  }
  if (label !== null && !nodes.some(n => n.label === label)) {
    unavailable.push({
      path: `stages/${label}`, code: 'CANDIDATE_UNRESOLVED',
      reason: 'adopted label not among stage nodes / 采纳标签不在阶段列表中',
    })
  }
  return {
    adopted: {
      label, runId: selection.chosenRunId === '' ? null : selection.chosenRunId,
      isBase: selection.chosenIsBase, reason: selection.why, idMap: selection.idMap,
    },
    experience: selection.experience,
    unavailable,
  }
}
