/**
 * The engage module: the lightweight relations between members and content.
 *
 * engage.md calls this an 外围域 — 属于体验增强，移除后浏览与发布仍可用 — and the
 * package is shaped to match: nothing here is on the publish path, every write
 * is idempotent so a failure can be retried, and the feed it maintains is a
 * projection that could be rebuilt from the content tables at any time.
 *
 * 互动模块：成员与内容之间的轻量关系。
 *
 * engage.md 称它为外围域——属于体验增强，移除后浏览与发布仍可用——本包的形状与此一致：这里没有任何东西在发布
 * 路径上，每次写入都幂等因此失败可以重试，而它维护的信息流是随时可由内容表重建的投影。
 *
 * @module @veren/forum-engage
 */

export type {
  CheckInResult, EngageStore, FollowOutcome, ReactionInput, SubjectFacts,
} from './ports.ts'

export type { EngageDeps, ReactionInputWithoutClock, ReactionOutcome } from './reactions.ts'
export {
  checkIn, checkedInToday, fanOutToFollowers, favorite, follow, isExpired, like, streakAlive,
  unfavorite, unfollow, unlike,
} from './reactions.ts'
