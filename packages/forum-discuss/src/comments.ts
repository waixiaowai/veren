/**
 * Comments and replies: the two-level thread the design allows.
 *
 * discuss.md §2 is specific about the shape — a comment answers a topic, an
 * article or another comment, and a reply to a reply is refused rather than
 * silently flattened — because a thread that can go arbitrarily deep has no
 * stable cursor and no readable order. The counters are maintained in the same
 * transaction as the row, so a reply can never exist that nobody counted.
 *
 * 评论与回复：设计允许的两级楼。discuss.md §2 对形状有明确要求——评论回答话题、文章或另一条评论，而对回复
 * 的回复被拒绝而不是被悄悄压平——因为能无限加深的楼既没有稳定游标也没有可读顺序。计数与行在同一事务中维护，
 * 因此不可能存在一条没人计数的回复。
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

/** The deepest nesting the forum allows: a reply to a comment, never deeper. 论坛允许的最大嵌套：对评论的回复，不再更深。 */
export const MAX_COMMENT_DEPTH = 2

/** Longest accepted comment body. 评论正文最大长度。 */
export const COMMENT_MAX_CHARS = 5_000

/** What a member submits to write a comment. 成员提交的评论请求。 */
export interface CommentInput {
  readonly principal: Principal
  readonly target: CommentTarget
  /** The post the thread belongs to; every comment records it. 整楼所属的帖子；每条评论都记录它。 */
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

  if (input.target.kind === 'comment') await assertReplyDepth(deps.store, input.target.id)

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
  })
  return { id: stored.id, delivered: false }
}

/**
 * Refuse a reply that would nest deeper than the forum allows.
 *
 * The parent depth is read rather than inferred from the target kind, because a
 * top-level comment and a second-level reply are both "a comment" from the
 * client's point of view.
 * 拒绝会超出论坛允许嵌套深度的回复。父级层级是读出来的而不是从目标种类推断的，因为在客户端看来，一级评论
 * 与二级回复都是「一条评论」。
 * @param store - persistence.
 * @param parentId - the comment being answered.
 * @throws ForumError - generic when the parent is missing or already at the leaf.
 */
async function assertReplyDepth(store: DiscussStore, parentId: string): Promise<void> {
  const parent = await store.commentFacts(asCommentId(parentId))
  if (parent === undefined) throw domainError('被回复的评论不存在')
  if (parent.depth >= MAX_COMMENT_DEPTH) throw domainError('不支持更深层的回复')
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
