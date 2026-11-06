/**
 * recursion 不可用字段清单（功能清单 6）。
 * 明确列出产物没有序列化的字段：每候选 probeOk/delivered/costUsd/wallSeconds、
 * 阶段起止时间；每项带原因码，供界面就地标「不可用」而非补默认值。
 *
 * recursion unavailable-fields list (Function Inventory 6). Names the fields
 * the artifacts never serialized — per-candidate probeOk/delivered/costUsd/
 * wallSeconds and stage start/end times — each with a reason code.
 *
 * @module @veren/harness2/recursion/recursion-unavailable
 */
import type { RecursionNode } from '../model.ts'
import type { Unavailable } from '../types.ts'

/** 产物未序列化的每候选探针字段 / per-candidate probe fields not serialized. */
const PROBE_FIELDS = ['probeOk', 'delivered', 'costUsd', 'wallSeconds'] as const

/** 为每个节点生成不可用字段项 / produce unavailable entries for every node. */
export function unavailableFields(nodes: readonly RecursionNode[]): readonly Unavailable[] {
  const items: Unavailable[] = []
  for (const node of nodes) {
    for (const field of PROBE_FIELDS) {
      items.push({
        path: `stages/${node.label}/${field}`, code: 'EVIDENCE_UNAVAILABLE',
        reason: 'field is runtime-only; summary.json never serializes it / 仅运行时存在，产物未序列化',
      })
    }
    for (const field of ['startedAt', 'finishedAt']) {
      items.push({
        path: `stages/${node.label}/${field}`, code: 'EVIDENCE_UNAVAILABLE',
        reason: 'stage timestamps are not persisted / 阶段起止时间未落盘',
      })
    }
  }
  return items
}

/** 未完成过程的原因项 / the reason item for an incomplete process. */
export function incompleteReason(detail: string): Unavailable {
  return { path: 'projection', code: 'RECURSION_INCOMPLETE', reason: detail }
}
