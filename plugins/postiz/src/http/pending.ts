/**
 * "投递中"的判定：尝试账里有一条 `running` 行且对应内容仍是 QUEUE。
 * 它只用于界面提示，不改变任何状态（事实仍以发布库为准）。
 * The "in flight" judgement: the attempt ledger holds a `running` row whose
 * post is still QUEUE. It only feeds the view hint — it changes no state (the
 * publishing store stays the only fact).
 * @module @veren/postiz/http/pending
 */
import type { PublishingStorage } from '../store/store.ts'

/**
 * 当前处于"已开始未落定"的内容 id 集合。
 * The set of post ids that are started but not settled.
 */
export function hasPendingAttempt(storage: PublishingStorage): ReadonlySet<string> {
  const queued = new Set(
    storage.posts().filter((row) => row.state === 'QUEUE' && row.deletedAt === undefined).map((row) => row.id),
  )
  return new Set(
    storage.attempts()
      .filter((row) => row.outcome === 'running' && queued.has(row.postId))
      .map((row) => row.postId),
  )
}
