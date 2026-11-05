/**
 * The HTTP surface: the site's routes as data, plus the one adapter that binds them.
 *
 * The table is written as data — method, pattern, key — so it can be read, asserted
 * on and inspected without a running service. The handlers are a separate map
 * parameterised by the service. That split is what makes "does the public list match
 * the routes we serve" a question a test can answer, instead of one only a booted
 * host could.
 *
 * HTTP 面：站点的路由作为数据，加上一个把它们绑定起来的适配器。
 *
 * 表写成数据——方法、模式、键——因此不需要运行中的服务就能读取、断言与检查。处理器是另一个以服务为参数的映射。这条
 * 分界正是「公开清单与我们服务的路由是否一致」成为一个测试能回答的问题、而不是只有已启动的宿主才能回答的原因。
 *
 * @module @veren/forum/routes
 */

import type { RouteEntry } from '@veren/forum-http'
import type { InstallInput } from '@veren/forum-bootstrap'
import type { Principal } from '@veren/forum-access'
import type { ForumService } from './service.ts'

/** One route as data. 一条作为数据的路由。 */
export interface RouteSpec {
  readonly key: string
  readonly method: 'GET' | 'POST'
  readonly pattern: string
  /** Whether it answers without a session. 是否无需会话即可回答。 */
  readonly public: boolean
}

/**
 * Every route a site serves, in the design's product-end order.
 *
 * `public` is written on the row rather than kept in a second list, so a route and
 * its visibility can never drift apart — the list a test reads is the same list the
 * router serves.
 * 站点服务的每条路由，按设计的产品端顺序。`public` 写在行上而不是另存一份清单，因此一条路由与它的可见性永远不会
 * 漂移——测试读的清单就是路由服务的清单。
 */
export const ROUTE_TABLE: readonly RouteSpec[] = [
  // 安装端：站点未安装时唯一可用的写入口，凭一次性口令 / Installer end: the only write open before installation, gated by the one-time token
  { key: 'install.status', method: 'GET', pattern: '/api/install/status', public: true },
  { key: 'install.submit', method: 'POST', pattern: '/api/install/install', public: true },

  // 社区端：公开读取 / Community end: public reads
  { key: 'config.public', method: 'GET', pattern: '/api/config/configs', public: true },
  { key: 'topic.list', method: 'GET', pattern: '/api/topic/topics', public: true },
  { key: 'topic.detail', method: 'GET', pattern: '/api/topic/:id', public: true },
  { key: 'article.detail', method: 'GET', pattern: '/api/article/:id', public: true },
  { key: 'search.topics', method: 'GET', pattern: '/api/search/topic', public: true },

  // 成员端：需要会话 / Member end: session required
  { key: 'user.current', method: 'GET', pattern: '/api/user/current', public: false },
  { key: 'user.messages', method: 'GET', pattern: '/api/user/messages', public: false },

  // 写入端：需要会话，规则由领域包判定 / Write end: session required, rules decided by the domain packages
  { key: 'topic.create', method: 'POST', pattern: '/api/topic/create', public: false },

  // 运营端：权限由 @veren/forum-access 的路由映射判定 / Console end: permission via the access route map
  { key: 'admin.overview', method: 'GET', pattern: '/api/admin/common/overview', public: false },
  { key: 'admin.topics', method: 'POST', pattern: '/api/admin/topic/list', public: false },
  { key: 'admin.users', method: 'POST', pattern: '/api/admin/user/list', public: false },
  { key: 'admin.reports', method: 'POST', pattern: '/api/admin/user-report/list', public: false },
]

/** The patterns that answer without a session. 无需会话即可回答的模式。 */
export const PUBLIC_ROUTES: readonly string[] = ROUTE_TABLE
  .filter(route => route.public)
  .map(route => route.pattern)

/**
 * Whether a route answers without a session.
 * @param _method - the request method.
 * @param pattern - the matched route pattern.
 * @returns true when the route is public.
 */
export function isPublicRoute(_method: 'GET' | 'POST', pattern: string): boolean {
  return PUBLIC_ROUTES.includes(pattern)
}

/**
 * Bind the table to a service, producing the entries the pipeline runs.
 *
 * A handler is a read or a delegation and nothing else: no rule is decided here,
 * which is what keeps the API and the console from ever disagreeing.
 * 把表绑定到服务上，产出流水线运行的条目。处理器只是读取或委托，别无其他：这里不做任何规则判定，这正是让 API 与运营台
 * 永远不会产生分歧的原因。
 * @param service - the forum service.
 * @returns the route entries.
 */
export function buildRoutes(service: ForumService): readonly RouteEntry[] {
  return ROUTE_TABLE.map(route => ({ key: route.key, method: route.method, pattern: route.pattern, handler: handlerOf(route.key, service) }))
}

/**
 * Resolve one handler by its key.
 *
 * Keyed rather than captured in the table so the table stays serialisable data; a key
 * with no handler throws at build time instead of returning a route that 500s.
 * 按键解析处理器，而不是在表里捕获闭包，因此表保持可序列化的数据；没有处理器的键在构建期抛出，而不是返回一条会 500 的
 * 路由。
 * @param key - the route key.
 * @param service - the forum service.
 * @returns the handler.
 */
function handlerOf(key: string, service: ForumService): RouteEntry['handler'] {
  const handler = HANDLERS[key]
  if (handler === undefined) throw new Error(`[forum] route ${key} has no handler`)
  // 管道已把路径参数透传进来；这里只做形状对齐，让处理器看到一个完整的 `HandlerInput`。
  // The pipeline already passes the path parameters through; this only aligns the shape
  // so a handler sees a complete `HandlerInput`.
  return async input => await handler({
    request: input.request,
    params: input.params as Readonly<Record<string, string>>,
    principal: input.principal,
  }, service)
}

/** The request facts a handler may read. 处理器可读取的请求事实。 */
interface HandlerInput {
  readonly request: {
    readonly query: Readonly<Record<string, string>>
    readonly body: unknown
    /** The client address, for rate limiting and audit. 客户端地址，用于频控与审计。 */
    readonly ip: string
  }
  /** The path parameters the route pattern matched, e.g. `id` from `/api/topic/:id`. 路由模式匹配到的路径参数。 */
  readonly params: Readonly<Record<string, string>>
  readonly principal: Principal | null
}

/** One handler, given the service. 一个处理器，接收服务。 */
type Handler = (input: HandlerInput, service: ForumService) => Promise<unknown>

/** The handlers, one per route key. 处理器，每个路由键一个。 */
const HANDLERS: Readonly<Record<string, Handler>> = {
  'install.status': async (_input, service) => ({ installed: await service.installed() }),
  'install.submit': async (input, service) => ({ owner: await service.install(installInputOf(input.request.body)) }),
  'config.public': async (_input, service) => await service.publicConfig(),
  'topic.list': async (input, service) => await service.catalog(catalogQueryOf(input.request.query)),
  'topic.detail': async (input, service) => await service.topic(input.params.id ?? ''),
  'article.detail': async (input, service) => await service.article(input.params.id ?? ''),
  'search.topics': async (input, service) => await service.search(input.request.query.q ?? ''),
  'user.current': async input => input.principal,
  'user.messages': async (input, service) => {
    if (input.principal === null) throw new Error('forum: the inbox requires a session')
    return await service.inbox(input.principal.memberId)
  },
  'topic.create': async (input, service) => {
    if (input.principal === null) throw new Error('forum: publishing requires a session')
    const body = typeof input.request.body === 'object' && input.request.body !== null
      ? input.request.body as Record<string, unknown>
      : {}
    const text = (key: string): string => (typeof body[key] === 'string' ? body[key] as string : '')
    return await service.publish({
      principal: input.principal,
      kind: body.kind === 'tweet' || body.kind === 'qa' ? body.kind : 'topic',
      ...body.categoryId === undefined ? {} : { categoryId: text('categoryId') },
      ...body.title === undefined ? {} : { title: text('title') },
      content: text('content'),
      ...body.hideContent === undefined ? {} : { hideContent: text('hideContent') },
      ...Array.isArray(body.tags) ? { tags: body.tags.filter((tag): tag is string => typeof tag === 'string') } : {},
      ...typeof body.bountyScore === 'number' ? { bountyScore: body.bountyScore } : {},
      ip: input.request.ip,
    })
  },
  'admin.overview': async (_input, service) => await service.overview(),
  'admin.topics': async (input, service) => await service.list('topic', pageOf(input.request.query)),
  'admin.users': async (input, service) => await service.list('user', pageOf(input.request.query)),
  'admin.reports': async (input, service) => await service.list('userReport', pageOf(input.request.query)),
}

/**
 * Build the catalog query from the request's query string.
 * @param query - the request query.
 * @returns the catalog query.
 */
function catalogQueryOf(query: Readonly<Record<string, string>>): {
  readonly boardId?: string
  readonly keyword?: string
  readonly tag?: string
  readonly sort?: 'heat' | 'new' | 'views'
} {
  const sort = query.sort
  return {
    ...(query.categoryId === undefined || query.categoryId === '' ? {} : { boardId: query.categoryId }),
    ...(query.q === undefined ? {} : { keyword: query.q }),
    ...(query.tag === undefined ? {} : { tag: query.tag }),
    ...(sort === 'heat' || sort === 'new' || sort === 'views' ? { sort } : {}),
  }
}

/**
 * Read the one-based page number from the request query.
 * @param query - the request query.
 * @returns the page number, defaulting to one.
 */
function pageOf(query: Readonly<Record<string, string>>): number {
  const raw = Number(query.page ?? '1')
  return Number.isFinite(raw) && raw >= 1 ? Math.trunc(raw) : 1
}

/**
 * Turn a request body into the installer's input.
 *
 * Coerced field by field rather than cast: the installer's rules then see exactly the
 * shape they were written against, and a body missing a field is refused by the
 * token check instead of crashing on `undefined`.
 * 逐字段转换而不是断言：安装器的规则因此看到它当初所针对的形状，缺少字段的请求体会被口令检查拒绝，而不是在 `undefined`
 * 上崩溃。
 * @param body - the parsed request body.
 * @returns the installer input.
 */
function installInputOf(body: unknown): InstallInput {
  const source = typeof body === 'object' && body !== null ? body as Record<string, unknown> : {}
  const text = (key: string): string => (typeof source[key] === 'string' ? source[key] as string : '')
  const language = text('language') === 'en-US' ? 'en-US' : 'zh-CN'
  const db = typeof source.dbConfig === 'object' && source.dbConfig !== null
    ? source.dbConfig as Record<string, unknown>
    : {}
  const dialect = db.type === 'mysql' || db.type === 'postgresql' ? db.type : 'sqlite'
  return {
    siteTitle: text('siteTitle'),
    siteDescription: text('siteDescription'),
    baseURL: text('baseURL'),
    dbConfig: { type: dialect },
    username: text('username'),
    password: text('password'),
    avatar: text('avatar'),
    language,
    setupToken: text('setupToken'),
  }
}
