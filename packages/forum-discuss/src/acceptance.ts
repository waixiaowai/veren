/**
 * Acceptance: the only entry point through which a question's bounty is ever
 * paid, and the reverse through which it is taken back.
 *
 * discuss.md's key decisions are what shape this file. Acceptance is the *only*
 * settlement entry (publishing and editing cannot pay), state and ledger commit
 * together (a solved question that never paid is impossible), and acceptance
 * short-circuits on "already accepted this answer" so a retried request pays
 * once. Revoking writes a reverse entry, which is the design's answer to the
 * known gap where cancelling used to leave the points behind.
 *
 * 采纳：问答悬赏被支付的唯一入口，以及被收回的反向入口。
 *
 * 塑造本文件的是 discuss.md 的关键决策：采纳是**唯一**结算入口（发布与编辑都不能付款）、状态与流水同事务
 * （已解决却从未付钱的问答不可能存在）、采纳以「已采纳该答案」短路，因此重试的请求只付一次。取消采纳写一条
 * 反向流水，这正是设计对一个已知缺陷的回答——过去取消采纳会让积分留在原地。
 *
 * @module @veren/forum-discuss/acceptance
 */

import type { Principal } from '@veren/forum-access'
import {
  asCommentId, asTopicId, domainError, ForumError,
  type CommentId, type MemberId, type Timestamp, type TopicId,
} from '@veren/forum-domain'
import type { AcceptanceOutcome, DiscussStore } from './ports.ts'

/** Why an acceptance is being requested. 为什么请求采纳。 */
export interface AcceptInput {
  readonly principal: Principal
  readonly topicId: TopicId
  readonly commentId: CommentId
  readonly now: Timestamp
}

/**
 * Accept one answer on a question.
 *
 * The permission rule is the one discuss.md states: the asker, or an
 * administrator with the question-verdict code — never the answer's author, and
 * never a plain bystander.
 * 在问答上采纳一个答案。权限规则就是 discuss.md 陈述的那条：题主，或持有问答改判码的管理员——绝不是答案
 * 作者，也绝不是普通旁观者。
 * @param store - persistence.
 * @param input - who accepts what.
 * @returns what was settled.
 * @throws ForumError - `2` without the right, generic for a missing or ineligible target.
 */
export async function acceptAnswer(store: DiscussStore, input: AcceptInput): Promise<AcceptanceOutcome> {
  const facts = await store.acceptanceFacts(input.topicId, input.commentId)
  if (facts === undefined) throw domainError('问答或答案不存在')
  const { topic, answer } = facts

  assertQuestion(topic)
  assertAnswer(answer, topic.topicId)
  assertAskErOrAdministrator(input.principal, topic.authorId)

  // 幂等：同一答案重复采纳直接成功返回，不再结算。这是 SYS-08 的判据。
  if (topic.acceptedCommentId === answer.id) {
    return { topicId: topic.topicId, idempotent: true, paid: 0, reversed: 0 }
  }

  const previous = topic.acceptedCommentId
  const reclaim = previous === null
    ? undefined
    : await reclaimOf(store, topic.topicId, previous, topic.bounty)
  const pay = shouldPay(topic, answer) ? { memberId: answer.authorId, amount: topic.bounty } : undefined

  return store.settleAcceptance({
    topicId: topic.topicId,
    acceptedCommentId: answer.id,
    at: input.now,
    pay,
    reclaim,
  })
}

/**
 * Revoke an acceptance, returning the question to unsolved and taking the bounty
 * back.
 *
 * When nothing was actually paid out (no bounty, or the asker answered their own
 * question) the reversal is skipped rather than writing a zero entry.
 * 取消采纳，把问答恢复为未解决并收回悬赏。当实际没有付出任何东西（无悬赏，或题主自己回答）时，跳过冲正而不是
 * 写一条零金额流水。
 * @param store - persistence.
 * @param input - who revokes what.
 * @returns what was settled.
 * @throws ForumError - `2` without the right, generic when there is nothing to revoke.
 */
export async function revokeAcceptance(store: DiscussStore, input: Omit<AcceptInput, 'commentId'> & { readonly commentId?: CommentId | undefined }): Promise<AcceptanceOutcome> {
  const acceptedId = input.commentId
  if (acceptedId === undefined) throw domainError('没有正在生效的采纳')
  const facts = await store.acceptanceFacts(input.topicId, acceptedId)
  if (facts === undefined) throw domainError('问答或答案不存在')
  const { topic, answer } = facts
  assertQuestion(topic)
  assertAskErOrAdministrator(input.principal, topic.authorId)
  if (topic.acceptedCommentId === null) throw domainError('没有正在生效的采纳')

  const reclaim = shouldPay(topic, answer)
    ? { memberId: answer.authorId, amount: topic.bounty }
    : undefined
  return store.settleAcceptance({
    topicId: topic.topicId,
    acceptedCommentId: null,
    at: input.now,
    pay: undefined,
    reclaim,
  })
}

/**
 * Refuse anything that is not a published question.
 * @param topic - the question's facts.
 * @throws ForumError - generic for a non-question or a hidden one.
 */
function assertQuestion(topic: { readonly kind: string; readonly status: string }): void {
  if (topic.status !== 'published') throw domainError('话题不存在或已删除')
  if (topic.kind !== 'qa') throw domainError('只有问答帖可以采纳答案')
}

/**
 * Refuse an answer that does not belong to this question or has been deleted.
 * @param answer - the candidate answer.
 * @param topicId - the question being answered.
 * @throws ForumError - generic.
 */
function assertAnswer(answer: { readonly status: string; readonly topicId: TopicId | null; readonly depth: number }, topicId: TopicId): void {
  if (answer.status !== 'active') throw domainError('答案不存在或已删除')
  if (answer.topicId !== topicId) throw domainError('该评论不属于这个话题')
  if (answer.depth !== 1) throw domainError('只能采纳对提问的直接回答')
}

/**
 * Refuse anyone who is neither the asker nor an administrator with the verdict code.
 * @param principal - who is asking.
 * @param askerId - the question's author.
 * @throws ForumError - `2`.
 */
function assertAskErOrAdministrator(principal: Principal, askerId: string): void {
  if (principal.memberId === askerId) return
  if (principal.roles.includes('owner')) return
  if (principal.permissions.includes('dashboard.topic.solve')) return
  throw new ForumError('noPermission', '没有操作权限')
}

/**
 * Whether this acceptance actually moves points.
 *
 * It does not when there is no bounty, or when the asker accepted their own
 * answer — paying yourself is not a settlement, and writing a ledger entry for it
 * would let a member inflate their points history at will.
 * 这次采纳是否真的移动积分。无悬赏时不动，或题主采纳自己的答案时不动——给自己付钱不是结算，为它写一条
 * 流水会让成员随时虚增自己的积分记录。
 * @param topic - the question's facts.
 * @param answer - the answer being accepted.
 * @returns true when points change hands.
 */
function shouldPay(topic: { readonly bounty: number; readonly authorId: string }, answer: { readonly authorId: string }): boolean {
  if (topic.bounty <= 0) return false
  return answer.authorId !== topic.authorId
}

/**
 * Read the previous answer so a replacement can take its bounty back.
 * @param store - persistence.
 * @param topicId - the question.
 * @param commentId - the previously accepted answer.
 * @param amount - the bounty that answer received.
 * @returns the reclaim instruction, or `undefined` when nothing was paid.
 */
async function reclaimOf(
  store: DiscussStore,
  topicId: TopicId,
  commentId: CommentId,
  amount: number,
): Promise<{ readonly memberId: MemberId; readonly amount: number } | undefined> {
  const facts = await store.acceptanceFacts(asTopicId(topicId), asCommentId(commentId))
  if (facts === undefined) return undefined
  if (!shouldPay(facts.topic, facts.answer)) return undefined
  return { memberId: facts.answer.authorId, amount }
}

/**
 * Force a question's verdict without touching points, for the console's
 * correction path (states.md §2).
 * @param store - persistence.
 * @param input - who forces what.
 * @returns what was settled, which is always `0` paid and `0` reversed.
 * @throws ForumError - `2` without the verdict code.
 */
export async function forceQuestionVerdict(
  store: DiscussStore,
  input: { readonly principal: Principal; readonly topicId: TopicId; readonly solved: boolean; readonly now: Timestamp },
): Promise<AcceptanceOutcome> {
  if (!input.principal.permissions.includes('dashboard.topic.solve')
    && !input.principal.roles.includes('owner')) {
    throw new ForumError('noPermission', '没有操作权限')
  }
  return store.settleAcceptance({
    topicId: input.topicId,
    acceptedCommentId: null,
    at: input.now,
    pay: undefined,
    reclaim: undefined,
  })
}
