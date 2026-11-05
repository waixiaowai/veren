/**
 * Editing, deleting, approving, pinning and recommending content.
 *
 * publish.md's rule for these is one sentence — 先判定动作权限，再在同一事务里完成
 * 全部写入，提交后再删索引并发事件 — and each function below is that sentence
 * for one action. The permission judgement goes through the state machine in
 * `@veren/forum-domain` rather than through hand-written `if`s, so "an author may
 * never restore deleted content" and "a pending item may not be edited around
 * review" are table lookups, not things each module re-implements.
 *
 * 内容编辑、删除、审核通过、置顶与推荐。
 *
 * publish.md 对这些动作的规则是一句话——先判定动作权限，再在同一事务里完成全部写入，提交后再删索引并
 * 发事件——下面每个函数就是这句话在某一个动作上的展开。权限判定走 `@veren/forum-domain` 的状态机而不是
 * 手写 `if`，因此「作者永远不能恢复已删除内容」与「待审核内容不能被编辑绕过审核」是查表，而不是每个模块
 * 各自重新实现的东西。
 *
 * @module @veren/forum-publish/lifecycle
 */

import { can, canManageOwned, noPermission, type Principal } from '@veren/forum-access'
import {
  asArticleId, domainError, isPublicContent, resolveContentTransition,
  type ActorKind, type ArticleId, type TopicId,
} from '@veren/forum-domain'
import type { ArticleFacts, PublishStore, TopicEdit, TopicFacts } from './ports.ts'
import { normalizeTags, validateTitle } from './tags.ts'

/** Who is acting, resolved once per request. 每次请求解析一次的执行者。 */
export interface Actor {
  readonly principal: Principal
}

/**
 * Classify a principal into the actor kinds the state machine knows.
 *
 * The order matters: an owner is an owner even when it also holds an
 * administrator code, because the owner branch short-circuits every check.
 * 把主体归类成状态机认识的执行者。顺序有讲究：站长即便同时持有管理员权限码也是站长，因为站长那一支
 * 短路一切判定。
 * @param principal - the acting principal.
 * @param authorId - the content's author.
 * @returns the actor kind.
 */
export function actorKindOf(principal: Principal | null, authorId: string): ActorKind {
  if (principal === null) return 'member'
  if (principal.roles.includes('owner')) return 'owner'
  if (principal.memberId === authorId) return 'author'
  return 'admin'
}

/**
 * Edit a topic's body fields, tags and category.
 *
 * A pending item cannot be edited at all — publish.md lists that as the illegal
 * transition, because editing is the obvious way to smuggle content past review.
 * 编辑话题的正文、标签与节点。待审核内容完全不能编辑——publish.md 把这列为非法转移，因为编辑正是把内容
 * 偷运过审核最明显的路径。
 * @param store - persistence.
 * @param input - who is editing what.
 * @returns the updated facts.
 * @throws ForumError - `2` without the right, generic for a missing topic or an illegal state.
 */
export async function editTopic(
  store: PublishStore,
  input: Actor & { readonly topicId: TopicId; readonly edit: TopicEdit },
): Promise<TopicFacts> {
  const facts = await store.topicFacts(input.topicId)
  if (facts === undefined) throw domainError('话题不存在')
  const actor = actorKindOf(input.principal, facts.authorId)
  resolveContentTransition(facts.status, 'edit', actor)
  if (actor === 'admin') throw noPermission()
  validateTitle(input.edit.title, facts.kind !== 'tweet')
  if (input.edit.content.trim() === '') throw domainError('正文不能为空', { field: 'content' })
  return store.editTopic(input.topicId, { ...input.edit, tags: normalizeTags(input.edit.tags) })
}

/**
 * Soft-delete a topic and settle what it leaves behind.
 *
 * The refund is computed here rather than in the store because it is a business
 * rule, not a storage detail: an unanswered question returns its bounty, an
 * answered one does not (the answer already earned it).
 * 软删除话题并结清它留下的后果。退款在这里算而不是在存储里，因为它是一条业务规则而非存储细节：未采纳的
 * 问答退回悬赏，已采纳的不退（答案已经挣到了它）。
 * @param store - persistence.
 * @param input - who is deleting what.
 * @returns the deleted facts.
 * @throws ForumError - `2` without the right, generic when the topic is missing.
 */
export async function removeTopic(
  store: PublishStore,
  input: Actor & { readonly topicId: TopicId },
): Promise<TopicFacts> {
  const facts = await store.topicFacts(input.topicId)
  if (facts === undefined) throw domainError('话题不存在')
  const allowed = canManageOwned(input.principal, facts.authorId, 'dashboard.topic.delete')
    || facts.authorId === input.principal.memberId
  if (!allowed) throw noPermission()
  // 待审核内容走「驳回」这条边（待审核 → 已删除），已发布内容走「删除」；两条边目标相同，但只有前者
  // 允许管理员在审核队列里直接处置，且两条边对执行者的要求不同。
  // A pending item takes the reject edge (pending → deleted); published content takes
  // the delete edge. Both land on deleted, but they admit different actors.
  const action = facts.status === 'pendingReview' ? 'reject' : 'delete'
  resolveContentTransition(facts.status, action, actorKindOf(input.principal, facts.authorId))
  const refund = refundableBounty(facts)
  return store.removeTopic(input.topicId, refund, isPublicContent(facts.status))
}

/**
 * Compute the bounty a deletion returns to the question's author.
 * @param facts - the question's facts.
 * @returns the points to refund, `0` when none.
 */
export function refundableBounty(facts: TopicFacts): number {
  if (facts.kind !== 'qa') return 0
  if (facts.acceptedCommentId !== null) return 0
  return facts.bounty
}

/**
 * Approve a pending topic, which also adds its author-counter contribution.
 *
 * The idempotency is deliberate: approving something already published is a
 * no-op rather than a second counter bump, because an operator double-clicking
 * "通过" must not inflate a member's topic count.
 * 审核通过一条待审核话题，同时补上作者的计数贡献。这里的幂等是刻意的：对已发布内容再点通过是无操作而不是
 * 第二次计数，因为运营者双击「通过」不能让成员的发帖数虚增。
 * @param store - persistence.
 * @param input - who is approving what.
 * @returns the published facts.
 * @throws ForumError - `2` without the audit code.
 */
export async function approveTopic(
  store: PublishStore,
  input: Actor & { readonly topicId: TopicId },
): Promise<TopicFacts> {
  if (!can(input.principal, 'dashboard.topic.audit')) throw noPermission()
  const facts = await store.topicFacts(input.topicId)
  if (facts === undefined) throw domainError('话题不存在')
  if (facts.status === 'published') return facts
  resolveContentTransition(facts.status, 'approve', actorKindOf(input.principal, facts.authorId))
  return store.approveTopic(input.topicId)
}

/**
 * Reject a pending topic, which is the same edge as deleting it.
 * @param store - persistence.
 * @param input - who is rejecting what.
 * @returns the deleted facts.
 * @throws ForumError - `2` without the audit code.
 */
export async function rejectTopic(
  store: PublishStore,
  input: Actor & { readonly topicId: TopicId },
): Promise<TopicFacts> {
  if (!can(input.principal, 'dashboard.topic.delete')) throw noPermission()
  const facts = await store.topicFacts(input.topicId)
  if (facts === undefined) throw domainError('话题不存在')
  resolveContentTransition(facts.status, 'reject', actorKindOf(input.principal, facts.authorId))
  return store.removeTopic(input.topicId, refundableBounty(facts), false)
}

/**
 * Pin or unpin a topic, which needs its own permission code.
 * @param store - persistence.
 * @param input - who is pinning what.
 * @returns the updated facts.
 * @throws ForumError - `2` without the code.
 */
export async function setTopicSticky(
  store: PublishStore,
  input: Actor & { readonly topicId: TopicId; readonly sticky: boolean },
): Promise<TopicFacts> {
  if (!can(input.principal, 'dashboard.topic.sticky')) throw noPermission()
  return store.setSticky(input.topicId, input.sticky)
}

/**
 * Recommend or un-recommend a topic, which needs its own permission code.
 * @param store - persistence.
 * @param input - who is recommending what.
 * @returns the updated facts.
 * @throws ForumError - `2` without the code.
 */
export async function setTopicRecommend(
  store: PublishStore,
  input: Actor & { readonly topicId: TopicId; readonly recommend: boolean },
): Promise<TopicFacts> {
  if (!can(input.principal, 'dashboard.topic.recommend')) throw noPermission()
  return store.setRecommend(input.topicId, input.recommend)
}

/**
 * Approve a pending article.
 * @param store - persistence.
 * @param input - who is approving what.
 * @returns the published facts.
 * @throws ForumError - `2` without the audit code.
 */
export async function approveArticle(
  store: PublishStore,
  input: Actor & { readonly articleId: ArticleId },
): Promise<ArticleFacts> {
  if (!can(input.principal, 'dashboard.article.audit')) throw noPermission()
  const facts = await store.articleFacts(input.articleId)
  if (facts === undefined) throw domainError('文章不存在')
  if (facts.status === 'published') return facts
  resolveContentTransition(facts.status, 'approve', actorKindOf(input.principal, facts.authorId))
  return store.approveArticle(input.articleId)
}

/**
 * Soft-delete an article.
 * @param store - persistence.
 * @param input - who is deleting what.
 * @returns the deleted facts.
 * @throws ForumError - `2` without the right.
 */
export async function removeArticle(
  store: PublishStore,
  input: Actor & { readonly articleId: ArticleId },
): Promise<ArticleFacts> {
  const facts = await store.articleFacts(input.articleId)
  if (facts === undefined) throw domainError('文章不存在')
  const allowed = canManageOwned(input.principal, facts.authorId, 'dashboard.article.delete')
    || facts.authorId === input.principal.memberId
  if (!allowed) throw noPermission()
  resolveContentTransition(facts.status, 'delete', actorKindOf(input.principal, facts.authorId))
  return store.removeArticle(input.articleId)
}

/**
 * Brand a raw article id at the one boundary that validates it.
 * @param raw - the raw id from a request.
 * @returns the branded id.
 */
export function asArticle(raw: string): ArticleId {
  return asArticleId(raw)
}
