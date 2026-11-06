/**
 * @veren/harness2 事件契约（declaration merging）。
 * 每个事件标注 @mode；emit=通知，不等待、不拦截。
 *
 * @veren/harness2 event contracts (declaration merging).
 * Each event declares its @mode; emit = notification, never awaited or bailed.
 *
 * @module @veren/harness2/events
 */
import type { SnapshotMeta, SnapshotChange } from './types.ts'

declare module '@deepseek-ai/cordis' {
  interface Events {
    /** catalog 快照代次变化（原子替换后发一次）。 @mode emit */
    'harness2/catalog-changed'(payload: { meta: SnapshotMeta; changed: SnapshotChange }): void
    /** recursion 投影重建完成。 @mode emit */
    'harness2/recursion-projected'(payload: { unitId: string; taskSlug: string; mode: string; nodeCount: number }): void
    /** score 聚合完成。 @mode emit */
    'harness2/score-summarized'(payload: { unitId: string; summaryCount: number; warningCount: number }): void
  }
}
