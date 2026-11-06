/**
 * Comments and replies: the nested thread the design allows.
 *
 * discuss.md §2 is specific about the shape — a comment answers a topic, an
 * article or another comment — and the thread is a tree: a reply sits one level
 * below the comment it answers, up to a fixed cap, so a thread that can grow
 * without bound still has a readable order. The counters are maintained in the
 * same transaction as the row, so a reply can never exist that nobody counted.
 *
 * 评论与回复：设计允许的嵌套楼层。
 *
 * discuss.md §2 对形状有明确要求——评论回答话题、文章或另一条评论——而楼层是一棵树：一条回复比它回答的评论低一层，
 * 直到一个固定的上限，因此即使能无限增长的楼层仍有可读顺序。计数与行在同一事务中维护，因此不可能存在一条没人计数的回复。
 *
 * @module @veren/forum-discuss/comments
 */

import { assertWritable } from '@veren/forum-account'
import type { Principal } from '@veren/forum-access'
import {
  asCommentId, domainError, ForumError,
  type CommentId, type Timestamp,
} from '@veren/forum-domain'
import type { CommentTarget, DiscussStore, IdMinter } from './ports.ts'

/** The deepest nesting the forum allows: a reply to a comment ten levels down, never deeper. 论坛允许的最大嵌套：回复第十层的评论，不再更深。 */
export const MAX_COMMENT_DEPTH = 10

/** Longest accepted comment body. 评论正文最大长度。 */
export const COMMENT_MAX_CHARS = 5_000

/** What a member submits to write a comment. 成员提交的评论请求。 */
export interface CommentInput {
  readonly principal: Principal
  readonly target: CommentTarget
  /**
   * The post the client believes it is writing under; every comment records it.
   *
   * It is advisory: the server derives the real thread from the target and the parent
   * chain, so a reply never lands in the thread the client named.
   * 客户端以为在写的那篇帖子；每条评论都记录它。它只是参考：服务端从目标与父链推导真实的楼层，
   * 因此一条回复绝不会落到客户端点名的楼层里。
   */
  readonly postId: string
  readonly content: string
  readonly images?: readonly string[] | undefined
  /** The comment being quoted, or `null`. 被引用的评论，或 `null`。 */
  readonly quoteId?: CommentId | null | undefined
  readonly ip: string
  readonly now: Timestamp
}

/** The seams comment writing needs. 写评论所需的接缝。 */
export interface CommentDeps {
  readonly store: DiscussStore
  readonly mintId: IdMinter
  /**
   * The moderation gate for comments: it can only pass or reject, never divert
   * to review, because comments have no review queue (trust.md key decision 4).
   * 评论的治理门：它只能通过或拒绝，永不转审核，因为评论没有审核队列（trust.md 关键决策 4）。
   */
  readonly gateComment: (input: {
    readonly principal: Principal
    readonly content: string
    readonly ip: string
    readonly now: Timestamp
  }) => Promise<{ readonly decision: 'pass' } | { readonly decision: 'reject'; readonly error: ForumError }>
}

/** What one comment write produced. 一次评论写入产生了什么。 */
export interface CommentOutcome {
  readonly id: CommentId
  readonly delivered: boolean
}

/**
 * Write one comment or reply.
 *
 * The order matches discuss.md §4: eligibility, shape, target existence, parent
 * depth, admission, then the single transactional write. A rejection at any step
 * leaves no row and no counter change.
 * 写一条评论或回复。顺序与 discuss.md §4 一致：资格、形状、目标存在、父级层级、准入，然后是唯一一次事务写入。
 * 任一步拒绝都不留行、不动计数。
 * @param deps - store, id minter and the comment gate.
 * @param input - the submission.
 * @returns the stored comment.
 * @throws ForumError - `1`/`1001`/`1002`/`1003` for member state, generic for domain rules.
 */
export async function writeComment(deps: CommentDeps, input: CommentInput): Promise<CommentOutcome> {
  assertWritable(input.principal, input.now)
  const content = input.content.trim()
  if (content === '') throw domainError('评论不能为空', { field: 'content' })
  if ([...content].length > COMMENT_MAX_CHARS) {
    throw domainError(`评论不得超过 ${COMMENT_MAX_CHARS} 字符`, { field: 'content' })
  }

  const target = await deps.store.targetStatus(input.target)
  if (target === undefined || target.deleted) throw domainError('目标内容不存在或已删除')

  const place = await placementOf(deps.store, input.target)

  const admission = await deps.gateComment({
    principal: input.principal, content, ip: input.ip, now: input.now,
  })
  if (admission.decision === 'reject') throw admission.error

  const stored = await deps.store.insertComment({
    id: asCommentId(deps.mintId('c')),
    authorId: input.principal.memberId,
    target: input.target,
    content,
    images: input.images ?? [],
    quoteId: input.quoteId ?? null,
    at: input.now,
    depth: place.depth,
    postId: place.postId,
  })
  return { id: stored.id, delivered: false }
}

/**
 * Read where a comment will sit: its depth and the post its thread hangs off.
 *
 * A root comment sits on the post the client named. A reply sits one level below the
 * comment it answers, in the thread that comment lives in — the client's `postId` is
 * never consulted for a reply, so a reply cannot be moved into another thread.
 *
 * The parent depth is read rather than inferred from the target kind, because a
 * top-level comment and a reply are both "a comment" from the client's point of view.
 * 读取一条评论将落在哪里：它的层级与所在楼层挂靠的帖子。根评论落在客户端点名的帖子上；回复比它回答的评论低一层，
 * 落在那条评论所在的楼层——回复从不看客户端的 `postId`，因此回复无法被挪到别的楼层。
 *
 * 父级层级是读出来的而不是从目标种类推断的，因为在客户端看来，一级评论与二级回复都是「一条评论」。
 * @param store - persistence.
 * @param target - where the comment will be written.
 * @returns the depth and the thread's post id.
 * @throws ForumError - generic when the parent is missing or already at the cap.
 */
async function placementOf(
  store: DiscussStore,
  target: CommentTarget,
): Promise<{ readonly depth: number, readonly postId: string }> {
  if (target.kind !== 'comment') return { depth: 1, postId: target.id }
  const parent = await store.commentFacts(asCommentId(target.id))
  if (parent === undefined) throw domainError('被回复的评论不存在')
  if (parent.depth >= MAX_COMMENT_DEPTH) throw domainError('不支持更深层的回复')
  return { depth: parent.depth + 1, postId: parent.postId }
}

/**
 * Soft-delete one comment.
 *
 * The author may always delete their own; anyone else needs the comment-delete
 * code, which is the same code the console's moderation uses — one rule, one
 * place (permissions.md §3).
 * 软删除一条评论。作者永远可以删除自己的；其他人需要评论删除权限码，与运营台治理用的是同一个码——一条规则，
 * 一处实现（permissions.md §3）。
 * @param store - persistence.
 * @param input - who is deleting what.
 * @throws ForumError - `2` when not allowed, generic when the comment is missing.
 */
export async function deleteComment(
  store: DiscussStore,
  input: { readonly principal: Principal; readonly commentId: CommentId },
): Promise<void> {
  const facts = await store.commentOwner(input.commentId)
  if (facts === undefined || facts.deleted) throw domainError('评论不存在')
  const isAuthor = facts.authorId === input.principal.memberId
  const canModerate = input.principal.permissions.includes('dashboard.comment.delete')
    || input.principal.roles.includes('owner')
  if (!isAuthor && !canModerate) throw new ForumError('noPermission', '没有操作权限')
  await store.deleteComment(input.commentId)
}
