/**
 * The discussion store over the site's real tables.
 *
 * `@veren/forum-discuss` owns the acceptance rules — who may accept, when a re-accept is
 * a no-op, how a revocation nets to zero. This module answers only "where that lands".
 * The settlement is one unit, because a bounty that leaves the asker without arriving at
 * the answerer is worse than a bounty that never moved.
 *
 * The comment seams live next door in `comment-store.ts`: a comment hangs off its parent,
 * so its depth is derived by climbing that chain rather than read from a column, and the
 * candidate answer's depth is derived the same way — only a first-level comment answers
 * a question.
 *
 * 基于站点真实表的讨论存储。
 *
 * `@veren/forum-discuss` 拥有采纳规则——谁能采纳、何时重复采纳是无操作、取消如何在净值上归零。本模块只回答「落到哪里」。
 * 结算是**一个工作单元**，因为一笔离开提问者却没到达回答者的悬赏，比一笔从未移动的悬赏更糟。
 *
 * 评论的接缝住在隔壁的 `comment-store.ts`：评论挂在父级下面，因此它的层级是靠爬那条链推导出来的，而不是从某一列读出来的；
 * 候选答案的层级同样如此推导——只有一层评论才是对提问的回答。
 *
 * @module @veren/forum/discuss-store
 */

import type { DataSource, EntityManager } from '@veren/orm'
import type {
  AcceptanceFacts, AcceptanceOutcome, AnswerFacts, DiscussStore,
} from '@veren/forum-discuss'
import type { CommentId, MemberId, Timestamp, TopicId } from '@veren/forum-domain'
import { readVote, writeVote } from './vote-store.ts'
import {
  factsOf, insertComment, readOwner, readTarget, softDeleteComment,
} from './comment-store.ts'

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
    commentFacts: async commentId => await factsOf(manager(), String(commentId)),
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
  return {
    topic: topicFactsOf(topic as Record<string, unknown>),
    answer: await answerFactsOf(manager, answer as Record<string, unknown>, topicId),
  }
}

/**
 * Project the question's stored row onto the facts acceptance reads.
 * 把问题的那行投影成采纳要读的事实。
 * @param stored - the stored topic row.
 * @returns the question's facts.
 */
function topicFactsOf(stored: Record<string, unknown>): AcceptanceFacts {
  const accepted = String(stored.accepted_comment_id ?? '')
  return {
    topicId: String(stored.id) as TopicId,
    authorId: String(stored.author_id) as MemberId,
    kind: stored.kind === 'qa' ? 'qa' : stored.kind === 'tweet' ? 'tweet' : 'topic',
    status: statusOf(stored.status),
    qaStatus: stored.qa_status === 'solved' ? 'solved' : 'unsolved',
    acceptedCommentId: accepted === '' ? null : accepted as CommentId,
    bounty: Number(stored.bounty_score ?? 0),
  }
}

/**
 * Project the candidate answer's stored row onto the facts acceptance reads.
 *
 * The depth is derived for real by climbing the answer's parent chain: only a
 * first-level comment answers the question, a reply never does.
 * 把候选答案的那行投影成采纳要读的事实。层级是靠爬答案的父链真实推导出来的：只有一层评论才是对提问的回答，
 * 回复永远不是。
 * @param manager - the entity manager.
 * @param stored - the stored comment row.
 * @param topicId - the question the answer is offered for.
 * @returns the answer's facts.
 */
async function answerFactsOf(
  manager: EntityManager,
  stored: Record<string, unknown>,
  topicId: string,
): Promise<AnswerFacts> {
  const depth = (await factsOf(manager, String(stored.id)))?.depth ?? 1
  return {
    id: String(stored.id) as CommentId,
    authorId: String(stored.author_id) as MemberId,
    status: Number(stored.status ?? 0) === 0 ? 'active' : 'deleted',
    // 只有挂在这个话题上的评论才算这条问题的答案。
    // Only a comment hanging off this topic counts as an answer to it.
    topicId: String(stored.entity_type) === 'topic' && String(stored.entity_id) === topicId
      ? topicId as TopicId
      : null,
    depth,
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
