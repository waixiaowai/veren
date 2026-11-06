/**
 * recursion 阶段节点构建（功能清单 1）。
 * 节点身份是 `(mode, taskId, label)`；从 catalog 已归一化的 Stage 投影，
 * 不引入自造版本号。产物未序列化的每候选探针字段一律标 null（不补猜）。
 *
 * recursion stage-node building (Function Inventory 1). Node identity is
 * `(mode, taskId, label)`; projected from catalog-normalized Stages with no
 * invented version. Per-candidate probe fields the artifacts never serialized
 * stay null (no guessing).
 *
 * @module @veren/harness2/recursion/recursion-nodes
 */
import type { RecursionNode } from '../model.ts'
import type { Stage } from '../model.ts'

/** 一个 Stage → 一个 RecursionNode / one Stage → one RecursionNode. */
export function toNode(stage: Stage): RecursionNode {
  return {
    label: stage.label, dim: stage.dim, outcome: stage.outcome,
    harnessFingerprint: null, fellBack: stage.fellBack, keptBase: stage.keptBase,
    executionFailed: stage.executionFailed,
    efforts: { attempts: stage.attempts, usd: stage.usd, cached: stage.cached },
    notes: stage.notes, error: stage.error,
    probe: { ok: null, delivered: null, costUsd: null, wallSeconds: null },
  }
}

/** 把节点表按标签排序成稳定顺序（重建幂等）/ stable label ordering (idempotent). */
export function stableNodes(nodes: readonly RecursionNode[]): readonly RecursionNode[] {
  return [...nodes].sort((a, b) => (a.label < b.label ? -1 : a.label > b.label ? 1 : 0))
}
