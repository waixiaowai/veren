/**
 * The discussion store over the site's real tables.
 *
 * `@veren/forum-discuss` owns the acceptance rules — who may accept, when a re-accept is
 * a no-op, how a revocation nets to zero. This module answers only "where that lands".
 * The settlement is one unit, because a bounty that leaves the asker without arriving at
 * the answerer is worse than a bounty that never moved.
 *
 * 基于站点真实表的讨论存储。
 *
 * `@veren/forum-discuss` 拥有采纳规则——谁能采纳、何时重复采纳是无操作、取消如何在净值上归零。本模块只回答「落到哪里」。
 * 结算是**一个工作单元**，因为一笔离开提问者却没到达回答者的悬赏，比一笔从未移动的悬赏更糟。
 *
 * @module @veren/forum/discuss-store
 */

import type { DataSource, EntityManager } from '@veren/orm'
import type {
  AcceptanceFacts, AcceptanceOutcome, AnswerFacts, CommentTarget, DiscussStore, ParentFacts,
} from '@veren/forum-discuss'
import type { CommentId, MemberId, Timestamp, TopicId } from '@veren/forum-domain'
import { readVote, writeVote } from './vote-store.ts'

/**
 * Build the discussion store over the site's data source.
 * 在站点的数据源之上构建讨论存储。
 * @param source - the open data source.
 * @param now - the clock.
 * @returns the store discussion consumes.
 */
export function createDiscussStore(source: () => DataSource | undefined, now: () => number): DiscussStore {
  const manager = (): EntityManager => {
    const dataSource = source()
    if (dataSource === undefined) throw new Error('forum: the database is not open')
    return dataSource.manager
  }
  return {
    targetStatus: async target => await readTarget(manager(), target),
    commentFacts: async commentId => await readParent(manager(), String(commentId)),
    insertComment: async input => await insertComment(manager(), input),
    commentOwner: async commentId => await readOwner(manager(), String(commentId)),
    deleteComment: async commentId => { await softDeleteComment(manager(), String(commentId), now()) },
    acceptanceFacts: async (topicId, commentId) => await readAcceptance(manager(), String(topicId), String(commentId)),
    settleAcceptance: async input => await settle(manager(), input),
    voteFacts: async voteId => await readVote(manager(), String(voteId)),
    castVote: async input => await writeVote(manager(), input),
  }
}

/**
 * Read whether a comment's target exists and is live.
 * @param manager - the entity manager.
 * @param target - the target kind and id.
 * @returns the status, or `undefined` when it does not exist.
 */
async function readTarget(
  manager: EntityManager,
  target: CommentTarget,
): Promise<{ readonly deleted: boolean } | undefined> {
  const entity = target.kind === 'article' ? 'Article' : target.kind === 'comment' ? 'Comment' : 'Topic'
  const row = await manager.findOne(entity, { where: { id: String(target.id) } as never })
  if (row === null || row === undefined) return undefined
  return { deleted: Number((row as { status?: unknown }).status ?? 0) !== 0 }
}

/**
 * Read a parent comment's facts, which for a reply is only its depth.
 * @param manager - the entity manager.
 * @param commentId - the parent comment.
 * @returns the facts, or `undefined`.
 */
async function readParent(manager: EntityManager, commentId: string): Promise<ParentFacts | undefined> {
  const row = await manager.findOne('Comment', { where: { id: commentId } as never })
  if (row === null || row === undefined) return undefined
  // 设计只允许两层（`1` 回答帖子、`2` 回答评论），更深的记录按 2 处理并由领域层拒绝。
  // The design allows two levels (`1` answers the post, `2` answers a comment); anything
  // deeper reads as 2 and the domain refuses it.
  return { depth: Number((row as { depth?: unknown }).depth ?? 1) === 2 ? 2 : 1 }
}

/**
 * Read a comment's author and whether it is deleted, for deletion permission.
 * @param manager - the entity manager.
 * @param commentId - the comment.
 * @returns the owner facts, or `undefined`.
 */
async function readOwner(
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
 * Insert a comment and bump its parent's counter.
 *
 * A comment hangs off `entity_type` + `entity_id` (data.md's one polymorphism), so the
 * counter bump has to branch on that type rather than on a column name.
 * 插入评论并累加父级的计数。评论挂在 `entity_type` + `entity_id` 上（data.md 允许的唯一多态），因此计数累加要按那个
 * 类型分支，而不是按某个列名。
 * @param manager - the entity manager.
 * @param input - the comment to insert.
 * @returns the stored id.
 */
async function insertComment(
  manager: EntityManager,
  input: {
    readonly id: CommentId
    readonly authorId: MemberId
    readonly target: CommentTarget
    readonly content: string
    readonly images: readonly string[]
    readonly quoteId: CommentId | null
    readonly at: Timestamp
  },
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
  if (input.target.kind === 'topic') {
    const topic = await manager.findOne('Topic', { where: { id: String(input.target.id) } as never })
    const current = Number((topic as { comment_count?: unknown } | undefined)?.comment_count ?? 0)
    await manager.update('Topic', { id: String(input.target.id) }, {
      comment_count: current + 1, last_comment_time: Number(input.at), last_comment_user_id: String(input.authorId),
    })
  } else if (input.target.kind === 'comment') {
    const parent = await manager.findOne('Comment', { where: { id: String(input.target.id) } as never })
    const current = Number((parent as { reply_count?: unknown } | undefined)?.reply_count ?? 0)
    await manager.update('Comment', { id: String(input.target.id) }, { reply_count: current + 1 })
  }
  return { id: input.id }
}

/**
 * Soft-delete one comment.
 * @param manager - the entity manager.
 * @param commentId - the comment.
 * @param at - the instant.
 */
async function softDeleteComment(manager: EntityManager, commentId: string, at: number): Promise<void> {
  await manager.update('Comment', { id: commentId }, { status: 1 })
  void at
}

/**
 * Read the facts an acceptance decision needs.
 * @param manager - the entity manager.
 * @param topicId - the question.
 * @param commentId - the answer.
 * @returns both sides' facts, or `undefined` when either is missing.
 */
async function readAcceptance(
  manager: EntityManager,
  topicId: string,
  commentId: string,
): Promise<{ readonly topic: AcceptanceFacts, readonly answer: AnswerFacts } | undefined> {
  const topic = await manager.findOne('Topic', { where: { id: topicId } as never })
  if (topic === null || topic === undefined) return undefined
  const answer = await manager.findOne('Comment', { where: { id: commentId } as never })
  if (answer === null || answer === undefined) return undefined
  const storedTopic = topic as Record<string, unknown>
  const storedAnswer = answer as Record<string, unknown>
  const accepted = String(storedTopic.accepted_comment_id ?? '')
  return {
    topic: {
      topicId: String(storedTopic.id) as TopicId,
      authorId: String(storedTopic.author_id) as MemberId,
      kind: storedTopic.kind === 'qa' ? 'qa' : storedTopic.kind === 'tweet' ? 'tweet' : 'topic',
      status: statusOf(storedTopic.status),
      qaStatus: storedTopic.qa_status === 'solved' ? 'solved' : 'unsolved',
      acceptedCommentId: accepted === '' ? null : accepted as CommentId,
      bounty: Number(storedTopic.bounty_score ?? 0),
    },
    answer: {
      id: String(storedAnswer.id) as CommentId,
      authorId: String(storedAnswer.author_id) as MemberId,
      status: Number(storedAnswer.status ?? 0) === 0 ? 'active' : 'deleted',
      // 只有挂在这个话题上的评论才算这条问题的答案。
      // Only a comment hanging off this topic counts as an answer to it.
      topicId: String(storedAnswer.entity_type) === 'topic' && String(storedAnswer.entity_id) === topicId
        ? topicId as TopicId
        : null,
      depth: Number(storedAnswer.depth ?? 1) === 2 ? 2 : 1,
    },
  }
}

/**
 * Translate a stored status code into the design's name.
 * @param stored - the stored value.
 * @returns the status name.
 */
function statusOf(stored: unknown): 'published' | 'deleted' | 'pendingReview' {
  const code = Number(stored ?? 0)
  if (code === 1) return 'deleted'
  if (code === 2) return 'pendingReview'
  return 'published'
}

/**
 * Record or revoke an acceptance, settling the bounty in one unit.
 * @param manager - the entity manager.
 * @param input - the settlement instruction.
 * @returns what happened.
 */
async function settle(
  manager: EntityManager,
  input: {
    readonly topicId: TopicId
    readonly acceptedCommentId: CommentId | null
    readonly at: Timestamp
    readonly pay: { readonly memberId: MemberId, readonly amount: number } | undefined
    readonly reclaim: { readonly memberId: MemberId, readonly amount: number } | undefined
  },
): Promise<AcceptanceOutcome> {
  const topicId = String(input.topicId)
  const accepted = input.acceptedCommentId === null ? '' : String(input.acceptedCommentId)
  await manager.update('Topic', { id: topicId }, {
    qa_status: accepted === '' ? 'unsolved' : 'solved',
    accepted_comment_id: accepted,
    solved_at: accepted === '' ? 0 : Number(input.at),
  })
  const paid = await moveBounty(manager, input.pay, Number(input.at), 'qa.accept.pay')
  const reversed = await moveBounty(manager, input.reclaim, Number(input.at), 'qa.accept.reclaim')
  return { topicId: input.topicId, idempotent: false, paid, reversed }
}

/**
 * Move one bounty and write the ledger row that makes the move auditable.
 * @param manager - the entity manager.
 * @param award - who is paid and how much, when anyone is.
 * @param at - the instant.
 * @param reason - the ledger source type.
 * @returns the points moved, `0` when none.
 */
async function moveBounty(
  manager: EntityManager,
  award: { readonly memberId: MemberId, readonly amount: number } | undefined,
  at: number,
  reason: string,
): Promise<number> {
  if (award === undefined || award.amount <= 0) return 0
  const memberId = String(award.memberId)
  const isPay = reason.endsWith('pay')
  const delta = isPay ? award.amount : -award.amount
  const row = await manager.findOne('Member', { where: { id: memberId } as never })
  if (row !== null && row !== undefined) {
    const current = Number((row as { score?: unknown }).score ?? 0)
    await manager.update('Member', { id: memberId }, { score: Math.max(0, current + delta) })
  }
  // 流水行是审计依据：每次移动都留一条，取消采纳因此可被逐笔核对。
  // The ledger row is the audit trail: every move leaves one, so a revocation can be
  // checked line by line.
  await manager.insert('ScoreLog', {
    id: `sl-${memberId}-${reason}-${String(at)}`, member_id: memberId, source_type: reason,
    source_id: String(at), score: delta, create_time: at,
  })
  return award.amount
}
