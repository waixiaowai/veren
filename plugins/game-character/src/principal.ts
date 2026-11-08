/**
 * The authenticated principal: the identity a request acts as comes from the host's
 * own authenticated browser session — the session id the host runtime rendered the
 * page for, bound to an agent-person by agent-person itself — or from the explicit
 * operator management plane. A request may never name its own identity: the person
 * header is only a consistency claim, refused when it disagrees with the binding.
 *
 * The chain is: host browser cookie proves the browser was admitted by this host;
 * the agent session id proves which host session the page speaks for; agent-person
 * owns the person↔session binding, so the person is read from the host, never from
 * the request body.
 *
 * 已认证主体：请求以谁的身份执行，来自宿主自己已认证的浏览器会话——宿主运行时为该页面渲染的会话 id，由
 * agent-person 绑定到人——或来自显式的操作者管理面。请求绝不能自报身份：人物头只是一致性声明，与绑定不一致时被拒绝。
 *
 * 链路是：宿主浏览器 Cookie 证明该浏览器由本宿主放行；agent 会话 id 证明页面代表哪个宿主会话；人↔会话绑定归
 * agent-person 所有，因此人从宿主读出，绝不来自请求体。
 *
 * @module @veren/game-character/principal
 */

import { verifyBrowserRequest, type HeaderMap } from '@veren/game-auth'
import { refuse } from './errors.ts'

/** How one request proved who it is. 一次请求如何证明自己是谁。 */
export type PrincipalSource = 'operator' | 'browser'

/** One accepted principal. 一个被接受的主体。 */
export interface Principal {
  readonly source: PrincipalSource
  /** The person this request acts as; empty only for an operator before it names one. 本次请求以谁身份行动；仅操作者在点名之前为空。 */
  readonly personId: string
  /** Whether this principal may act for any character (operator only). 该主体是否可为任意角色行动（仅操作者）。 */
  readonly canActForAny: boolean
}

/** The header carrying the host session id the page was rendered for. 携带页面所代表宿主会话 id 的请求头。 */
export const SESSION_HEADER = 'x-game-session'

/** The header an operator uses to name the character it manages. 操作者点名所管理角色的请求头。 */
export const OPERATOR_TARGET_HEADER = 'x-game-operator-target'

/** The legacy person header; accepted only when it agrees with the bound person. 旧人物头；仅在与绑定人一致时接受。 */
export const CLAIM_HEADER = 'x-game-person'

/** The write credentials of one deployment. 一个部署的写入凭据设置。 */
export interface AuthSettings {
  /** The operator token; empty refuses every operator write. 操作者令牌；为空则拒绝一切操作者写入。 */
  readonly operatorToken: string
  /** Whether the host browser cookie may authenticate writes. 宿主浏览器 Cookie 是否可认证写入。 */
  readonly browserSessionAuth: boolean
  /** The host browser-session signing secret, when loaded. 已加载的宿主浏览器会话签名密钥。 */
  readonly secret: Buffer | undefined
}

/** One request as authentication reads it. 认证读取的一次请求。 */
export interface AuthRequest {
  /** The `x-game-token` header. x-game-token 头。 */
  readonly token: string | undefined
  /** Every request header. 全部请求头。 */
  readonly headers: HeaderMap
  /** Whether the listener serves TLS. 监听器是否提供 TLS。 */
  readonly secure: boolean
}

/** The person bound to one host session. 绑定到一个宿主会话的人。 */
export interface BoundPerson {
  readonly personId: string
  /** Whether the person has left service; a departed person may not act. 该人是否已离职；离职者不得行动。 */
  readonly departed: boolean
}

/** The host identity lookup authentication needs. 认证所需的宿主身份查询。 */
export interface SessionPersons {
  /**
   * Read the person bound to one host session.
   * @param sessionId - the agent session id the page was rendered for.
   * @returns the bound person, or null when the host binds none.
   */
  personOf(sessionId: string): Promise<BoundPerson | null>
}

/** Read one header case-insensitively as a trimmed string. 大小写无关联地读取一个请求头为去空白字符串。 */
export function headerValue(headers: HeaderMap, name: string): string | undefined {
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== name) continue
    if (typeof value === 'string') return value.trim()
    const first = Array.isArray(value) ? value[0] : undefined
    return typeof first === 'string' ? first.trim() : undefined
  }
  return undefined
}

/**
 * Require the host session id the page was rendered for.
 * @param headers - every request header.
 * @returns the trimmed session id.
 * @throws GAME_AUTH_REQUIRED when the request carries none.
 */
export function requireSessionId(headers: HeaderMap): string {
  const sessionId = headerValue(headers, SESSION_HEADER) ?? ''
  if (sessionId === '') {
    throw refuse('GAME_AUTH_REQUIRED', 'the request does not name the host session it acts for', { header: SESSION_HEADER })
  }
  return sessionId
}

/**
 * Resolve the principal of one request from the host, never from the request body.
 * @param request - the headers, operator token and listener protocol.
 * @param settings - the deployment's write credentials.
 * @param persons - the host session↔person lookup, when the host provides one.
 * @returns the accepted principal.
 * @throws a structured refusal for every unverifiable identity.
 */
export async function resolvePrincipal(
  request: AuthRequest, settings: AuthSettings, persons: SessionPersons | undefined,
): Promise<Principal> {
  if (isOperator(request.token, settings)) return operatorPrincipal(request.headers)
  return await browserPrincipal(request, settings, persons)
}

/** Whether one request presented the operator token. 一次请求是否出示了操作者令牌。 */
function isOperator(token: string | undefined, settings: AuthSettings): boolean {
  return settings.operatorToken !== '' && token !== undefined && token === settings.operatorToken
}

/** The operator management principal: it must name its target explicitly. 操作者管理主体：必须显式点名目标。 */
function operatorPrincipal(headers: HeaderMap): Principal {
  const target = headerValue(headers, OPERATOR_TARGET_HEADER) ?? ''
  return { source: 'operator', personId: target, canActForAny: true }
}

/** The browser principal: host cookie, host session id, host person binding. 浏览器主体：宿主 Cookie、宿主会话 id、宿主人物绑定。 */
async function browserPrincipal(
  request: AuthRequest, settings: AuthSettings, persons: SessionPersons | undefined,
): Promise<Principal> {
  if (!settings.browserSessionAuth || settings.secret === undefined) {
    throw refuse('GAME_AUTH_REQUIRED', 'a write identity is required: browser writes are not enabled on this deployment')
  }
  const verified = verifyBrowserRequest({ headers: request.headers, secure: request.secure }, settings.secret)
  if (!verified) throw refuse('GAME_AUTH_REQUIRED', 'the host browser session is not authenticated')
  const sessionId = requireSessionId(request.headers)
  if (persons === undefined) throw refuse('GAME_AUTH_REQUIRED', 'the host provides no agent-person service to bind the session')
  const person = await persons.personOf(sessionId)
  if (person === null) throw refuse('GAME_AUTH_REQUIRED', `no agent-person is bound to host session ${sessionId}`, { sessionId })
  if (person.departed) throw refuse('GAME_FORBIDDEN', `agent person ${person.personId} has departed`, { personId: person.personId })
  assertClaimMatches(request.headers, person.personId)
  return { source: 'browser', personId: person.personId, canActForAny: false }
}

/** Refuse a person header that disagrees with the bound person. 拒绝与绑定人不一致的人物头。 */
function assertClaimMatches(headers: HeaderMap, personId: string): void {
  const claimed = headerValue(headers, CLAIM_HEADER) ?? ''
  if (claimed === '' || claimed === personId) return
  throw refuse('GAME_NOT_OWNER', `${personId} cannot act for the claimed ${claimed}`, { actor: claimed, field: 'personId' })
}

/** Require an actor and, when the principal is browser-bound, require it be the claimed person. 要求一个主体，并让浏览器主体只能是所点名的人。 */
export function assertActor(principal: Principal, claimed: string | undefined, field = 'personId'): string {
  if (principal.personId === '' && !principal.canActForAny) {
    throw refuse('GAME_AUTH_REQUIRED', 'this request has no character identity', { field })
  }
  const actor = (claimed ?? '').trim() === '' ? principal.personId : claimed?.trim() ?? ''
  if (actor === '') throw refuse('GAME_AUTH_REQUIRED', `${field} is required: an operator must name its target`, { field })
  if (!principal.canActForAny && actor !== principal.personId) {
    throw refuse('GAME_NOT_OWNER', `${principal.personId} cannot act for ${actor}`, { actor, field })
  }
  return actor
}

/** Require the claimed identity to equal the authenticated one for browser sessions. 浏览器会话必须让所点名身份等于已认证身份。 */
export function assertSamePerson(principal: Principal, other: string | undefined, field: string): void {
  if (principal.canActForAny) return
  const value = (other ?? '').trim()
  if (value !== '' && value !== principal.personId) {
    throw refuse('GAME_NOT_OWNER', `${principal.personId} cannot act for ${value}`, { actor: value, field })
  }
}

/**
 * Require a private resource to belong to the acting person.
 * @param principal - the accepted principal.
 * @param owner - the person the resource belongs to.
 * @param field - the resource kind, for the refusal details.
 */
export function assertSelf(principal: Principal, owner: string, field: string): void {
  if (principal.canActForAny) return
  if (owner !== principal.personId) {
    throw refuse('GAME_NOT_OWNER', `${principal.personId} may not read or write ${field} of ${owner}`, { actor: owner, field })
  }
}
