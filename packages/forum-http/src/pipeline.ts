/**
 * The request pipeline: install gate, then identity, then permission, then work.
 *
 * architecture.md §4.1 fixes the order and says why it cannot be rearranged: the
 * gate must win over everything because an uninstalled site has no owner to
 * authenticate against; identity must win over permission because "are you logged
 * in" is a different answer from "may you"; and the handler must run last so it
 * can assume both.
 *
 * 请求流水线：安装闸门，然后身份，然后权限，然后才干活。
 *
 * architecture.md §4.1 固定了顺序并说明了为何不能调换：闸门必须先于一切，因为未安装的站点没有可用于认证的站长；
 * 身份必须先于权限，因为「你是否登录」与「你是否可以」是两个不同的答案；处理器必须最后运行，因此它可以假定前两者
 * 都已成立。
 *
 * @module @veren/forum-http/pipeline
 */

import { guard, notLogin, type Principal } from '@veren/forum-access'
import { installRequiredBody, mayPassInstallGate, INSTALL_REQUIRED_STATUS } from '@veren/forum-bootstrap'
import type { ForumError } from '@veren/forum-domain'
import { envelopeOf, fail, ok, type Envelope } from './envelope.ts'

/** One request as the pipeline sees it. 流水线视角下的一次请求。 */
export interface HttpRequest {
  readonly method: 'GET' | 'POST'
  /** The path without the query string. 不含查询串的路径。 */
  readonly path: string
  /** The parsed query, as strings. 解析后的查询参数，均为字符串。 */
  readonly query: Readonly<Record<string, string>>
  /** The parsed body, if any. 解析后的请求体，若有。 */
  readonly body: unknown
  /** The original headers, passed straight to the identity seam. 原始请求头，原样交给身份接缝。 */
  readonly headers: Headers
  /** The client address, for throttling and audit. 客户端地址，用于频控与审计。 */
  readonly ip: string
}

/** One response the pipeline produces. 流水线产出的一次响应。 */
export interface HttpResponse {
  readonly status: number
  readonly body: Envelope<unknown>
}

/** The seams the pipeline needs from the rest of the site. 流水线所需的站点其余部分接缝。 */
export interface PipelineDeps {
  /**
   * Whether the site finished installing.
   *
   * Read per request rather than cached, because the answer flips exactly once and
   * a cached `false` would keep the gate closed forever.
   * 每次请求读取而不是缓存，因为答案恰好翻转一次，而缓存的 `false` 会让闸门永远关着。
   * @returns true once installation finished.
   */
  readonly installed: () => Promise<boolean>
  /**
   * Resolve the principal behind a request, or `null` when unauthenticated.
   * @param headers - the request headers.
   * @returns the principal, or `null`.
   */
  readonly principal: (headers: Headers) => Promise<Principal | null>
  /**
   * Whether this route is public, i.e. answers without a session.
   *
   * Public is a property of the route, not of the request: a member hitting a
   * public route is still a guest as far as the guard is concerned.
   * 这条路由是否公开，即无需会话即可回答。公开是路由的属性而不是请求的属性：成员访问公开路由时，在守卫看来仍是访客。
   * @param method - the request method.
   * @param path - the path.
   * @returns true when no session is needed.
   */
  readonly isPublic: (method: 'GET' | 'POST', path: string) => boolean
}

/** One route's handler: it receives a resolved principal (or `null` on a public route). 一条路由的处理器：接收已解析主体（公开路由为 `null`）。 */
export type RouteHandler = (input: {
  readonly request: HttpRequest
  readonly principal: Principal | null
  /**
   * The path parameters the pattern matched, e.g. `id` from `/api/topic/:id`.
   *
   * Passed through rather than dropped: a route that declares a parameter and a
   * handler that cannot read it is a route that silently answers the wrong record —
   * exactly the bug this field was added to fix.
   * 模式匹配到的路径参数，例如 `/api/topic/:id` 的 `id`。透传而不是丢弃：声明了参数而处理器读不到它，就是一条静默回答
   * 错误记录的路由——正是加入本字段要修的缺陷。
   */
  readonly params: Readonly<Record<string, string>>
}) => Promise<unknown>

/** One registered route. 一条已登记的路由。 */
export interface RouteEntry {
  readonly key: string
  readonly method: 'GET' | 'POST'
  /** The path pattern; `:name` segments become parameters. 路径模式；`:name` 段成为参数。 */
  readonly pattern: string
  readonly handler: RouteHandler
}

/** A route matched to a request, with its path parameters. 与请求匹配的路由及其路径参数。 */
export interface RouteMatch {
  readonly entry: RouteEntry
  readonly params: Readonly<Record<string, string>>
}

/**
 * Match a request path against a route pattern.
 *
 * `:name` matches exactly one non-empty segment, which is enough for every path
 * in api.md and keeps the matcher small enough to trust.
 * 将请求路径与路由模式匹配。`:name` 恰好匹配一个非空段，这对 api.md 中的每条路径都够用，也让匹配器小到值得信任。
 * @param pattern - the route pattern.
 * @param path - the request path.
 * @returns the parameters, or `undefined` when it does not match.
 */
export function matchPath(pattern: string, path: string): Record<string, string> | undefined {
  const expected = pattern.split('/')
  const actual = path.split('/')
  if (expected.length !== actual.length) return undefined
  const params: Record<string, string> = {}
  for (let index = 0; index < expected.length; index += 1) {
    const segment = expected[index] ?? ''
    const value = actual[index] ?? ''
    if (segment.startsWith(':')) {
      if (value === '') return undefined
      params[segment.slice(1)] = decodeURIComponent(value)
      continue
    }
    if (segment !== value) return undefined
  }
  return params
}

/**
 * Find the route that answers a request.
 * @param routes - the route table.
 * @param method - the request method.
 * @param path - the request path.
 * @returns the match, or `undefined` when nothing answers.
 */
export function findRoute(
  routes: readonly RouteEntry[],
  method: 'GET' | 'POST',
  path: string,
): RouteMatch | undefined {
  for (const entry of routes) {
    if (entry.method !== method) continue
    const params = matchPath(entry.pattern, path)
    if (params !== undefined) return { entry, params }
  }
  return undefined
}

/**
 * Run one request through the fixed pipeline.
 *
 * The three refusals have three different transports on purpose: 428 for the
 * install gate (a precondition, not an error), 401 for a missing session on a route
 * that needs one, and 200 with an error envelope for a permission refusal — because
 * `2` is a business answer the console must render, not a transport failure.
 * 一次请求穿过固定的流水线。三种拒绝刻意有三种传输：安装闸门用 428（前置条件而非错误）、需要会话的路由缺少会话用
 * 401、权限拒绝用 200 加错误信封——因为 `2` 是运营台必须渲染的业务答案，而不是传输失败。
 * @param deps - the pipeline seams.
 * @param routes - the route table.
 * @param request - the request.
 * @returns the response.
 */
export async function runPipeline(
  deps: PipelineDeps,
  routes: readonly RouteEntry[],
  request: HttpRequest,
): Promise<HttpResponse> {
  if (!mayPassInstallGate(await deps.installed(), request.path)) {
    return { status: INSTALL_REQUIRED_STATUS, body: installRequiredBody() as Envelope<unknown> }
  }
  const match = findRoute(routes, request.method, request.path)
  if (match === undefined) return notFound()

  const isPublic = deps.isPublic(request.method, match.entry.pattern)
  const principal = await deps.principal(request.headers)
  if (!isPublic) {
    if (principal === null) return { status: 401, body: fail(notLogin()) }
    try {
      guard(principal, request.method, match.entry.pattern)
    } catch (error: unknown) {
      return { status: 200, body: fail(refusalOf(error)) }
    }
  }
  return execute(match.entry, request, principal, match.params)
}

/**
 * Run the handler and turn its outcome — value or refusal — into a response.
 * @param entry - the matched route.
 * @param request - the request.
 * @param principal - the resolved principal.
 * @returns the response.
 */
async function execute(
  entry: RouteEntry,
  request: HttpRequest,
  principal: Principal | null,
  params: Readonly<Record<string, string>>,
): Promise<HttpResponse> {
  try {
    const data = await entry.handler({ request, principal, params })
    return { status: 200, body: ok(data) }
  } catch (error: unknown) {
    const { body } = envelopeOf(error)
    return { status: 200, body }
  }
}

/**
 * Narrow a caught refusal to its code and message.
 * @param error - the caught value.
 * @returns the refusal the envelope needs.
 */
function refusalOf(error: unknown): ForumError {
  const { body } = envelopeOf(error)
  return { name: 'ForumError', message: body.message, code: body.errorCode } as ForumError
}

/**
 * The 404 response for a path nothing answers.
 * @returns the response.
 */
function notFound(): HttpResponse {
  return {
    status: 404,
    body: { success: false, data: null, message: '接口不存在', errorCode: -1 },
  }
}
