/**
 * The comment seams of the discussion store: what a comment hangs off, how deep it sits
 * and which counters it moves.
 *
 * The forum stores a reply the polymorphic way `data.md` fixes — `entity_type` plus
 * `entity_id` — so a reply names its parent in `entity_id` and says so in `entity_type`.
 * Everything this module derives (a comment's depth, the post its thread hangs off) is
 * therefore climbed out of that chain rather than read from a column.
 *
 * 讨论存储的评论接缝：评论挂靠什么、它有多深、它动哪些计数。
 *
 * 论坛按 `data.md` 规定的方式存储回复——`entity_type` 加 `entity_id`——因此一条回复在 `entity_id`
 * 里点名它的父级，并用 `entity_type` 说明这一点。因此本模块推导出的每一样东西（评论的层级、它所在楼层挂靠的
 * 帖子）都是从那条链上爬出来的，而不是从某一列读出来的。
 *
 * @module @veren/forum/comment-store
 */

import type { EntityManager } from '@veren/orm'
import type { CommentTarget, ParentFacts } from '@veren/forum-discuss'
import type { CommentId, MemberId, Timestamp } from '@veren/forum-domain'

/** The largest number of ancestors one climb may pass before it gives up. 一次向上攀爬在放弃前最多经过的祖先数。 */
const WALK_LIMIT = 64

/** What one comment write carries into the store. 一次评论写入带进存储的内容。 */
export interface CommentInsert {
  readonly id: CommentId
  readonly authorId: MemberId
  readonly target: CommentTarget
  readonly content: string
  readonly images: readonly string[]
  readonly quoteId: CommentId | null
  readonly at: Timestamp
  /** The depth the domain derived from the parent: `1` for a root. 领域层从父级推导出的层级：根评论为 `1`。 */
  readonly depth: number
  /** The post the thread hangs off, derived from the parent — never from the client. 楼层挂靠的帖子，由父级推导——绝不取自客户端。 */
  readonly postId: string
}

/**
 * Read whether a comment's target exists and is live.
 * @param manager - the entity manager.
 * @param target - the target kind and id.
 * @returns the status, or `undefined` when it does not exist.
 */
export async function readTarget(
  manager: EntityManager,
  target: CommentTarget,
): Promise<{ readonly deleted: boolean } | undefined> {
  const entity = target.kind === 'article' ? 'Article' : target.kind === 'comment' ? 'Comment' : 'Topic'
  const row = await manager.findOne(entity, { where: { id: String(target.id) } as never })
  if (row === null || row === undefined) return undefined
  return { deleted: Number((row as { status?: unknown }).status ?? 0) !== 0 }
}

/**
 * Read one comment's own depth and the post its thread hangs off, by climbing its
 * parent chain.
 *
 * The chain is climbed one row at a time: a row whose `entity_type` is not `comment` is
 * the root of its thread, and everything below it is one level deeper. The visited set
 * makes a corrupted chain safe — it stops instead of looping forever.
 * 读出一条评论自己的层级与所在楼层挂靠的帖子，方法是沿它的父链向上爬。
 *
 * 这条链是一行一行爬上去的：`entity_type` 不是 `comment` 的行是它所在楼层的根，而它下面的一切都深一层。visited
 * 集合让被损坏的链是安全的——它停下而不是永远循环。
 * @param manager - the entity manager.
 * @param commentId - the comment.
 * @returns the facts, or `undefined` when the chain is broken or cyclic.
 */
export async function factsOf(manager: EntityManager, commentId: string): Promise<ParentFacts | undefined> {
  let currentId = commentId
  let depth = 1
  const visited = new Set<string>()
  while (depth <= WALK_LIMIT) {
    if (visited.has(currentId)) return undefined
    visited.add(currentId)
    const row = await manager.findOne('Comment', { where: { id: currentId } as never })
    if (row === null || row === undefined) return undefined
    const stored = row as { entity_type?: unknown, entity_id?: unknown }
    if (String(stored.entity_type ?? '') !== 'comment') {
      return { depth, postId: String(stored.entity_id ?? '') }
    }
    depth += 1
    currentId = String(stored.entity_id ?? '')
  }
  return { depth, postId: '' }
}

/**
 * Read a comment's author and whether it is deleted, for deletion permission.
 * @param manager - the entity manager.
 * @param commentId - the comment.
 * @returns the owner facts, or `undefined`.
 */
export async function readOwner(
  manager: EntityManager,
  commentId: string,
): Promise<{ readonly authorId: MemberId, readonly deleted: boolean } | undefined> {
  const row = await manager.findOne('Comment', { where: { id: commentId } as never })
  if (row === null || row === undefined) return undefined
  const stored = row as Record<string, unknown>
  return {
    authorId: String(stored.author_id) as MemberId,
    deleted: Number(stored.status ?? 0) !== 0,
  }
}

/**
 * Insert a comment and count it.
 *
 * A comment hangs off `entity_type` + `entity_id` (data.md's one polymorphism), so the
 * row is written the way the design says. The thread's post is counted for every
 * comment, root or reply, so a topic's comment count is the number of comments its
 * thread really holds.
 * 插入评论并为它计数。
 *
 * 评论挂在 `entity_type` + `entity_id` 上（data.md 允许的唯一多态），因此这一行按设计规定的方式写入。所在楼层的
 * 帖子对每一条评论都要计数——无论根评论还是回复——因此一个话题的评论数就是它的楼层真正包含的评论数。
 * @param manager - the entity manager.
 * @param input - the comment to insert.
 * @returns the stored id.
 */
export async function insertComment(
  manager: EntityManager,
  input: CommentInsert,
): Promise<{ readonly id: CommentId }> {
  await manager.insert('Comment', {
    id: String(input.id),
    author_id: String(input.authorId),
    entity_type: String(input.target.kind),
    entity_id: String(input.target.id),
    content: String(input.content),
    image_list: JSON.stringify(input.images ?? []),
    content_type: 'text',
    quote_id: input.quoteId === null ? '' : String(input.quoteId),
    like_count: 0,
    reply_count: 0,
    status: 0,
    ip: '',
    ip_location: '',
    create_time: Number(input.at),
  })
  await countComment(manager, input)
  return { id: input.id }
}

/**
 * Count a new comment: its immediate parent when it is a reply, and always the post its
 * thread hangs off.
 * 统计一条新评论：当它是回复时算它的直接父级，而所在楼层挂靠的帖子总是要算。
 * @param manager - the entity manager.
 * @param input - the comment that was written.
 */
async function countComment(manager: EntityManager, input: CommentInsert): Promise<void> {
  // 层级由领域层推导出来：只有深于根的评论才给直接父级加回复数。
  // The depth is derived by the domain: only a comment below the root bumps its parent.
  if (input.depth > 1) await bumpParentReplies(manager, String(input.target.id))
  await bumpPostCount(manager, input.postId, Number(input.at), String(input.authorId))
}

/**
 * Bump the reply count of a comment's immediate parent.
 * 给一条评论的直接父级加一次回复数。
 * @param manager - the entity manager.
 * @param parentId - the parent comment.
 */
async function bumpParentReplies(manager: EntityManager, parentId: string): Promise<void> {
  const parent = await manager.findOne('Comment', { where: { id: parentId } as never })
  const current = Number((parent as { reply_count?: unknown } | undefined)?.reply_count ?? 0)
  await manager.update('Comment', { id: parentId }, { reply_count: current + 1 })
}

/**
 * Bump the counters of the post a thread hangs off: the comment count, the last comment
 * time and the member who wrote it.
 * 给一条楼层挂靠的帖子加计数：评论数、最后回复时间与写下它的人。
 * @param manager - the entity manager.
 * @param postId - the post.
 * @param at - the instant of the comment.
 * @param authorId - the comment's author.
 */
async function bumpPostCount(manager: EntityManager, postId: string, at: number, authorId: string): Promise<void> {
  // 驱动交回的行是 `EntityValues`（索引签名，字段为 `unknown`），因此计数直接读得出，不必断言成任何形状。
  // The driver hands back `EntityValues` (an index signature, fields `unknown`), so the counter
  // reads straight out of it — no cast into an invented shape.
  const topic = await manager.findOne('Topic', { where: { id: postId } as never })
  if (topic !== null && topic !== undefined) {
    const current = Number(topic.comment_count ?? 0)
    await manager.update('Topic', { id: postId }, {
      comment_count: current + 1, last_comment_time: at, last_comment_user_id: authorId,
    })
    return
  }
  const article = await manager.findOne('Article', { where: { id: postId } as never })
  if (article === null || article === undefined) return
  const current = Number(article.comment_count ?? 0)
  await manager.update('Article', { id: postId }, { comment_count: current + 1 })
}

/**
 * Soft-delete one comment.
 * @param manager - the entity manager.
 * @param commentId - the comment.
 * @param at - the instant.
 */
export async function softDeleteComment(manager: EntityManager, commentId: string, at: number): Promise<void> {
  await manager.update('Comment', { id: commentId }, { status: 1 })
  void at
}
