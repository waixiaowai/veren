/**
 * The engage module's storage seam: relationships, their counters, check-ins and
 * the follower feed.
 *
 * Every relationship method returns whether it *changed* something, because
 * engage.md's idempotency rule is that a repeated action succeeds with no effect:
 * the caller needs to know whether to emit an event and bump a counter, and
 * "inserted a second row" is never the answer.
 *
 * 互动模块的存储接缝：关系、其计数、签到与关注者信息流。
 *
 * 每个关系方法都返回它是否**改变**了什么，因为 engage.md 的幂等规则是重复动作成功且无效果：调用方需要知道
 * 是否该发事件、加计数，而「插入了第二行」永远不是答案。
 *
 * @module @veren/forum-engage/ports
 */

import type { EntityKind, MemberId, Timestamp } from '@veren/forum-domain'

/** One member's reaction to one subject. 一名成员对一个对象的互动。 */
export interface ReactionInput {
  readonly memberId: MemberId
  readonly targetKind: EntityKind
  readonly targetId: string
  readonly at: Timestamp
}

/** Whether a subject currently exists and is visible. 一个对象当前是否存在且可见。 */
export interface SubjectFacts {
  readonly exists: boolean
  readonly authorId: MemberId
}

/** The result of one follow change. 一次关注变化的结果。 */
export interface FollowOutcome {
  /** `true` when the relationship already existed and nothing changed. 关系已存在且未改变时为真。 */
  readonly unchanged: boolean
  /** `true` when the follow made both directions present, so they are now mutual. 关注后两个方向都在、因而成为互关时为真。 */
  readonly mutual: boolean
  /** The followed member, for the notification the caller emits. 被关注的成员，供调用方发出通知。 */
  readonly targetId: MemberId
}

/** One check-in result (engage.md §3). 一次签到的结果（engage.md §3）。 */
export interface CheckInResult {
  /** `yyyyMMdd` of the check-in. 签到的 `yyyyMMdd` 日期名。 */
  readonly dayName: string
  /** Consecutive days including today. 包含今天的连续天数。 */
  readonly consecutiveDays: number
  /** `true` when the member had already checked in today. 成员今天已签到时为真。 */
  readonly alreadyCheckedIn: boolean
}

/** Where engagement state lives. 互动状态所在之处。 */
export interface EngageStore {
  /**
   * Read a subject's facts, to refuse a reaction to something deleted.
   * @param kind - the subject kind.
   * @param id - the subject id.
   * @returns its facts.
   */
  subject(kind: EntityKind, id: string): Promise<SubjectFacts>
  /**
   * Insert a like and bump its subject's counter in one transaction.
   * @param input - who likes what.
   * @returns `true` when a row was inserted, `false` when the like already existed.
   */
  like(input: ReactionInput): Promise<boolean>
  /**
   * Remove a like and decrement its subject's counter in one transaction.
   * @param input - who unlikes what.
   * @returns `true` when a row was removed.
   */
  unlike(input: ReactionInput): Promise<boolean>
  /**
   * Insert a favorite.
   * @param input - who favorites what.
   * @returns `true` when a row was inserted.
   */
  favorite(input: ReactionInput): Promise<boolean>
  /**
   * Remove a favorite.
   * @param input - who unfavorites what.
   * @returns `true` when a row was removed.
   */
  unfavorite(input: ReactionInput): Promise<boolean>
  /**
   * Insert a follow and bump both members' counters in one transaction.
   * @param input - who follows whom.
   * @returns what changed.
   */
  follow(input: { readonly followerId: MemberId; readonly targetId: MemberId; readonly at: Timestamp }): Promise<FollowOutcome>
  /**
   * Remove a follow and roll both counters back.
   * @param input - who unfollows whom.
   * @returns `true` when a row was removed.
   */
  unfollow(input: { readonly followerId: MemberId; readonly targetId: MemberId }): Promise<boolean>
  /**
   * Read whether a member follows another.
   * @param followerId - the follower.
   * @param targetId - the followed member.
   * @returns `true` when the one-way row exists.
   */
  isFollowing(followerId: MemberId, targetId: MemberId): Promise<boolean>
  /**
   * Record today's check-in under a row lock so two concurrent requests cannot
   * both succeed.
   * 在行锁下记录今日签到，因此两个并发请求不可能都成功。
   * @param memberId - the member.
   * @param dayName - today's `yyyyMMdd`.
   * @param at - the instant.
   * @returns the check-in result.
   */
  checkIn(memberId: MemberId, dayName: string, at: Timestamp): Promise<CheckInResult>
  /**
   * Append one feed entry per follower of an author.
   *
   * A projection: a failure here must not undo the topic that caused it
   * (architecture key decision 5).
   * 为作者的每位粉丝追加一条信息流。这是投影：这里的失败不得撤销引起它的话题（架构关键决策 5）。
   * @param input - who published what.
   */
  fanOut(input: {
    readonly authorId: MemberId
    readonly dataId: string
    readonly dataType: string
    readonly at: Timestamp
  }): Promise<void>
}
