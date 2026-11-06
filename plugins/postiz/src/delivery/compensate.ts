/**
 * 补偿扫描（delivery.md §4）：每小时一次，只做加法与状态纠正——
 * 「已到点但无作业」重新登记（enqueue 同 key 幂等替换，不新建内容）。
 * The compensation sweep (delivery.md §4): hourly, additive and
 * state-correcting only — "due without a running job" re-registers (enqueue
 * coalesces by key; no content row is ever created here).
 * @module @veren/postiz/delivery/compensate
 */
import { isAtOrBefore } from '../domain/time.ts'
import type { PostRow } from '../store/rows.ts'
import type { PublishingStorage } from '../store/store.ts'
import type { Effects as EffectsQueue } from '@veren/effects'
import type { PostizPayloadMap } from '../scheduling/workflows.ts'
import { repeatJobKey } from '../scheduling/workflows.ts'

/** 扫描依赖 / the sweep's faces */
export interface SweepFaces {
  readonly store: PublishingStorage
  readonly queue: EffectsQueue<PostizPayloadMap>
  /** 已到点与"现在"的宽限窗（毫秒；设计稿 GRACE_MS 未定，实现暂用 5 分钟）/
   * the grace window between a due moment and now (ms; the design's GRACE_MS is unset — the impl uses 5 minutes for now) */
  readonly graceMs: number
  readonly nowMs: () => number
}

/** 设计稿的补偿扫描周期（1 小时）/ the design's sweep cadence (one hour) */
export const SWEEP_INTERVAL_MS = 60 * 60_000

/**
 * 跑一轮补偿：返回重新登记的作业键（日志与观测用）。
 * Runs one sweep; returns the re-registered job keys (for logs and observability).
 */
export async function sweep(faces: SweepFaces): Promise<{ requeued: string[] }> {
  const nowMs = faces.nowMs()
  const requeued: string[] = []
  for (const row of faces.store.posts()) {
    if (skipRow(row, nowMs, faces.graceMs)) continue
    const key = rowKeyOf(row.id)
    if (faceKeyOf(faces.queue, row, key)) continue
    await faces.queue.enqueue('deliver', key, { rootPostId: row.id, stage: 'send' })
    requeued.push(key)
  }
  return { requeued }
}

/** 行是否不属于本轮补偿（状态/软删/未到点/宽限内号未失）/ whether a row is out of scope for this sweep (state/soft-clean/not due/still in grace) */
function skipRow(row: PostRow, nowMs: number, graceMs: number): boolean {
  if (row.state !== 'QUEUE' || row.deletedAt !== undefined) return true
  const dueMs = Date.parse(row.publishAtUtc)
  if (row.intervalInDays !== undefined) return true /* 重复根：下一次发生的登记已由发布成功完成，不连续补发 */
  if (!Number.isFinite(dueMs)) return true
  return !isDueEnough(nowMs, dueMs, graceMs)
}

/** 已到点且超宽限 / whether due far enough past grace */
function isDueEnough(nowMs: number, dueMs: number, graceMs: number): boolean {
  return dueMs + graceMs <= nowMs
}

/** 队列里是否已有该键的等待行（重新登记=幂等替换；先探测减少日志噪音）/
 * whether the queue already holds a waiting row for the key (re-registering is an idempotent replace; probe first to keep logs quiet) */
function faceKeyOf(queue: EffectsQueue<PostizPayloadMap>, row: PostRow, key: string): boolean {
  if (queue.pending('deliver', key)) return true
  return queue.pending('deliver', repeatJobKey(row.id, row.repeatCount ?? 0))
}

/** 行id → 作业键（与 workflowIdOf 一致）/ row id → job key (same as workflowIdOf) */
function rowKeyOf(rootPostId: string): string {
  return rootPostId
}
