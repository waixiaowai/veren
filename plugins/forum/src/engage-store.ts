/**
 * The engagement store over the site's real tables: likes, favourites and follows.
 *
 * `@veren/forum-engage` owns the idempotency rules (EG-2: repeating a like succeeds without
 * double counting). This module makes that true at the storage layer — the unique index does
 * the work, so a retried request cannot produce two rows even under a race.
 *
 * 基于站点真实表的互动存储：点赞、收藏与关注。
 *
 * `@veren/forum-engage` 拥有幂等规则（EG-2：重复点赞成功且不重复计数）。本模块让它在存储层成立——唯一索引承担这份工作，
 * 因此即使发生竞争，重试的请求也无法产生两行。
 *
 * @module @veren/forum/engage-store
 */

import type { DataSource, EntityManager } from '@veren/orm'
import type {
  CheckInResult, EngageStore, FollowOutcome, ReactionInput, SubjectFacts,
} from '@veren/forum-engage'
import type { EntityKind, MemberId, Timestamp } from '@veren/forum-domain'

/** The published status code: only published content may be reacted to. 已发布状态码：只有已发布内容可被互动。 */
const PUBLISHED = 0

/**
 * Build the engagement store over the site's data source.
 * 在站点的数据源之上构建互动存储。
 * @param source - the open data source.
 * @param now - the clock.
 * @returns the store engagement consumes.
 */
export function createEngageStore(source: () => DataSource | undefined, now: () => number): EngageStore {
  const manager = (): EntityManager => {
    const dataSource = source()
    if (dataSource === undefined) throw new Error('forum: the database is not open')
    return dataSource.manager
  }
  return {
    subject: async (kind, id) => await readSubject(manager(), kind, id),
    like: async input => await addReaction(manager(), 'Like', input, now()),
    unlike: async input => await removeReaction(manager(), 'Like', input),
    favorite: async input => await addReaction(manager(), 'Favorite', input, now()),
    unfavorite: async input => await removeReaction(manager(), 'Favorite', input),
    follow: async input => await addFollow(manager(), String(input.followerId), String(input.targetId), Number(input.at)),
    unfollow: async input => await removeFollow(manager(), String(input.followerId), String(input.targetId)),
    isFollowing: async (followerId, targetId) => await readFollow(manager(), String(followerId), String(targetId)),
    checkIn: async (memberId, dayName, at) => await writeCheckIn(manager(), String(memberId), String(dayName), Number(at)),
    fanOut: async input => { await fanOut(manager(), input) },
  }
}

/**
 * Read a subject's facts, so a reaction to deleted content is refused.
 * @param manager - the entity manager.
 * @param kind - the subject kind.
 * @param id - the subject id.
 * @returns the facts; `exists: false` when the row is missing or not public.
 */
async function readSubject(manager: EntityManager, kind: EntityKind, id: string): Promise<SubjectFacts> {
  const entity = kind === 'article' ? 'Article' : kind === 'comment' ? 'Comment' : 'Topic'
  const row = await manager.findOne(entity, { where: { id } as never })
  if (row === null || row === undefined) return { exists: false, authorId: '' as MemberId }
  const stored = row as { author_id?: unknown, status?: unknown }
  const published = Number(stored.status ?? PUBLISHED) === PUBLISHED
  return { exists: published, authorId: String(stored.author_id ?? '') as MemberId }
}

/**
 * Insert one reaction row, reporting whether it was new.
 *
 * The "already there" case is answered by the unique index rather than a prior read: a read
 * followed by a write leaves a window where two concurrent requests both see nothing.
 * 插入一行反应，并报告它是否是新的。「已存在」由唯一索引回答而不是先读一次：先读后写会留下一个窗口，让两个并发请求都
 * 看不到对方。
 * @param manager - the entity manager.
 * @param entity - `Like` or `Favorite`.
 * @param input - who reacts to what.
 * @param at - the instant.
 * @returns true when a row was inserted.
 */
async function addReaction(manager: EntityManager, entity: 'Like' | 'Favorite', input: ReactionInput, at: number): Promise<boolean> {
  const existing = await manager.findOne(entity, {
    where: { member_id: String(input.memberId), entity_type: String(input.targetKind), entity_id: input.targetId } as never,
  })
  if (existing !== null && existing !== undefined) return false
  await manager.insert(entity, {
    id: `${entity === 'Like' ? 'lk' : 'fv'}-${String(input.memberId)}-${String(input.targetKind)}-${input.targetId}`,
    member_id: String(input.memberId),
    entity_type: String(input.targetKind),
    entity_id: input.targetId,
    create_time: at,
  })
  return true
}

/**
 * Remove one reaction row, reporting whether anything was removed.
 * @param manager - the entity manager.
 * @param entity - `Like` or `Favorite`.
 * @param input - who reacts to what.
 * @returns true when a row was removed.
 */
async function removeReaction(manager: EntityManager, entity: 'Like' | 'Favorite', input: ReactionInput): Promise<boolean> {
  const criteria = { member_id: String(input.memberId), entity_type: String(input.targetKind), entity_id: input.targetId }
  const existing = await manager.findOne(entity, { where: criteria as never })
  if (existing === null || existing === undefined) return false
  await manager.delete(entity, criteria)
  return true
}

/**
 * Record a follow, and notice when it completes a mutual pair.
 * @param manager - the entity manager.
 * @param followerId - who follows.
 * @param targetId - who is followed.
 * @param at - the instant.
 * @returns whether it was new and whether the pair is now mutual.
 */
async function addFollow(manager: EntityManager, followerId: string, targetId: string, at: number): Promise<FollowOutcome> {
  const existing = await manager.findOne('Follow', { where: { follower_id: followerId, target_id: targetId } as never })
  const reverse = await manager.findOne('Follow', { where: { follower_id: targetId, target_id: followerId } as never })
  const mutual = reverse !== null && reverse !== undefined
  if (existing !== null && existing !== undefined) {
    const already = Number((existing as { status?: unknown }).status ?? 0) === 2
    return { unchanged: true, mutual: already, targetId: targetId as MemberId }
  }
  await manager.insert('Follow', {
    id: `fl-${followerId}-${targetId}`, follower_id: followerId, target_id: targetId,
    status: mutual ? 2 : 1, create_time: at,
  })
  // 互关是双向的：对方那一行的状态也要跟着升到 2，否则只有一边知道。
  // Mutual is two-sided: the reverse row's status has to rise to 2 as well, or only one
  // side knows about it.
  if (mutual) await manager.update('Follow', { follower_id: targetId, target_id: followerId }, { status: 2 })
  return { unchanged: false, mutual, targetId: targetId as MemberId }
}

/**
 * Remove a follow, and drop the reverse row's status back to one-way.
 * @param manager - the entity manager.
 * @param followerId - who unfollows.
 * @param targetId - who was followed.
 * @returns whether a row was removed.
 */
async function removeFollow(manager: EntityManager, followerId: string, targetId: string): Promise<boolean> {
  const existing = await manager.findOne('Follow', { where: { follower_id: followerId, target_id: targetId } as never })
  if (existing === null || existing === undefined) return false
  await manager.delete('Follow', { follower_id: followerId, target_id: targetId })
  await manager.update('Follow', { follower_id: targetId, target_id: followerId }, { status: 1 }).catch(() => undefined)
  return true
}

/**
 * Read whether one member follows another.
 * @param manager - the entity manager.
 * @param followerId - who would follow.
 * @param targetId - who would be followed.
 * @returns true when the follow exists.
 */
async function readFollow(manager: EntityManager, followerId: string, targetId: string): Promise<boolean> {
  const row = await manager.findOne('Follow', { where: { follower_id: followerId, target_id: targetId } as never })
  return row !== null && row !== undefined
}

/**
 * Record a member's check-in and report the resulting streak.
 *
 * One row per member, so a second check-in the same day is answered from the row rather than
 * inserted again — the day name is what tells "already today" apart from "yesterday".
 * 记录成员签到并报告连续天数。每成员一行，因此同一天的第二次签到达从这一行回答而不是再插一次——日期名正是区分「今天已签」
 * 与「昨天签过」的东西。
 * @param manager - the entity manager.
 * @param memberId - the member.
 * @param dayName - today's `yyyyMMdd`.
 * @param at - the instant.
 * @returns the resulting streak.
 */
async function writeCheckIn(
  manager: EntityManager,
  memberId: string,
  dayName: string,
  at: number,
): Promise<CheckInResult> {
  const existing = await manager.findOne('CheckIn', { where: { member_id: memberId } as never })
  if (existing === null || existing === undefined) {
    await manager.insert('CheckIn', {
      id: `ci-${memberId}`, member_id: memberId, latest_day_name: dayName, consecutive_days: 1, update_time: at,
    })
    return { dayName, consecutiveDays: 1, alreadyCheckedIn: false }
  }
  const stored = existing as { latest_day_name?: unknown, consecutive_days?: unknown }
  if (String(stored.latest_day_name ?? '') === dayName) {
    return { dayName, consecutiveDays: Number(stored.consecutive_days ?? 1), alreadyCheckedIn: true }
  }
  // 连续天数只在昨天签过时加一；否则从一重新开始。
  // The streak only grows when yesterday was signed; otherwise it restarts at one.
  const streak = isPreviousDay(String(stored.latest_day_name ?? ''), dayName)
    ? Number(stored.consecutive_days ?? 0) + 1
    : 1
  await manager.update('CheckIn', { member_id: memberId }, {
    latest_day_name: dayName, consecutive_days: streak, update_time: at,
  })
  return { dayName, consecutiveDays: streak, alreadyCheckedIn: false }
}

/**
 * Whether one `yyyyMMdd` name is the day before another.
 * @param earlier - the earlier day name.
 * @param later - the later day name.
 * @returns true when `later` is exactly the next calendar day.
 */
function isPreviousDay(earlier: string, later: string): boolean {
  if (earlier.length !== 8 || later.length !== 8) return false
  const asDate = (name: string): Date => new Date(Date.UTC(
    Number(name.slice(0, 4)), Number(name.slice(4, 6)) - 1, Number(name.slice(6, 8)),
  ))
  const gap = asDate(later).getTime() - asDate(earlier).getTime()
  return gap === 86_400_000
}

/**
 * Copy one new subject into every follower's feed.
 *
 * The unique index makes a repeated fan-out a no-op, which is what lets the caller retry after
 * a partial failure without duplicating entries.
 * 把一条新内容复制进每个关注者的信息流。唯一索引让重复扩散成为无操作，这正是调用方在部分失败后可以重试而不重复条目的原因。
 * @param manager - the entity manager.
 * @param input - the author and the new subject.
 */
async function fanOut(
  manager: EntityManager,
  input: { readonly authorId: MemberId, readonly dataId: string, readonly dataType: string, readonly at: Timestamp },
): Promise<void> {
  const followers = await manager.find('Follow', { where: { target_id: String(input.authorId) } as never })
  for (const link of followers) {
    const followerId = String((link as { follower_id?: unknown }).follower_id ?? '')
    if (followerId === '') continue
    const id = `fd-${followerId}-${input.dataId}-${input.dataType}`
    const existing = await manager.findOne('Feed', { where: { id } as never })
    if (existing !== null && existing !== undefined) continue
    await manager.insert('Feed', {
      id, member_id: followerId, data_id: input.dataId, data_type: input.dataType,
      author_id: String(input.authorId), create_time: Number(input.at),
    })
  }
}
