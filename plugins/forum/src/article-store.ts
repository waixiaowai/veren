/**
 * The article half of the publish store: facts, soft delete and approval.
 *
 * Split from the topic half because an article has no category tree, no vote, no tags and no
 * bounty — the only shared thing is the status codes, so sharing a file would be sharing a
 * name rather than a behaviour.
 *
 * 发布存储的文章半边：事实、软删除与审核通过。
 *
 * 从话题半边拆出，因为文章没有节点树、没有投票、没有标签、没有悬赏——唯一共享的是状态码，因此共享一个文件是共享名字而不是
 * 共享行为。
 *
 * @module @veren/forum/article-store
 */

import type { EntityManager } from '@veren/orm'
import type { ArticleDraft, ArticleEdit, ArticleFacts } from '@veren/forum-publish'
import type { ArticleId, MemberId } from '@veren/forum-domain'

/** The numeric code each status stores (data.md §3.1). 每种状态存储的数字码。 */
export const ARTICLE_STATUS = { published: 0, deleted: 1, pendingReview: 2 } as const

/**
 * Translate a stored status code into the design's name.
 * @param stored - the stored value.
 * @returns the status name.
 */
export function articleStatusOf(stored: unknown): ArticleFacts['status'] {
  const code = Number(stored ?? 0)
  if (code === ARTICLE_STATUS.deleted) return 'deleted'
  if (code === ARTICLE_STATUS.pendingReview) return 'pendingReview'
  return 'published'
}

/**
 * Read one article's mutable facts.
 * @param manager - the entity manager.
 * @param id - the article id.
 * @returns the facts, or `undefined`.
 */
export async function readArticleFacts(manager: EntityManager, id: string): Promise<ArticleFacts | undefined> {
  const row = await manager.findOne('Article', { where: { id } as never })
  if (row === null || row === undefined) return undefined
  const stored = row as Record<string, unknown>
  return {
    id: String(stored.id) as ArticleId,
    authorId: String(stored.author_id) as MemberId,
    status: articleStatusOf(stored.status),
  }
}

/**
 * Soft-delete an article.
 * @param manager - the entity manager.
 * @param id - the article id.
 * @param now - the instant.
 * @returns the deleted facts.
 */
export async function removeArticle(manager: EntityManager, id: string, now: number): Promise<ArticleFacts> {
  const facts = await readArticleFacts(manager, id)
  if (facts === undefined) throw new Error(`forum: article ${id} does not exist`)
  await manager.update('Article', { id }, { status: ARTICLE_STATUS.deleted, update_time: now })
  return { ...facts, status: 'deleted' }
}

/**
 * Publish a pending article.
 * @param manager - the entity manager.
 * @param id - the article id.
 * @param now - the instant.
 * @returns the published facts.
 */
export async function approveArticle(manager: EntityManager, id: string, now: number): Promise<ArticleFacts> {
  const facts = await readArticleFacts(manager, id)
  if (facts === undefined) throw new Error(`forum: article ${id} does not exist`)
  await manager.update('Article', { id }, { status: ARTICLE_STATUS.published, update_time: now })
  return { ...facts, status: 'published' }
}

/**
 * Insert one article.
 *
 * A separate insert from the topic one on purpose: an article has no category, vote or bounty,
 * so sharing the topic insert would mean writing zeroes into six columns and meaning none of
 * them.
 * 插入一篇文章。刻意与话题插入分开：文章没有节点、投票与悬赏，共用话题插入意味着往六列里写零而其中没有一列有意义。
 * @param manager - the entity manager.
 * @param draft - the assembled article.
 * @returns the written facts.
 */
export async function insertArticle(manager: EntityManager, draft: ArticleDraft): Promise<ArticleFacts> {
  const id = String(draft.id)
  await manager.insert('Article', {
    id,
    author_id: String(draft.authorId),
    title: draft.title,
    summary: draft.summary,
    content: draft.content,
    content_type: draft.contentType,
    cover: draft.cover ?? null,
    source_url: draft.sourceUrl ?? null,
    status: ARTICLE_STATUS[draft.status as keyof typeof ARTICLE_STATUS],
    view_count: 0,
    comment_count: 0,
    like_count: 0,
    create_time: Number(draft.at),
    update_time: Number(draft.at),
  })
  const facts = await readArticleFacts(manager, id)
  if (facts === undefined) throw new Error(`forum: article ${id} vanished during an insert`)
  return facts
}

/**
 * Apply one article edit.
 * @param manager - the entity manager.
 * @param id - the article id.
 * @param patch - the fields to write.
 * @param now - the instant.
 * @returns the updated facts.
 */
export async function editArticle(
  manager: EntityManager,
  id: string,
  patch: ArticleEdit,
  now: number,
): Promise<ArticleFacts> {
  const values: Record<string, unknown> = { update_time: now }
  if (patch.title !== undefined) values.title = patch.title
  if (patch.summary !== undefined) values.summary = patch.summary
  if (patch.content !== undefined) values.content = patch.content
  if (patch.cover !== undefined) values.cover = patch.cover
  if (patch.sourceUrl !== undefined) values.source_url = patch.sourceUrl
  await manager.update('Article', { id }, values)
  const facts = await readArticleFacts(manager, id)
  if (facts === undefined) throw new Error(`forum: article ${id} does not exist`)
  return facts
}
