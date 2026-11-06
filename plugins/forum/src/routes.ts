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
import { domainError } from '@veren/forum-domain'
import type { InstallInput } from '@veren/forum-bootstrap'
import { ACCOUNT_ROUTE_ROWS, ACCOUNT_FORWARDERS } from './account-routes.ts'
import { ATTACHMENT_HANDLERS, ATTACHMENT_ROUTE_ROWS } from './service-attachment.ts'
import { PROVIDER_HANDLERS, PROVIDER_ROUTE_ROWS } from './service-provider.ts'
import { INBOX_HANDLERS, INBOX_ROUTE_ROWS } from './service-inbox.ts'
import { catalogQueryOf, pageOf } from './query-params.ts'
import type { Principal } from '@veren/forum-access'
import type { ForumService } from './service.ts'

/** One route as data. 一条作为数据的路由。 */
export interface RouteSpec {
  readonly key: string
  readonly method: 'GET' | 'POST'
  readonly pattern: string
  readonly public: boolean
}

/**
 * Every route a site serves, in the design's product-end order.
 *
 * `public` is written on the row rather than kept in a second list, so a route and its
 * visibility can never drift apart: the list a test reads is the list the router serves.
 * 站点服务的每条路由，按设计的产品端顺序。`public` 写在行上而不是另存一份清单，因此一条路由与它的可见性永远不会漂移：
 * 测试读的清单就是路由服务的清单。
 */
export const ROUTE_TABLE: readonly RouteSpec[] = [
  // 安装端：站点未安装时唯一可用的写入口，凭一次性口令 / Installer end: the only write open before installation, gated by the one-time token
  { key: 'install.status', method: 'GET', pattern: '/api/install/status', public: true },
  { key: 'install.submit', method: 'POST', pattern: '/api/install/install', public: true },

  // 社区端：公开读取 / Community end: public reads
  { key: 'config.public', method: 'GET', pattern: '/api/config/configs', public: true },  { key: 'category.tree', method: 'GET', pattern: '/api/topic/categories', public: true },
  { key: 'category.navs', method: 'GET', pattern: '/api/topic/category_navs', public: true },
  { key: 'category.one', method: 'GET', pattern: '/api/topic/category/:id', public: true },
  { key: 'topic.list', method: 'GET', pattern: '/api/topic/topics', public: true },
  { key: 'topic.detail', method: 'GET', pattern: '/api/topic/:id', public: true },
  { key: 'article.list', method: 'GET', pattern: '/api/article/articles', public: true },
  { key: 'article.detail', method: 'GET', pattern: '/api/article/:id', public: true },
  { key: 'search.topics', method: 'GET', pattern: '/api/search/topic', public: true },

  // 成员端：需要会话 / Member end: session required
  { key: 'user.current', method: 'GET', pattern: '/api/user/current', public: false },
  { key: 'user.update', method: 'POST', pattern: '/api/user/update/:id', public: false },
  { key: 'user.messages', method: 'GET', pattern: '/api/user/messages', public: false },
  ...PROVIDER_ROUTE_ROWS,
  ...INBOX_ROUTE_ROWS,
  { key: 'user.favorites', method: 'GET', pattern: '/api/user/favorites', public: false },
  { key: 'checkin.submit', method: 'POST', pattern: '/api/checkin/checkin', public: false },
  { key: 'like.likedIds', method: 'GET', pattern: '/api/like/liked_ids', public: false },
  { key: 'user.profile', method: 'GET', pattern: '/api/user/:id', public: false },

  // 写入端：需要会话，规则由领域包判定 / Write end: session required, rules decided by the domain packages
  { key: 'topic.create', method: 'POST', pattern: '/api/topic/create', public: false },
  { key: 'comment.create', method: 'POST', pattern: '/api/comment/create', public: false },
  { key: 'topic.acceptAnswer', method: 'POST', pattern: '/api/topic/accept_answer/:id', public: false },
  { key: 'like.add', method: 'POST', pattern: '/api/like/like', public: false },
  { key: 'like.remove', method: 'POST', pattern: '/api/like/unlike', public: false },
  { key: 'favorite.add', method: 'POST', pattern: '/api/favorite/add', public: false },
  { key: 'favorite.remove', method: 'POST', pattern: '/api/favorite/delete', public: false },
  { key: 'fans.follow', method: 'POST', pattern: '/api/fans/follow', public: false },
  { key: 'fans.unfollow', method: 'POST', pattern: '/api/fans/unfollow', public: false },
  { key: 'article.create', method: 'POST', pattern: '/api/article/create', public: false },
  { key: 'article.edit', method: 'POST', pattern: '/api/article/edit/:id', public: false },
  { key: 'article.delete', method: 'POST', pattern: '/api/article/delete/:id', public: false },
  { key: 'topic.edit', method: 'POST', pattern: '/api/topic/edit/:id', public: false },
  { key: 'topic.sticky', method: 'POST', pattern: '/api/topic/sticky/:id', public: false },
  { key: 'topic.recommend', method: 'POST', pattern: '/api/topic/recommend/:id', public: false },

  // 账号端由 account-routes.ts 提供，运营端由 access 的路由映射判定。
  ...ACCOUNT_ROUTE_ROWS,
  ...ATTACHMENT_ROUTE_ROWS,

  // 运营端：权限由 @veren/forum-access 的路由映射判定 / Console end: permission via the access route map
  { key: 'admin.overview', method: 'GET', pattern: '/api/admin/common/overview', public: false },
  { key: 'admin.topics', method: 'POST', pattern: '/api/admin/topic/list', public: false },
  { key: 'admin.topic.audit', method: 'POST', pattern: '/api/admin/topic/audit/:id', public: false },
  { key: 'admin.topic.recommend', method: 'POST', pattern: '/api/admin/topic/recommend/:id', public: false },
  { key: 'admin.topic.sticky', method: 'POST', pattern: '/api/admin/topic/sticky/:id', public: false },
  { key: 'admin.topic.solve', method: 'POST', pattern: '/api/admin/topic/solve/:id', public: false },
  { key: 'admin.topic.delete', method: 'POST', pattern: '/api/admin/topic/delete/:id', public: false },
  { key: 'admin.topic.restore', method: 'POST', pattern: '/api/admin/topic/restore/:id', public: false },
  { key: 'admin.search.reindex', method: 'POST', pattern: '/api/admin/search/reindex', public: false },
  { key: 'admin.article.audit', method: 'POST', pattern: '/api/admin/article/audit/:id', public: false },
  { key: 'admin.article.delete', method: 'POST', pattern: '/api/admin/article/delete/:id', public: false },
  { key: 'admin.category.list', method: 'POST', pattern: '/api/admin/category/list', public: false },
  { key: 'admin.category.create', method: 'POST', pattern: '/api/admin/category/create', public: false },
  { key: 'admin.category.update', method: 'POST', pattern: '/api/admin/category/update/:id', public: false },
  { key: 'admin.category.delete', method: 'POST', pattern: '/api/admin/category/delete/:id', public: false },
  { key: 'admin.link.list', method: 'POST', pattern: '/api/admin/link/list', public: false },
  { key: 'admin.link.create', method: 'POST', pattern: '/api/admin/link/create', public: false },
  { key: 'admin.link.update', method: 'POST', pattern: '/api/admin/link/update/:id', public: false },
  { key: 'admin.link.delete', method: 'POST', pattern: '/api/admin/link/delete/:id', public: false },
  { key: 'admin.forbidden-word.list', method: 'POST', pattern: '/api/admin/forbidden-word/list', public: false },
  { key: 'admin.forbidden-word.create', method: 'POST', pattern: '/api/admin/forbidden-word/create', public: false },
  { key: 'admin.forbidden-word.update', method: 'POST', pattern: '/api/admin/forbidden-word/update/:id', public: false },
  { key: 'admin.forbidden-word.delete', method: 'POST', pattern: '/api/admin/forbidden-word/delete/:id', public: false },
  { key: 'admin.userReport.audit', method: 'POST', pattern: '/api/admin/user-report/audit', public: false },
  { key: 'admin.users', method: 'POST', pattern: '/api/admin/user/list', public: false },
  { key: 'admin.reports', method: 'POST', pattern: '/api/admin/user-report/list', public: false },
]

/** The patterns that answer without a session. 无需会话即可回答的模式。 */
export const PUBLIC_ROUTES: readonly string[] = ROUTE_TABLE
  .filter(route => route.public)
  .map(route => route.pattern)

/** Whether a route answers without a session. 一条路由是否无需会话即可应答。 */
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
    /** The original headers, which the identity seams read. 原始请求头，身份接缝读取它。 */
    readonly headers: Headers
  }
  /** The path parameters the route pattern matched, e.g. `id` from `/api/topic/:id`. 路由模式匹配到的路径参数。 */
  readonly params: Readonly<Record<string, string>>
  readonly principal: Principal | null
}

/** One handler, given the service. 一个处理器，接收服务。 */
type Handler = (input: HandlerInput, service: ForumService) => Promise<unknown>

/** The handlers, one per route key. 处理器，每个路由键一个。 */
const HANDLERS: Readonly<Record<string, Handler>> = {
  ...ATTACHMENT_HANDLERS,
  ...PROVIDER_HANDLERS,
  ...INBOX_HANDLERS,
  'install.status': async (_input, service) => ({ installed: await service.installed() }),
  'install.submit': async (input, service) => ({ owner: await service.install(installInputOf(input.request.body)) }),
  'config.public': async (_input, service) => await service.publicConfig(),
  'category.tree': async (_input, service) => await service.run('categories.tree'),
  'category.navs': async (_input, service) => await service.run('categories.navs'),
  'category.one': async (input, service) => await service.run('categories.one', { id: input.params.id }),
  'topic.list': async (input, service) => await service.catalog(catalogQueryOf(input.request.query)),
  'topic.detail': async (input, service) => await mustFind(await service.topic(input.params.id ?? ''), '话题不存在或已删除'),
  'article.detail': async (input, service) => await mustFind(await service.article(input.params.id ?? ''), '文章不存在或已删除'),
  'search.topics': async (input, service) => await service.search(input.request.query.q ?? ''),
  'user.current': async input => input.principal,
  'user.profile': async (input, service) => await service.run('profile.read', { id: input.params.id }),
  'user.update': async (input, service) => await service.run('profile.update', { id: input.params.id, principal: input.principal, body: input.request.body }),
  'user.favorites': async (input, service) => await service.run('favorites.list', { principal: input.principal }),
  'checkin.submit': async (input, service) => await service.run('checkin', { principal: input.principal }),
  'like.likedIds': async (input, service) => await service.run('like.likedIds', { principal: input.principal, body: { ...input.request.query } }),
  'user.messages': async (input, service) => {
    if (input.principal === null) throw new Error('forum: the inbox requires a session')
    return await service.inbox(input.principal.memberId)
  },
  'topic.create': async (input, service) => {
    if (input.principal === null) throw new Error('forum: publishing requires a session')
    const body = bodyOf(input.request.body)
    const text = (key: string): string => (typeof body[key] === 'string' ? body[key] as string : '')
    return await service.publish({
      principal: input.principal,
      kind: body.kind === 'tweet' || body.kind === 'qa' ? body.kind : 'topic',
      ...body.categoryId === undefined ? {} : { categoryId: text('categoryId') },
      ...body.title === undefined ? {} : { title: text('title') },
      content: text('content'),
      ...body.hideContent === undefined ? {} : { hideContent: text('hideContent') },
      ...Array.isArray(body.tags) ? { tags: body.tags.filter((tag): tag is string => typeof tag === 'string') } : {},
      ...Array.isArray(body.attachmentIds)
        ? { attachmentIds: body.attachmentIds.filter((id): id is string => typeof id === 'string') }
        : {},
      ...typeof body.bountyScore === 'number' ? { bountyScore: body.bountyScore } : {},
      ip: input.request.ip,
    })
  },
  'comment.create': async (input, service) => {
    if (input.principal === null) throw new Error('forum: commenting requires a session')
    const body = bodyOf(input.request.body)
    const text = (key: string): string => (typeof body[key] === 'string' ? body[key] as string : '')
    // 目标是话题还是评论由请求指明；缺省按话题处理，因为回复话题是最常见的一种。
    // The request names whether the target is a topic or a comment; topic is the default
    // because replying to a topic is the common case.
    const targetKind = body.targetKind === 'comment' || body.targetKind === 'article' ? body.targetKind : 'topic'
    return {
      commentId: await service.writeComment({
        principal: input.principal,
        target: { kind: targetKind, id: text('targetId') },
        postId: text('postId'),
        content: text('content'),
        ...body.quoteId === undefined ? {} : { quoteId: text('quoteId') },
        ip: input.request.ip,
      }),
    }
  },
  'topic.acceptAnswer': async (input, service) => {
    if (input.principal === null) throw new Error('forum: accepting an answer requires a session')
    return await service.acceptAnswer(input.principal, input.params.id ?? '', bodyOf(input.request.body))
  },
  'like.add': async (input, service) => await service.run('react.like', { principal: input.principal, body: input.request.body }),
  'like.remove': async (input, service) => await service.run('react.unlike', { principal: input.principal, body: input.request.body }),
  'favorite.add': async (input, service) => await service.run('react.favorite', { principal: input.principal, body: input.request.body }),
  'favorite.remove': async (input, service) => await service.run('react.unfavorite', { principal: input.principal, body: input.request.body }),
  'fans.follow': async (input, service) => await service.run('follow.add', { principal: input.principal, body: input.request.body }),
  'fans.unfollow': async (input, service) => await service.run('follow.remove', { principal: input.principal, body: input.request.body }),
  'article.list': async (input, service) => await service.run('article.list', { body: { ...input.request.query } }),
  'article.create': async (input, service) => await service.run('article.publish', { principal: input.principal, body: input.request.body, ip: input.request.ip }),
  'article.edit': async (input, service) => await service.run('article.edit', { principal: input.principal, id: input.params.id, body: input.request.body }),
  'article.delete': async (input, service) => await service.run('article.delete', { principal: input.principal, id: input.params.id }),
  'topic.edit': async (input, service) => await service.run('topic.edit', { principal: input.principal, id: input.params.id, body: input.request.body }),
  'topic.sticky': async (input, service) => await service.run('topic.sticky', { principal: input.principal, id: input.params.id, body: input.request.body }),
  'topic.recommend': async (input, service) => await service.run('topic.recommend', { principal: input.principal, id: input.params.id, body: input.request.body }),
  // 账号十条共用一次转发：它们都是「把请求交给 auth-core」，区别只在路径与字段。
  // The ten account routes share one forwarder: each is "hand the request to auth-core", and
  // only the path and the fields differ.
  ...ACCOUNT_FORWARDERS,
  'admin.overview': async (_input, service) => await service.overview(),
  'admin.topics': async (input, service) => await service.list('topic', pageOf(input.request.query)),
  'admin.topic.audit': async (input, service) => await service.topicAction('audit', input.params.id ?? '', input.request.body),
  'admin.topic.recommend': async (input, service) => await service.topicAction('recommend', input.params.id ?? '', input.request.body),
  'admin.topic.sticky': async (input, service) => await service.topicAction('sticky', input.params.id ?? '', input.request.body),
  'admin.topic.solve': async (input, service) => await service.topicAction('solve', input.params.id ?? '', input.request.body),
  'admin.topic.delete': async (input, service) => await service.topicAction('delete', input.params.id ?? '', input.request.body),
  'admin.topic.restore': async (input, service) => await service.topicAction('restore', input.params.id ?? '', input.request.body),
  'admin.search.reindex': async (_input, service) => await service.reindex(),
  'admin.article.audit': async (input, service) => await service.articleAction('audit', input.params.id ?? ''),
  'admin.article.delete': async (input, service) => await service.articleAction('delete', input.params.id ?? ''),
  'admin.category.list': async (input, service) => await service.crud('category', 'list', '', pageOf(input.request.query)),
  'admin.category.create': async (input, service) => await service.crud('category', 'create', '', bodyOf(input.request.body)),
  'admin.category.update': async (input, service) => await service.crud('category', 'update', input.params.id ?? '', bodyOf(input.request.body)),
  'admin.category.delete': async (input, service) => await service.crud('category', 'delete', input.params.id ?? '', {}),
  'admin.link.list': async (input, service) => await service.crud('link', 'list', '', pageOf(input.request.query)),
  'admin.link.create': async (input, service) => await service.crud('link', 'create', '', bodyOf(input.request.body)),
  'admin.link.update': async (input, service) => await service.crud('link', 'update', input.params.id ?? '', bodyOf(input.request.body)),
  'admin.link.delete': async (input, service) => await service.crud('link', 'delete', input.params.id ?? '', {}),
  'admin.forbidden-word.list': async (input, service) => await service.crud('forbidden-word', 'list', '', pageOf(input.request.query)),
  'admin.forbidden-word.create': async (input, service) => await service.crud('forbidden-word', 'create', '', bodyOf(input.request.body)),
  'admin.forbidden-word.update': async (input, service) => await service.crud('forbidden-word', 'update', input.params.id ?? '', bodyOf(input.request.body)),
  'admin.forbidden-word.delete': async (input, service) => await service.crud('forbidden-word', 'delete', input.params.id ?? '', {}),
  'admin.userReport.audit': async (input, service) => await service.auditReport(input.request.body, input.principal?.memberId ?? ''),
  'admin.users': async (input, service) => await service.list('user', pageOf(input.request.query)),
  'admin.reports': async (input, service) => await service.list('userReport', pageOf(input.request.query)),
}


/**
 * Answer a read that found nothing as a refusal rather than as an empty success.
 *
 * A handler returning `undefined` produces `success: true` with no `data` — the front end cannot
 * tell that from a value it forgot to read, and a reader cannot tell it from a page still loading.
 * A missing resource is a refusal, so it is answered as one.
 * 把「读到了空」答成一次拒绝，而不是一次空成功。
 *
 * 返回 `undefined` 的处理器产出的是 `success: true` 却没有 `data`——前端无法把这与「忘了读某个值」区分，读者也无法
 * 把它与「页面还在加载」区分。资源不存在是一次拒绝，因此按拒绝来答。
 * @param value - what the read found.
 * @param message - the refusal text when it found nothing.
 * @returns the value.
 */
function mustFind<T>(value: T | undefined, message: string): T {
  if (value === undefined) throw domainError(message)
  return value
}

/**
 * Read a request body as a plain record, or an empty one.
 * Handlers read named fields rather than casting the body: an absent or non-object body then
 * yields empty strings, which the domain refuses with its own message instead of the handler
 * throwing on `undefined`.
 * 把请求体读成普通记录，或空记录。处理器读具名字段而不是强转请求体：缺失或非对象的请求体会得到空串，由领域层用它自己的
 * 信息拒绝，而不是处理器在 `undefined` 上抛错。
 * @param body - the parsed request body.
 * @returns the record.
 */
function bodyOf(body: unknown): Record<string, unknown> {
  return typeof body === 'object' && body !== null ? body as Record<string, unknown> : {}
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
