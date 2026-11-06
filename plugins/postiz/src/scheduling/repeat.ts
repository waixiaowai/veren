/**
 * 重复链推进（scheduling.md 能力 5 / RQ7 / SY9）：每次成功发布后，以下一次
 * 间隔为新作业继续，等待时长 = 间隔 − 上次发布耗时（避免提前连发）。
 * 与父作业解耦：子作业是独立登记，父作业结束不回收它。
 * The repeat chain advance (ability 5 / RQ7 / SY9): after each successful
 * publish the next occurrence becomes a new job, waiting `interval − the last
 * publish's elapsed time` (stack avoidance). It is decoupled from the parent
 * job: the child registers independently and outlives it.
 * @module @veren/postiz/scheduling/repeat
 */
import { repeatMomentUtc } from '../delivery/chain-time.ts'
import { nextRepeatWaitMs } from './scheduler.ts'
import type { PostRow } from '../store/rows.ts'

/** 重复链的登记面（队列持有者实现）/ the chain's registration face (the queue holder implements it) */
export interface RepeatPort {
  enqueueOccurrence(rootPostId: string, occurrence: number, waitMs: number): Promise<void>
}

/**
 * 推进一条已发布根的重复链；无间隔返回 false（无重复即无后续）。
 * Advances one published root's repeat chain; no interval answers false.
 */
export async function advanceRepeat(port: RepeatPort, root: PostRow, nowMs: number): Promise<boolean> {
  if (root.intervalInDays === undefined) return false
  const waitMs = nextRepeatWaitMs(root, nowMs, root.intervalInDays)
  const occurrence = (root.repeatCount ?? 0) + 1
  await port.enqueueOccurrence(root.id, occurrence, waitMs)
  return true
}

/** 下一次发生的 UTC 时刻（观测/诊断用，链推进本身只用 waitMs）/
 * the next occurrence's UTC instant (for observability; the advance itself only needs waitMs) */
export function nextOccurrenceUtc(root: PostRow, nowMs: number): string {
  return repeatMomentUtc(root, nowMs)
}
