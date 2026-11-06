/**
 * The economy's HTTP router: a small table, not a framework.
 *
 * The design names operations (LED-BAL, QUE-PUB, SET-DEC …) and the browser
 * calls exactly those. A table keeps the operation list visible in one screen,
 * so a new endpoint cannot appear without the design naming it.
 *
 * 经济的 HTTP 路由器：一张小表，不是框架。
 *
 * 设计点名了操作（LED-BAL、QUE-PUB、SET-DEC …），浏览器只调这些。一张表让操作清单在一屏内可见，
 * 因此新端点不可能在设计未点名时出现。
 *
 * @module @veren/economy/http-router
 */

/** One matched request. 一次匹配到的请求。 */
export interface ApiRequest {
  readonly method: 'GET' | 'POST'
  /** The path after the mount prefix, e.g. `/quests/abc/claim`. 挂载前缀之后的路径。 */
  readonly path: string
  readonly query: Readonly<Record<string, string>>
  /** Lower-cased headers. 已小写化的请求头。 */
  readonly headers: Readonly<Record<string, string>>
  /** The parsed JSON body. 解析后的 JSON 请求体。 */
  readonly body: unknown
}

/** One response. 一次响应。 */
export interface ApiResponse {
  readonly status: number
  readonly body: unknown
}

/** A route's handler. 路由处理器。 */
export type RouteHandler = (request: ApiRequest, params: Readonly<Record<string, string>>) => Promise<ApiResponse>

/** One route declaration. 一条路由声明。 */
export interface RouteSpec {
  readonly method: 'GET' | 'POST'
  /** A path pattern with `:name` segments, e.g. `/quests/:id/claim`. 带 `:name` 段的路径模式。 */
  readonly pattern: string
  readonly handle: RouteHandler
}

/**
 * Split a path into its segments, ignoring empty ones.
 * @param path - the path.
 * @returns its segments.
 */
function segmentsOf(path: string): readonly string[] {
  return path.split('/').filter(segment => segment !== '')
}

/**
 * Match one route pattern against one path.
 * @param pattern - the pattern with `:name` segments.
 * @param path - the actual path.
 * @returns the captured parameters, or `undefined` when it does not match.
 */
export function matchPattern(pattern: string, path: string): Readonly<Record<string, string>> | undefined {
  const expected = segmentsOf(pattern)
  const actual = segmentsOf(path)
  if (expected.length !== actual.length) return undefined
  const params: Record<string, string> = {}
  for (let index = 0; index < expected.length; index += 1) {
    const segment = expected[index] as string
    const value = actual[index] as string
    if (segment.startsWith(':')) params[segment.slice(1)] = decodeURIComponent(value)
    else if (segment !== value) return undefined
  }
  return params
}

/**
 * Find the first route matching a request.
 * @param routes - the table.
 * @param request - the request.
 * @returns the route and its parameters, or `undefined`.
 */
export function findRoute(
  routes: readonly RouteSpec[], request: ApiRequest,
): { readonly route: RouteSpec; readonly params: Readonly<Record<string, string>> } | undefined {
  for (const route of routes) {
    if (route.method !== request.method) continue
    const params = matchPattern(route.pattern, request.path)
    if (params !== undefined) return { route, params }
  }
  return undefined
}
