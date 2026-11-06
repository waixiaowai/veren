/**
 * 链条时刻与重复链时刻的推算：子项 publishAtUtc 在 authoring 落库时即算成
 * 累积延迟（根 + Σ delay），这里只剩重复链下一次发生时刻的纯函数。
 * The chain/repeat moment math: a child's publishAtUtc is computed at landing
 * as the root plus the cumulative delay; only the repeat chain's next
 * occurrence stays a pure function here.
 * @module @veren/postiz/delivery/chain-time
 */
import { nextRepeatWaitMs } from '../scheduling/scheduler.ts'
import type { PostRow } from '../store/rows.ts'

/**
 * chain 阶段第 nextIndex 项的到期时刻：项自身时刻已含累计延迟。
 * The chain stage's due moment for the nextIndex item: the item's own moment
 * already carries the cumulative delays.
 */
export function chainDueAt(items: readonly PostRow[], nextIndex: number): string | undefined {
  return items[nextIndex]?.publishAtUtc
}

/** 重复链下一次发生的 UTC ISO 时刻（nowMs + 间隔 − 上次发布耗时）/ the repeat chain's next occurrence (now + interval − the last publish's time) */
export function repeatMomentUtc(root: PostRow, nowMs: number): string {
  return new Date(nowMs + nextRepeatWaitMs(root, nowMs, root.intervalInDays ?? 0)).toISOString()
}
