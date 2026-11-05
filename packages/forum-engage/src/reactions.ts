/**
 * Likes, favorites, follows and check-ins: the lightweight relationships.
 *
 * engage.md's rules collapse into two habits this file follows everywhere:
 * **重复动作按成功处理** (a repeated like, favorite or follow succeeds with no
 * effect, so a client can retry blindly) and **关系与计数同事务** (the counter
 * moves in the same transaction as the row, so a count can never drift). A
 * check-in is the one action that *fails* on repeat, because "already checked in"
 * is information the member needs.
 *
 * 点赞、收藏、关注与签到：轻量关系。
 *
 * engage.md 的规则归成两条本文件处处遵循的习惯：**重复动作按成功处理**（重复点赞、收藏、关注成功且无效果，
 * 因此客户端可以盲目重试）与**关系与计数同事务**（计数与行同事务移动，因此计数不可能漂移）。签到是唯一在重复
 * 时**失败**的动作，因为「今日已签到」是成员需要的信息。
 */

import {
  dayNameOf, domainError, isExpired,
  type EntityKind, type MemberId, type Timestamp,
} from '@veren/forum-domain'
import type { CheckInResult, EngageStore, FollowOutcome } from './ports.ts'

/** What one reaction did. 一次互动做了什么。 */
export interface ReactionOutcome {
  /** `true` when the relationship changed, so the caller emits an event. 关系发生改变（调用方应发事件）时为真。 */
  readonly changed: boolean
  /** The subject's author, for the notification the caller emits. 对象作者，供调用方发出通知。 */
  readonly authorId: MemberId
}

/** The seams reactions need. 互动所需的接缝。 */
export interface EngageDeps {
  readonly store: EngageStore
  /** Current epoch milliseconds. 当前毫秒时间戳。 */
  readonly now: () => Timestamp
}

/**
 * Like a subject.
 *
 * Repeating it is a no-op that still succeeds, so the front end can retry a
 * failed request without risking a double count (EG-2).
 * 点赞一个对象。重复点赞是无操作但仍然成功，因此前端可以重试失败的请求而不冒重复计数的风险（EG-2）。
 * @param deps - store and clock.
 * @param input - who likes what.
 * @returns what happened.
 * @throws ForumError - generic when the subject is gone.
 */
export async function like(deps: EngageDeps, input: ReactionInputWithoutClock): Promise<ReactionOutcome> {
  const facts = await requireSubject(deps.store, input.targetKind, input.targetId)
  const changed = await deps.store.like({ ...input, at: deps.now() })
  return { changed, authorId: facts.authorId }
}

/**
 * Remove a like.
 *
 * Repeating an unlike succeeds too: a front end that retries after a timeout must
 * not be told its intent was wrong.
 * 取消点赞。重复取消同样成功：超时后重试的前端不能被告知它的意图有误。
 * @param deps - store and clock.
 * @param input - who unlikes what.
 * @returns what happened.
 */
export async function unlike(deps: EngageDeps, input: ReactionInputWithoutClock): Promise<ReactionOutcome> {
  const facts = await requireSubject(deps.store, input.targetKind, input.targetId)
  const changed = await deps.store.unlike({ ...input, at: deps.now() })
  return { changed, authorId: facts.authorId }
}

/**
 * Favorite a subject.
 * @param deps - store and clock.
 * @param input - who favorites what.
 * @returns what happened.
 */
export async function favorite(deps: EngageDeps, input: ReactionInputWithoutClock): Promise<ReactionOutcome> {
  const facts = await requireSubject(deps.store, input.targetKind, input.targetId)
  const changed = await deps.store.favorite({ ...input, at: deps.now() })
  return { changed, authorId: facts.authorId }
}

/**
 * Remove a favorite.
 * @param deps - store and clock.
 * @param input - who unfavorites what.
 * @returns what happened.
 */
export async function unfavorite(deps: EngageDeps, input: ReactionInputWithoutClock): Promise<ReactionOutcome> {
  const facts = await requireSubject(deps.store, input.targetKind, input.targetId)
  const changed = await deps.store.unfavorite({ ...input, at: deps.now() })
  return { changed, authorId: facts.authorId }
}

/**
 * The parts of a reaction the caller supplies; the clock comes from the deps.
 * 调用方提供的互动字段；时钟来自依赖。
 */
export interface ReactionInputWithoutClock {
  readonly memberId: MemberId
  readonly targetKind: EntityKind
  readonly targetId: string
}

/**
 * Follow another member.
 *
 * Following yourself is refused (EG-8) because it would let a member inflate
 * their own follower count with a single click.
 * 关注另一位成员。关注自己会被拒绝（EG-8），因为那会让成员一键虚增自己的粉丝数。
 * @param deps - store and clock.
 * @param input - who follows whom.
 * @returns what changed.
 * @throws ForumError - generic when the target is the follower.
 */
export async function follow(
  deps: EngageDeps,
  input: { readonly followerId: MemberId; readonly targetId: MemberId },
): Promise<FollowOutcome> {
  if (input.followerId === input.targetId) throw domainError('不能关注自己')
  return deps.store.follow({ ...input, at: deps.now() })
}

/**
 * Unfollow another member; the counters roll back symmetrically (EG-5).
 * 取关另一位成员；计数对称回退（EG-5）。
 * @param deps - store and clock.
 * @param input - who unfollows whom.
 * @returns `true` when a relationship was removed.
 */
export async function unfollow(
  deps: EngageDeps,
  input: { readonly followerId: MemberId; readonly targetId: MemberId },
): Promise<boolean> {
  return deps.store.unfollow(input)
}

/**
 * Check in for today.
 *
 * The streak comes from yesterday's row, not from a stored counter of its own:
 * a member who missed a day starts again at one, which is the only definition
 * that survives a missed day without a nightly job.
 * 今日签到。连续天数来自昨天的记录而不是自带的存储计数器：漏签一天的成员从 1 重新开始，这是唯一不需要夜间
 * 任务也能撑过漏签日的定义。
 * @param deps - store and clock.
 * @param memberId - the member checking in.
 * @returns the check-in result.
 * @throws ForumError - generic when the member already checked in today (EG-7).
 */
export async function checkIn(deps: EngageDeps, memberId: MemberId): Promise<CheckInResult> {
  const now = deps.now()
  const result = await deps.store.checkIn(memberId, dayNameOf(now), now)
  if (result.alreadyCheckedIn) throw domainError('今日已签到')
  return result
}

/**
 * Whether the member has already checked in today, for the panel's state read.
 * @param deps - store and clock.
 * @param latestDayName - the member's last check-in day, or `''`.
 * @returns true when today is already recorded.
 */
export function checkedInToday(deps: EngageDeps, latestDayName: string): boolean {
  return latestDayName === dayNameOf(deps.now())
}

/**
 * Compute whether a check-in streak survives to today.
 *
 * Exported so the panel can explain the streak without re-deriving the rule.
 * 计算连续签到是否延续到今天。导出以便面板解释连续天数而无需重新推导规则。
 * @param latestDayName - the last recorded check-in day.
 * @param at - the instant being asked about.
 * @returns true when the last check-in was yesterday or today.
 */
export function streakAlive(latestDayName: string, at: Timestamp): boolean {
  if (latestDayName === '') return false
  const today = dayNameOf(at)
  const yesterday = dayNameOf(at - 86_400_000)
  return latestDayName === today || latestDayName === yesterday
}

/**
 * Fan one published item out to its author's followers.
 *
 * Failure is swallowed deliberately: the feed is a projection, and a follower's
 * timeline being briefly out of date must never cost the author their topic
 * (architecture key decision 5).
 * 把一个已发布项分发给作者的粉丝。失败被刻意吞掉：信息流是投影，粉丝时间线短暂过期绝不能代价是作者失去话题
 * （架构关键决策 5）。
 * @param deps - store and clock.
 * @param input - who published what.
 * @returns nothing; failures are logged by the store implementation.
 */
export async function fanOutToFollowers(
  deps: EngageDeps,
  input: { readonly authorId: MemberId; readonly dataId: string; readonly dataType: string },
): Promise<void> {
  await deps.store.fanOut({ ...input, at: deps.now() })
}

/**
 * Require that a subject exists and is visible.
 * @param store - persistence.
 * @param kind - the subject kind.
 * @param id - the subject id.
 * @returns the subject's facts.
 * @throws ForumError - generic when it is missing or deleted.
 */
async function requireSubject(
  store: EngageStore,
  kind: EntityKind,
  id: string,
): Promise<{ readonly authorId: MemberId }> {
  const facts = await store.subject(kind, id)
  if (!facts.exists) throw domainError('目标内容不存在或已删除')
  return { authorId: facts.authorId }
}

/**
 * Whether a vote-like deadline has passed; re-exported so callers do not import
 * the domain package just for this.
 * 某类投票截止时间是否已过；再导出以便调用方不必仅为这个而引入 domain 包。
 */
export { isExpired }
