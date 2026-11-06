/**
 * The service's discussion write side: comments, ballots and acceptances.
 *
 * `@veren/forum-discuss` owns every rule here — depth limits, who may accept, when a
 * re-accept is a no-op. This module composes the seams those rules read: the store over the
 * site's tables, the moderation gate, and an id minter. It never decides anything itself,
 * which is what keeps the HTTP surface and the domain from drifting apart.
 *
 * 服务的讨论写侧：评论、投票与采纳。
 *
 * 这里的每条规则都归 `@veren/forum-discuss` 所有——层级上限、谁能采纳、何时重复采纳是无操作。本模块组合那些规则所读的
 * 接缝：站点表上的存储、治理门、以及 id 生成器。它自己不做任何判定，这正是 HTTP 面与领域层不会漂移的原因。
 *
 * @module @veren/forum/service-discuss
 */

import type { DataSource } from '@veren/orm'
import type { ConfigService } from '@veren/forum-config'
import type { Principal } from '@veren/forum-access'
import { ModerationGate } from '@veren/forum-trust'
import { acceptAnswer, revokeAcceptance, writeComment, type DiscussStore } from '@veren/forum-discuss'
import type { CommentId, Timestamp } from '@veren/forum-domain'
import { domainError, type ForumError } from '@veren/forum-domain'
import { randomUUID } from 'node:crypto'
import { createDiscussStore } from './discuss-store.ts'

/** The rate limits comments start with; generous because the gate exists rather than polices. 评论初始限额；宽松，因为闸门存在而非执法。 */
const COMMENT_LIMITS = {
  topic: { member: { enabled: true, windowSeconds: 600, maxEvents: 10, onExceed: 'review' as const }, ip: { enabled: true, windowSeconds: 600, maxEvents: 30, onExceed: 'reject' as const } },
  comment: { member: { enabled: true, windowSeconds: 600, maxEvents: 20, onExceed: 'review' as const }, ip: { enabled: true, windowSeconds: 600, maxEvents: 60, onExceed: 'reject' as const } },
  article: { member: { enabled: true, windowSeconds: 600, maxEvents: 5, onExceed: 'review' as const }, ip: { enabled: true, windowSeconds: 600, maxEvents: 15, onExceed: 'reject' as const } },
} as const

/**
 * Mint an id with a readable prefix, so a row's origin is visible in the database.
 * @param prefix - `c` for a comment.
 * @returns the id.
 */
function mintId(prefix: string): string {
  return `${prefix}_${randomUUID().replaceAll('-', '').slice(0, 10)}`
}

/**
 * The moderation gate for comments and the shared store, built once per request.
 * @param source - the open data source.
 * @param config - the configuration service.
 * @returns the pieces a discussion write needs.
 */
function discussDeps(source: DataSource | undefined, config: ConfigService): {
  readonly store: DiscussStore
  readonly mintId: (prefix: string) => string
  readonly gateComment: (input: { readonly principal: Principal, readonly content: string, readonly ip: string, readonly now: Timestamp }) => Promise<{ readonly decision: 'pass' } | { readonly decision: 'reject', readonly error: ForumError }>
} {
  const gate = new ModerationGate({
    // 违禁词表由配置服务提供，接线在后续轮次。 / The dictionary comes from the config service; wiring follows.
    dictionary: () => [],
    verifyCaptcha: async () => true,
    limits: () => COMMENT_LIMITS,
  }, config)
  return {
    store: createDiscussStore(() => source, () => Date.now()),
    mintId,
    gateComment: async input => {
      const admission = await gate.evaluateComment({
        principal: input.principal, kind: 'comment', content: input.content, ip: input.ip, now: input.now,
      })
      if (admission.decision === 'pass') return { decision: 'pass' as const }
      // 评论没有审核队列（trust.md 关键决策 4）：只能通过与拒绝，因此「转审核」在这里必须变成一次拒绝，并带上
      // 稳定错误码，而不是凭空造一条 error 字段缺失的拒绝。
      // Comments have no review queue (trust.md key decision 4): pass or reject only, so a
      // review decision must become a refusal here — with a stable code — rather than a
      // reject carrying a missing `error` field.
      if (admission.decision === 'reject') return { decision: 'reject' as const, error: admission.error }
      return { decision: 'reject' as const, error: domainError('评论需要人工审核，请稍后再试') }
    },
  }
}

/** What one comment write accepts. 一次写评论接受的参数。 */
export interface CommentRequest {
  readonly principal: Principal
  readonly target: { readonly kind: 'topic' | 'article' | 'comment', readonly id: string }
  readonly postId: string
  readonly content: string
  readonly quoteId?: string | undefined
  readonly ip: string
}

/**
 * Write one comment through the discussion package.
 * @param source - the open data source.
 * @param config - the configuration service.
 * @param request - the submission.
 * @returns the stored comment id.
 */
export async function writeCommentOver(source: DataSource | undefined, config: ConfigService, request: CommentRequest): Promise<string> {
  const deps = discussDeps(source, config)
  const outcome = await writeComment(deps, {
    principal: request.principal,
    target: request.target as never,
    postId: request.postId,
    content: request.content,
    ...request.quoteId === undefined ? {} : { quoteId: request.quoteId as CommentId },
    ip: request.ip,
    now: Date.now() as Timestamp,
  })
  return String((outcome as { readonly id: unknown }).id)
}

/**
 * Record or revoke a question's acceptance through the discussion package.
 * @param source - the open data source.
 * @param config - the configuration service.
 * @param request - who accepts which answer.
 * @returns what the settlement did.
 */
export async function acceptAnswerOver(
  source: DataSource | undefined,
  config: ConfigService,
  request: { readonly principal: Principal, readonly topicId: string, readonly commentId: string },
): Promise<unknown> {
  return await acceptAnswer(discussDeps(source, config).store, {
    principal: request.principal,
    topicId: request.topicId as never,
    commentId: request.commentId as never,
    now: Date.now() as Timestamp,
  })
}

/**
 * Revoke a question's current acceptance.
 *
 * The caller names the answer: `DiscussStore` exposes no topic read, so the alternative is
 * widening that port for one caller. A wrong id is refused by the domain's own check that the
 * acceptance is in effect, so naming it is safe rather than a hole.
 * 由调用方指名要撤销的答案：`DiscussStore` 不提供话题读取，另一种做法是为一处调用方加宽那个端口。指错编号会被领域层
 * 「采纳正在生效」的检查拒绝，因此指名是安全的，不是漏洞。
 * @param source - the open data source.
 * @param config - the configuration service.
 * @param request - who revokes, which question, and which answer.
 * @returns what the settlement did.
 */
export async function revokeAcceptanceOver(
  source: DataSource | undefined,
  config: ConfigService,
  request: { readonly principal: Principal, readonly topicId: string, readonly commentId: string },
): Promise<unknown> {
  if (request.commentId === '') throw domainError('撤销采纳需要指明答案')
  return await revokeAcceptance(discussDeps(source, config).store, {
    principal: request.principal,
    topicId: request.topicId as never,
    commentId: request.commentId as CommentId,
    now: Date.now() as Timestamp,
  })
}

/**
 * Accept or revoke, chosen by the request body.
 *
 * The switch lives here rather than in the service so the service keeps delegating and the
 * two discussion writes stay one story.
 * 按请求体决定采纳还是撤销。这个分支放在这里而不是服务里，使服务保持委托形状，而两次讨论写入仍在同一处。
 * @param source - the open data source.
 * @param config - the configuration service.
 * @param principal - who is acting.
 * @param topicId - the question.
 * @param body - `commentId` to accept, or `revoke: true` to retract.
 * @returns what the settlement did.
 */
export async function settleAcceptanceOver(
  source: DataSource | undefined,
  config: ConfigService,
  principal: Principal,
  topicId: string,
  body: Readonly<Record<string, unknown>>,
): Promise<unknown> {
  const commentId = typeof body.commentId === 'string' ? body.commentId : ''
  if (body.revoke === true) {
    return await revokeAcceptanceOver(source, config, { principal, topicId, commentId })
  }
  return await acceptAnswerOver(source, config, { principal, topicId, commentId })
}
