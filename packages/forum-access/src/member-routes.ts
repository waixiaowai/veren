/**
 * The member-facing routes: writing and reading one's own content needs a session, not a
 * permission code.
 *
 * Split from `guard.ts` because this list is *data* the guard consults while `guard.ts` is the
 * decision logic — and the list is the part that grows every time a write endpoint is added.
 * Kept as a closed list rather than a prefix test, so a new console route can never be
 * mistaken for a member route by accident.
 *
 * 成员端路由：写自己的内容与读自己的内容需要会话，而不需要权限码。
 *
 * 从 `guard.ts` 拆出，因为这份清单是守卫查阅的**数据**，而 `guard.ts` 是判定逻辑——而每新增一个写端点，长的正是这份清单。
 * 写成封闭清单而不是前缀判断，因此新增的运营台路由永远不会被误认成成员端路由。
 *
 * @module @veren/forum-access/member-routes
 */

/** One route that needs only a session. 只需要会话的一条路由。 */
export interface MemberRoute {
  readonly method: 'GET' | 'POST'
  readonly pattern: string
}

/** Every member-facing route, written as a closed list. 成员端路由，写成封闭清单。 */
export const MEMBER_ROUTE_PATTERNS: readonly MemberRoute[] = [
  { method: 'POST', pattern: '/api/topic/create' },
  { method: 'POST', pattern: '/api/comment/create' },
  { method: 'POST', pattern: '/api/topic/accept_answer/**' },
  { method: 'POST', pattern: '/api/like/like' },
  { method: 'POST', pattern: '/api/like/unlike' },
  { method: 'POST', pattern: '/api/favorite/add' },
  { method: 'POST', pattern: '/api/favorite/delete' },
  { method: 'POST', pattern: '/api/fans/follow' },
  { method: 'POST', pattern: '/api/fans/unfollow' },
  { method: 'POST', pattern: '/api/article/create' },
  { method: 'POST', pattern: '/api/article/edit/**' },
  { method: 'POST', pattern: '/api/article/delete/**' },
  { method: 'POST', pattern: '/api/topic/edit/**' },
  { method: 'POST', pattern: '/api/login/signout' },
  { method: 'POST', pattern: '/api/user/set_username' },
  { method: 'POST', pattern: '/api/user/set_email' },
  { method: 'POST', pattern: '/api/user/set_password' },
  { method: 'POST', pattern: '/api/user/update_password' },
  { method: 'POST', pattern: '/api/user/update_avatar' },
  { method: 'POST', pattern: '/api/user/send_verify_email' },
  { method: 'GET', pattern: '/api/user/current' },
  { method: 'GET', pattern: '/api/user/messages' },
  { method: 'GET', pattern: '/api/user/favorites' },
  { method: 'POST', pattern: '/api/checkin/checkin' },
  { method: 'GET', pattern: '/api/like/liked_ids' },
  { method: 'GET', pattern: '/api/user/bindings' },
  { method: 'POST', pattern: '/api/user/messages/read_all' },
  { method: 'POST', pattern: '/api/user/messages/read/**' },
  { method: 'POST', pattern: '/api/attachment/upload' },
  { method: 'GET', pattern: '/api/attachment/download/**' },
  { method: 'POST', pattern: '/api/attachment/update_download_score' },
  { method: 'GET', pattern: '/api/user/*' },
  { method: 'POST', pattern: '/api/user/update/**' },
]

/**
 * Whether a method-and-pattern pair appears in the member list.
 * @param method - the request method.
 * @param pattern - the matched route pattern.
 * @returns the matching rule, or `undefined`.
 */
export function memberRouteOf(method: 'GET' | 'POST', pattern: string): MemberRoute | undefined {
  return MEMBER_ROUTE_PATTERNS.find(route => route.method === method && route.pattern === pattern)
}

/**
 * The community-side routes that carry their **own** permission code rather than living under
 * the console prefix.
 *
 * `api.md` puts pinning and recommending on `/api/topic/…` while the console's rule table only
 * covers `/api/admin/topic/…`, so without this list those two operations answer "no permission"
 * for everyone — the owner included.
 * `api.md` 把置顶与推荐放在 `/api/topic/…`，而运营台的规则表只覆盖 `/api/admin/topic/…`，因此少了这份清单，这两个操作
 * 对所有人都会回答「没有操作权限」——包括站长。
 */
export const CODED_ROUTE_PATTERNS: readonly (MemberRoute & { readonly codes: readonly string[] })[] = [
  { method: 'POST', pattern: '/api/topic/sticky/**', codes: ['dashboard.topic.sticky'] },
  { method: 'POST', pattern: '/api/topic/recommend/**', codes: ['dashboard.topic.recommend'] },
]

/**
 * Whether a path is a member route.
 * @param method - the request method.
 * @param path - the request path.
 * @returns true when the route needs only a session.
 */
export function isMemberRoute(method: 'GET' | 'POST', path: string): boolean {
  const normalized = withoutQuery(path)
  return MEMBER_ROUTE_PATTERNS.some(rule => rule.method === method && patternMatches(rule.pattern, normalized))
}

/**
 * Drop the query string, if any.
 * @param path - a raw request path.
 * @returns the path without its query.
 */
export function withoutQuery(path: string): string {
  const index = path.indexOf('?')
  return index === -1 ? path : path.slice(0, index)
}

/**
 * The codes a community-side route requires, matched by its pattern.
 *
 * Pattern-matched rather than compared literally: these routes carry an id, so an equality
 * check would only ever match the `:id` placeholder itself and never a real request.
 * 按模式匹配而不是字面比较：这些路由带着 id，等值比较只会匹配到 `:id` 这个占位符本身，永远匹配不到真实请求。
 * @param method - the request method.
 * @param path - the request path.
 * @returns the codes, or `undefined` when the route is not in this list.
 */
export function codedRouteOf(method: 'GET' | 'POST', path: string): readonly string[] | undefined {
  const normalized = withoutQuery(path)
  return CODED_ROUTE_PATTERNS.find(route => route.method === method && patternMatches(route.pattern, normalized))?.codes
}

/**
 * Match one path against a pattern segment by segment, with `*` and `**` as in the guard.
 * @param pattern - the rule pattern.
 * @param path - the request path.
 * @returns true when it matches.
 */
function patternMatches(pattern: string, path: string): boolean {
  const expected = pattern.split('/')
  const actual = path.split('/')
  for (let index = 0; index < expected.length; index += 1) {
    if (expected[index] === '**') return true
    if (actual[index] === undefined) return false
    if (expected[index] !== '*' && expected[index] !== actual[index]) return false
  }
  return expected.length === actual.length
}