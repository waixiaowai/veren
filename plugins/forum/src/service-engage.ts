/**
 * The service's reaction side: likes, favourites and follows, over the engage package.
 *
 * `@veren/forum-engage` owns the idempotency rules and the counter symmetry; this module
 * only binds those functions to the site's store. Nothing is decided here, which is why a
 * retried like cannot double a counter on the site either.
 *
 * 服务的互动侧：点赞、收藏与关注，经 engage 包。
 *
 * `@veren/forum-engage` 拥有幂等规则与计数对称；本模块只把那些函数绑到站点的存储上。这里不做任何判定，这也是为什么站点上
 * 重试的点赞同样不会把计数翻倍。
 *
 * @module @veren/forum/service-engage
 */

import type { DataSource } from '@veren/orm'
import { favorite, follow, like, unfollow, unfavorite, unlike, type EngageDeps } from '@veren/forum-engage'
import type { Principal } from '@veren/forum-access'
import type { EntityKind, MemberId } from '@veren/forum-domain'
import { createEngageStore } from './engage-store.ts'

/**
 * Build the deps the engage functions read.
 * @param source - the open data source.
 * @returns the deps.
 */
function engageDeps(source: DataSource | undefined): EngageDeps {
  return { store: createEngageStore(() => source, () => Date.now()), now: () => Date.now() }
}

/**
 * Run one reaction through the engage package.
 * @param source - the open data source.
 * @param action - which reaction.
 * @param input - who reacts to what.
 * @returns what changed.
 */
export async function reactOver(
  source: DataSource | undefined,
  action: 'like' | 'unlike' | 'favorite' | 'unfavorite',
  input: { readonly memberId: MemberId, readonly targetKind: EntityKind, readonly targetId: string },
): Promise<unknown> {
  const deps = engageDeps(source)
  const reaction = { memberId: input.memberId, targetKind: input.targetKind, targetId: input.targetId }
  if (action === 'like') return await like(deps, reaction)
  if (action === 'unlike') return await unlike(deps, reaction)
  if (action === 'favorite') return await favorite(deps, reaction)
  return await unfavorite(deps, reaction)
}

/**
 * Follow or unfollow another member.
 * @param source - the open data source.
 * @param action - which direction.
 * @param followerId - who acts.
 * @param targetId - who is acted on.
 * @returns what changed.
 */
export async function followOver(
  source: DataSource | undefined,
  action: 'follow' | 'unfollow',
  followerId: MemberId,
  targetId: string,
): Promise<unknown> {
  const deps = engageDeps(source)
  return action === 'follow'
    ? await follow(deps, { followerId, targetId: targetId as MemberId })
    : await unfollow(deps, { followerId, targetId: targetId as MemberId })
}

/** What one reaction request carries. 一次互动请求携带的事实。 */
export interface ReactionRequest {
  readonly principal: Principal | null
  readonly request: { readonly body: unknown }
}

/**
 * Read the subject a reaction names from a request body.
 *
 * Named fields rather than a cast: an absent body then yields an empty id, which the store
 * answers as "no such subject" instead of the handler throwing on `undefined`.
 * 从请求体读出互动指向的对象。用具名字段而不是强转：缺失的请求体会得到空编号，由存储回答「没有这个对象」，而不是处理器
 * 在 `undefined` 上抛错。
 * @param request - the request facts.
 * @returns the subject.
 */
function subjectOf(request: { readonly body: unknown }): { readonly targetKind: EntityKind, readonly targetId: string } {
  const body = typeof request.body === 'object' && request.body !== null
    ? request.body as Record<string, unknown>
    : {}
  const kind = body.targetKind === 'article' || body.targetKind === 'comment' ? body.targetKind : 'topic'
  return { targetKind: kind, targetId: typeof body.targetId === 'string' ? body.targetId : '' }
}

/**
 * Like, unlike, favourite or unfavourite one subject named by a request.
 * @param source - the open data source.
 * @param action - which reaction.
 * @param request - the request facts, including the caller.
 * @returns what changed.
 */
export async function reactFromRequest(
  source: DataSource | undefined,
  action: 'like' | 'unlike' | 'favorite' | 'unfavorite',
  request: ReactionRequest,
): Promise<unknown> {
  if (request.principal === null) throw new Error('forum: reacting requires a session')
  return await reactOver(source, action, { memberId: request.principal.memberId, ...subjectOf(request.request) })
}

/**
 * Follow or unfollow the member a request names.
 * @param source - the open data source.
 * @param action - which direction.
 * @param principal - who acts, or `null` when there is no session.
 * @param request - the request facts.
 * @returns what changed.
 */
export async function followFromRequest(
  source: DataSource | undefined,
  action: 'follow' | 'unfollow',
  principal: Principal | null,
  request: { readonly body: unknown },
): Promise<unknown> {
  if (principal === null) throw new Error('forum: following requires a session')
  const body = typeof request.body === 'object' && request.body !== null
    ? request.body as Record<string, unknown>
    : {}
  return await followOver(source, action, principal.memberId, typeof body.targetId === 'string' ? body.targetId : '')
}
