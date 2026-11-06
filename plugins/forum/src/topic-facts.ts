/**
 * Reading a topic's mutable facts, plus the category and score lookups publishing needs.
 *
 * Split from `publish-store.ts` because reads and lifecycle writes are different jobs: a
 * moderation queue reads facts, an author writes them, and neither should load the other's
 * code to do its own. Everything here is a read plus the status translation at the boundary.
 *
 * 读取话题的可变事实，以及发布所需的节点与积分查找。
 *
 * 从 `publish-store.ts` 拆出，因为读取与生命周期写入是不同的事：审核队列读事实、作者写事实，两者都不该为了自己的事加载
 * 对方的代码。这里全是读取，加上边界处的状态翻译。
 *
 * @module @veren/forum/topic-facts
 */

import type { EntityManager } from '@veren/orm'
import type { CategoryDefinition, TopicFacts } from '@veren/forum-publish'
import type { CategoryId, ContentStatus, MemberId, TopicId } from '@veren/forum-domain'
import { readTagsOf } from './tags.ts'

/** The numeric code each status stores (data.md §3.1). 每种状态存储的数字码。 */
export const STATUS_CODE: Readonly<Record<ContentStatus, number>> = { published: 0, deleted: 1, pendingReview: 2 }

/**
 * Translate a stored numeric status into the design's status name.
 *
 * The design's states are named (`published`/`deleted`/`pendingReview`) while storage keeps
 * the numbers data.md §3.1 fixes. Translating at the boundary keeps every domain function
 * reading names and every query writing numbers.
 * 把存储的数字状态翻译成设计里的状态名。设计的状态是命名的，而存储保留 data.md §3.1 固定的数字。在边界翻译，使每个领域
 * 函数读名字、每个查询写数字。
 * @param stored - the stored value.
 * @returns the status name.
 */
export function statusOf(stored: unknown): ContentStatus {
  const code = Number(stored ?? 0)
  if (code === STATUS_CODE.deleted) return 'deleted'
  if (code === STATUS_CODE.pendingReview) return 'pendingReview'
  return 'published'
}

/**
 * Narrow a stored kind to the three the design publishes.
 * @param kind - the stored value.
 * @returns the narrowed kind.
 */
export function asKind(kind: unknown): TopicFacts['kind'] {
  return kind === 'tweet' || kind === 'qa' ? kind : 'topic'
}

/**
 * Read one category.
 * @param manager - the entity manager.
 * @param id - the category id.
 * @returns the definition, or `undefined`.
 */
export async function readCategory(manager: EntityManager, id: string): Promise<CategoryDefinition | undefined> {
  const row = await manager.findOne('Category', { where: { id } as never })
  return row === null || row === undefined ? undefined : categoryOf(row as Record<string, unknown>)
}

/**
 * Read the site's default category: the first node by sort order.
 * @param manager - the entity manager.
 * @returns the definition, or `undefined`.
 */
export async function readDefaultCategory(manager: EntityManager): Promise<CategoryDefinition | undefined> {
  const rows = await manager.find('Category', { order: { sort_no: 'ASC' } as never, take: 1 })
  const first = rows[0]
  return first === undefined ? undefined : categoryOf(first as Record<string, unknown>)
}

/**
 * Project a category row onto the definition publishing reads.
 * @param row - the stored row.
 * @returns the definition.
 */
function categoryOf(row: Record<string, unknown>): CategoryDefinition {
  return {
    id: String(row.id) as CategoryId,
    type: row.type === 'qa' ? 'qa' : 'normal',
    name: String(row.name ?? ''),
    // 设计的分类状态是 `active`/`disabled`，存储里是数字码 `0`。在边界处翻译一次。
    // The design's category state is `active`/`disabled` while storage keeps the numeric
    // code `0`; it is translated once, here at the boundary.
    status: Number(row.status ?? 0) === 0 ? 'active' : 'disabled',
  }
}

/**
 * Read a member's points balance.
 * @param manager - the entity manager.
 * @param memberId - the member.
 * @returns the balance, or zero for an unknown member.
 */
export async function readScore(manager: EntityManager, memberId: string): Promise<number> {
  const row = await manager.findOne('Member', { where: { id: memberId } as never })
  return Number((row as { score?: unknown } | undefined)?.score ?? 0)
}

/**
 * Read one topic's mutable facts, with its tag set.
 * @param manager - the entity manager.
 * @param id - the topic id.
 * @returns the facts, or `undefined`.
 */
export async function readTopicFacts(manager: EntityManager, id: string): Promise<TopicFacts | undefined> {
  const row = await manager.findOne('Topic', { where: { id } as never })
  if (row === null || row === undefined) return undefined
  const stored = row as Record<string, unknown>
  return {
    id: String(stored.id) as TopicId,
    kind: asKind(stored.kind),
    authorId: String(stored.author_id) as MemberId,
    status: statusOf(stored.status),
    qaStatus: stored.qa_status === 'solved' ? 'solved' : 'unsolved',
    acceptedCommentId: stored.accepted_comment_id === '' ? null : String(stored.accepted_comment_id ?? ''),
    bounty: Number(stored.bounty_score ?? 0),
    tags: await readTagsOf(manager, id),
    categoryId: String(stored.category_id ?? '') as CategoryId,
  }
}
