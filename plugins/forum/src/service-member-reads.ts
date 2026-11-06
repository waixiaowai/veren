/**
 * The member's own reading surfaces: check-in, favourites and the like status of a page of
 * subjects.
 *
 * All three are reads of what the engagement package already records, so this module binds the
 * store and shapes the answers; it decides nothing about who may act or what counts.
 *
 * 成员自己的阅读面：签到、收藏，以及一页对象的点赞状态。
 *
 * 三者都是对互动包已经记录之事的读取，因此本模块绑定存储并塑造答复；它不判断谁能做什么、什么算数。
 *
 * @module @veren/forum/service-member-reads
 */

import type { DataSource, EntityManager } from '@veren/orm'
import { checkIn, type EngageStore } from '@veren/forum-engage'
import type { EntityKind, MemberId, Timestamp } from '@veren/forum-domain'
import { createEngageStore } from './engage-store.ts'

/**
 * Record a member's check-in for today.
 *
 * The day name is computed from the clock rather than taken from the caller: a client that could
 * name the day could backfill a streak it never earned.
 * 记录一位成员今天的签到。日期名由时钟算出而不是由调用方给出：能指名日期的客户端可以补上它从未挣到的连续天数。
 * @param source - the open data source.
 * @param memberId - the member.
 * @returns the resulting streak.
 */
export async function checkInOver(source: DataSource | undefined, memberId: MemberId): Promise<unknown> {
  const store = createEngageStore(() => source, () => Date.now()) as EngageStore
  // 日期名由 `checkIn` 从时钟取，不由调用方给出：能指名日期的客户端可以补上它从未挣到的连续天数。
  // The day name comes from the clock inside `checkIn`, never from the caller: a client that
  // could name the day could backfill a streak it never earned.
  return await checkIn({ store, now: () => Date.now() as Timestamp }, memberId)
}

/**
 * Read one member's favourites, newest first.
 *
 * Favourites are stored as reaction rows, so this joins them against the subjects they name and
 * answers a readable list rather than the raw ids.
 * 读取一位成员的收藏，最新在前。收藏以反应行存储，因此这里把它们与所指的对象连接起来，答出一份可读清单而不是原始编号。
 * @param source - the open data source.
 * @param memberId - the member.
 * @returns the favourited subjects.
 */
export async function favoritesOver(source: DataSource | undefined, memberId: MemberId): Promise<readonly unknown[]> {
  const manager = source?.manager
  if (manager === undefined) return []
  const rows = await manager.find('Favorite', { where: { member_id: String(memberId) } as never })
  const ordered = rows
    .map(row => row as Record<string, unknown>)
    .sort((left, right) => Number(right.create_time ?? 0) - Number(left.create_time ?? 0))
  return await Promise.all(ordered.map(async row => await subjectBrief(manager, row)))
}

/**
 * Read one subject's title and kind, for the favourite list.
 * @param manager - the entity manager.
 * @param row - the favourite row.
 * @returns the brief.
 */
async function subjectBrief(manager: EntityManager, row: Record<string, unknown>): Promise<unknown> {
  const entityType = String(row.entity_type ?? 'topic')
  const entityId = String(row.entity_id ?? '')
  const entity = entityType === 'article' ? 'Article' : entityType === 'comment' ? 'Comment' : 'Topic'
  const subject = await manager.findOne(entity, { where: { id: entityId } as never })
  const stored = subject as Record<string, unknown> | null | undefined
  return {
    id: entityId,
    kind: entityType,
    title: String(stored?.title ?? stored?.content ?? entityId).slice(0, 80),
    savedAt: Number(row.create_time ?? 0),
    // 主题已被删除时仍列出这一行：收藏是成员自己的记录，替他决定「这条不再显示」比显示一条空标题更糟。
    // A favourited subject that has since been deleted is still listed: a favourite is the
    // member's own record, and deciding to hide it is worse than showing an empty title.
    available: stored !== null && stored !== undefined,
  }
}

/**
 * Read whether a member has liked each of the named subjects.
 *
 * Answered as a set of ids rather than a list of booleans: the caller asks "which of these did I
 * like", and an id set answers that without the caller having to align two arrays.
 * 读取一位成员是否赞过所给对象中的每一个。答成编号集合而不是布尔列表：调用方问的是「这些里我赞过哪些」，编号集合
 * 直接回答它，无需调用方对齐两个数组。
 * @param source - the open data source.
 * @param memberId - the member.
 * @param kind - the subject kind.
 * @param ids - the subject ids.
 * @returns the liked ids.
 */
export async function likedIdsOver(
  source: DataSource | undefined,
  memberId: MemberId,
  kind: EntityKind,
  ids: readonly string[],
): Promise<readonly string[]> {
  const manager = source?.manager
  if (manager === undefined || ids.length === 0) return []
  const rows = await manager.find('Like', {
    where: { member_id: String(memberId), entity_type: String(kind) } as never,
  })
  const liked = new Set(rows.map(row => String((row as { entity_id?: unknown }).entity_id ?? '')))
  return ids.filter(id => liked.has(id))
}
