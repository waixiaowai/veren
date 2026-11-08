/**
 * Route-table helpers shared by the core character routes and the plugin-economy routes:
 * reading untrusted JSON fields, resolving the acting person, and requiring the operator
 * plane. They live apart from the table so the two route modules never import each other.
 *
 * 核心角色路由与插件经济路由共用的路由辅助：读取不可信 JSON 字段、解析执行人、要求 operator 管理面。
 * 它们独立于路由表，因此两个路由模块互不导入。
 *
 * @module @veren/game-character/route-support
 */

import { refuse, requireText } from './errors.ts'
import { assertActor, type Principal } from './principal.ts'
import type { RequestView } from './routes.ts'

/** Read one required string field. 读取必填字符串字段。 */
export function text(body: unknown, key: string): string {
  return requireText(recordOf(body)[key], key)
}

/** Read one required request idempotency key. 读取必填请求幂等键。 */
export function requestId(body: unknown): string {
  return requireText(recordOf(body)['requestId'], 'requestId')
}

/** Read one optional string field. 读取可选字符串字段。 */
export function optionalText(body: unknown, key: string): string {
  const value = recordOf(body)[key]
  return typeof value === 'string' ? value.trim() : ''
}

/** Read one record body. 读取对象请求体。 */
export function recordOf(body: unknown): Readonly<Record<string, unknown>> {
  if (typeof body !== 'object' || body === null) throw refuse('GAME_INVALID_INPUT', 'a JSON object is required')
  return body as Readonly<Record<string, unknown>>
}

/** Read an optional integer field. 读取可选整数字段。 */
export function optionalNumber(body: unknown, key: string): number | undefined {
  const value = recordOf(body)[key]
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : undefined
}

/** Read one boolean field, defaulting to false. 读取布尔字段，缺省为 false。 */
export function optionalBoolean(body: unknown, key: string): boolean {
  return recordOf(body)[key] === true
}

/** Read one array of strings, refusing a malformed value instead of coercing it. 读取字符串数组，拒绝畸形值而不是强制转换。 */
export function textList(body: unknown, key: string): readonly string[] {
  const value = recordOf(body)[key]
  if (value === undefined) return []
  if (!Array.isArray(value) || !value.every(item => typeof item === 'string')) {
    throw refuse('GAME_INVALID_INPUT', `${key} must be an array of strings`, { field: key })
  }
  return value
}

/** Resolve the write actor and require it to own the addressed character. 解析写操作者，并要求它拥有被点名的角色。 */
export function actorOf(req: RequestView): string {
  return assertActor(req.principal, req.params['id'])
}

/** Resolve the reader of a private character resource. 解析私有角色资源的读取者。 */
export function readerOf(req: RequestView): string {
  return assertActor(req.principal, req.params['id'], 'characterId')
}

/** Require a real person as the acting identity; an unnamed operator token is refused. 要求真实人物作为执行身份；未点名的 operator 令牌被拒绝。 */
export function personOf(req: RequestView): string {
  if (req.principal.personId.trim() === '') {
    throw refuse('GAME_FORBIDDEN', 'this route needs a mounted person identity, not a bare operator token', { source: req.principal.source })
  }
  return assertActor(req.principal, undefined)
}

/** Require the operator management plane. 要求 operator 管理面。 */
export function operatorOf(req: RequestView): string {
  if (!req.principal.canActForAny) throw refuse('GAME_FORBIDDEN', 'this route is part of the operator management plane', { source: req.principal.source })
  return req.principal.personId.trim() === '' ? 'operator' : req.principal.personId
}

/** Read one private-person target: the operator may name any person, a browser only itself. 读一个私有目标人：operator 可点名任意人，浏览器只能是本人。 */
export function personTargetOf(req: RequestView, key = 'personId'): string {
  const asked = (req.query.get(key) ?? '').trim()
  if (asked === '') return personOf(req)
  if (req.principal.canActForAny) return asked
  if (asked !== req.principal.personId) throw refuse('GAME_NOT_OWNER', `${req.principal.personId} may not read ${asked}`, { actor: asked })
  return asked
}

/** The principal a route reads, kept typed for handlers. 路由处理函数读取的主体，保持类型。 */
export type RoutePrincipal = Principal
