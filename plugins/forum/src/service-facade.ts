/**
 * The service's forwarding layer: every operation whose rules live in a domain package.
 *
 * `ForumService` owns the database, the configuration and the surfaces; it should not also be
 * a hundred lines of one-line delegations. This module takes the accessors it needs and does
 * the forwarding, so the service stays a summary of what the site *has* rather than a list of
 * where each rule went.
 *
 * 服务的转发层：所有规则住在领域包里的操作。
 *
 * `ForumService` 拥有数据库、配置与各个面；它不该同时是一百行的一行委托。本模块接收它需要的访问器并完成转发，使服务保持为
 * 站点**拥有什么**的摘要，而不是「每条规则去哪了」的清单。
 *
 * @module @veren/forum/service-facade
 */

import type { DataSource, EntityManager } from '@veren/orm'
import type { ConfigService } from '@veren/forum-config'
import type { Principal } from '@veren/forum-access'
import { categoriesOf, type CategoryView } from './categories.ts'
import { profilesOver } from './service-profile.ts'
import { createArticleOver, deleteArticleOver, editArticleOver, listArticlesOver } from './service-article.ts'
import { followFromRequest, reactFromRequest } from './service-engage.ts'
import { editTopicOver, setFlagOver } from './service-topic.ts'
import { checkInOver, favoritesOver, likedIdsOver } from './service-member-reads.ts'
import type { EntityKind } from '@veren/forum-domain'

/** What one facade call needs from the service. 一次门面调用需要服务的什么。 */
export interface FacadeAccess {
  readonly source: () => DataSource | undefined
  readonly config: () => ConfigService
  readonly manager: () => EntityManager | undefined
}

/** One operation name per rule set the facade forwards. 门面转发的每一组规则各有一个操作名。 */
export type FacadeOp =
  | 'categories.tree' | 'categories.navs' | 'categories.one'
  | 'profile.read' | 'profile.update'
  | 'article.list' | 'article.publish' | 'article.edit' | 'article.delete'
  | 'react.like' | 'react.unlike' | 'react.favorite' | 'react.unfavorite'
  | 'follow.add' | 'follow.remove'
  | 'topic.edit' | 'topic.sticky' | 'topic.recommend'
  | 'checkin' | 'favorites.list' | 'like.likedIds'

/** What one facade call carries. 一次门面调用携带的事实。 */
export interface FacadeInput {
  readonly id?: string | undefined
  readonly principal?: Principal | null
  readonly body?: unknown
  readonly ip?: string | undefined
}

/**
 * Run one forwarded operation.
 *
 * A single entry point rather than fifteen methods: the switch is the whole of what this
 * module knows, and one place to read it beats fifteen signatures to compare.
 * 单一入口而不是十五个方法：这个 switch 就是本模块知道的全部，读一处胜过比较十五个签名。
 * @param access - the service's accessors.
 * @param op - which operation.
 * @param input - what it carries.
 * @returns the operation's result.
 */
export async function runFacade(access: FacadeAccess, op: FacadeOp, input: FacadeInput): Promise<unknown> {
  const categories = categoriesOf(access.manager())
  const profiles = profilesOver({ source: access.source, config: access.config })
  switch (op) {
    case 'categories.tree': return await categories.tree()
    case 'categories.navs': return await categories.navs()
    case 'categories.one': return await categories.one(input.id ?? '')
    case 'profile.read': return await profiles.read(input.id ?? '')
    case 'profile.update': return await profiles.update({ principal: input.principal ?? null, memberId: input.id ?? '', body: input.body })
    case 'article.list': return await listArticlesOver(access.source(), cursorOf(input))
    case 'article.publish': return await createArticleOver(access.source(), access.config(), input.principal ?? null, input.body, input.ip ?? '')
    case 'article.edit': return await editArticleOver(access.source(), input.principal ?? null, input.id ?? '', input.body)
    case 'article.delete': return await deleteArticleOver(access.source(), input.principal ?? null, input.id ?? '')
    case 'follow.add': return await followFromRequest(access.source(), 'follow', input.principal ?? null, { body: input.body })
    case 'follow.remove': return await followFromRequest(access.source(), 'unfollow', input.principal ?? null, { body: input.body })
    case 'topic.edit': return await editTopicOver(access.source(), access.config(), input.principal ?? null, input.id ?? '', input.body)
    case 'topic.sticky': return await setFlagOver(access.source(), input.principal ?? null, input.id ?? '', 'sticky', input.body)
    case 'topic.recommend': return await setFlagOver(access.source(), input.principal ?? null, input.id ?? '', 'recommend', input.body)
    case 'checkin': return await checkInOver(access.source(), memberOf(input).authorId)
    case 'favorites.list': return await favoritesOver(access.source(), memberOf(input).authorId)
    case 'like.likedIds': return await likedIdsOver(access.source(), memberOf(input).authorId, kindOf(input), idsOf(input))
    // `ReactionRequest` 的形状带一层 `request`：`{ principal, request: { body } }`。此前用 `as` 强转把
    // `{ principal, body }` 硬塞进去，于是 `reactFromRequest` 读 `request.body` 拿到 `undefined`，每次点赞都抛
    // TypeError 并退化成通用错误码——强转掩盖了形状不符。
    // `ReactionRequest` carries an extra `request` level. A cast used to force `{ principal, body }`
    // into it, so `reactFromRequest` read `request.body` off `undefined` and every like threw.
    default: return await reactFromRequest(access.source(), REACTIONS[op], {
      principal: input.principal ?? null,
      request: { body: input.body },
    })
  }
}

/** The reaction each react operation names. 每个互动操作指向的反应。 */
const REACTIONS: Readonly<Record<'react.like' | 'react.unlike' | 'react.favorite' | 'react.unfavorite', 'like' | 'unlike' | 'favorite' | 'unfavorite'>> = {
  'react.like': 'like',
  'react.unlike': 'unlike',
  'react.favorite': 'favorite',
  'react.unfavorite': 'unfavorite',
}

/**
 * The caller, refusing an operation that has no session.
 * @param input - the facade input.
 * @returns the principal.
 */
function memberOf(input: FacadeInput): Principal {
  if (input.principal === null || input.principal === undefined) throw new Error('forum: this operation requires a session')
  return input.principal
}

/**
 * The subject kind named in the body, defaulting to a topic.
 * @param input - the facade input.
 * @returns the kind.
 */
function kindOf(input: FacadeInput): EntityKind {
  const body = typeof input.body === 'object' && input.body !== null ? input.body as Record<string, unknown> : {}
  return body.targetKind === 'article' || body.targetKind === 'comment' ? body.targetKind : 'topic'
}

/**
 * The comma-separated ids named in the body.
 * @param input - the facade input.
 * @returns the ids.
 */
function cursorOf(input: FacadeInput): string {
  const body = typeof input.body === 'object' && input.body !== null ? input.body as Record<string, unknown> : {}
  return typeof body.cursor === 'string' ? body.cursor : ''
}

/**
 * The comma-separated ids named in the body.
 * @param input - the facade input.
 * @returns the ids.
 */
function idsOf(input: FacadeInput): readonly string[] {
  const body = typeof input.body === 'object' && input.body !== null ? input.body as Record<string, unknown> : {}
  const raw = typeof body.ids === 'string' ? body.ids : Array.isArray(body.ids) ? body.ids.join(',') : ''
  return raw.split(',').map(id => id.trim()).filter(id => id !== '')
}

/** A category view, re-exported for the service's signatures. 节点视图，供服务签名再导出。 */
export type { CategoryView }
