/**
 * The browser's data seam: where the panel's data actually comes from.
 *
 * `pages.md §1` gives the page only assembly; the client plugin owns the requests.
 * This module *is* that owner for the sidebar panel: it reads the site's plain JSON
 * API over `fetch`, and it never throws into React. Every failure becomes the state
 * the caller renders — because a panel that throws takes the whole host shell down
 * with it, and losing the community panel must never cost the user their editor.
 *
 * The API is the one the server really serves: `/forum/api/*`, the same routes the
 * real host answered during installation. Nothing here invents an endpoint.
 *
 * 浏览器侧的数据接缝：面板数据真正来自的地方。
 *
 * `pages.md §1` 只给页面「组装」职责；请求归客户端插件。本模块就是侧栏面板的那个属主：它用 `fetch` 读站点自己的
 * 纯 JSON API，且**绝不把异常抛进 React**。每个失败都变成调用方要渲染的状态——因为抛错的面板会拽倒整个宿主外壳，而失去
 * 社区面板绝不该让用户赔上编辑器。
 *
 * 这里的 API 就是服务端真正服务的那一套：`/forum/api/*`，即真实宿主在安装时回答过的同一组路由。这里不发明任何端点。
 *
 * @module @veren/forum-ui/client/api
 */

/** The prefix the forum mounts under. 论坛挂载的公共前缀。 */
export const API_PREFIX = '/forum/api'

/**
 * Why a read produced nothing.
 *
 * `readJson` used to answer `undefined` for all of these, which made four different worlds
 * indistinguishable to the caller: a guest, a member without the permission, a network that is
 * down, and a site with no content all collapsed into "no data". That is exactly the four states
 * SYS-17 requires to be visibly different, so the reason is carried out instead of lost.
 *
 * 一次读取没有结果的原因。
 *
 * `readJson` 过去对所有情况都答 `undefined`，使调用方无法区分四种不同的世界：访客、无权限的成员、断网、以及没有
 * 内容的站点——全都塌缩成「没有数据」。而这正是 SYS-17 要求**必须看起来不同**的四个状态，因此原因被带出来而不是丢掉。
 */
export type ReadFailure =
  /** The caller has no session. 调用方没有会话。 */
  | 'notLogin'
  /** The caller is signed in but lacks the code. 调用方已登录但缺少权限码。 */
  | 'noPermission'
  /** The request never reached the site. 请求没有到达站点。 */
  | 'network'
  /** The site answered something that is not this API. 站点答的不是这个 API。 */
  | 'unexpected'

/** What one read produced: either data, or the reason there is none. 一次读取的结果：要么有数据，要么有原因。 */
export type ReadResult<T> =
  | { readonly ok: true, readonly data: T }
  | { readonly ok: false, readonly failure: ReadFailure, readonly errorCode: number }

/** One category row as the API returns it. API 返回的一条分类行。 */
export interface ApiCategory {
  readonly id: string
  readonly parentId: string
  readonly type: 'normal' | 'qa'
  readonly name: string
  readonly description: string
  readonly sortNo: number
  readonly children: readonly ApiCategory[]
}

/** One list row as the API returns it. API 返回的一条列表行。 */
export interface ApiTopicRow {
  readonly id: string
  readonly title: string
  /** A plain-text excerpt of the body, produced by the server's read model. 服务端读取模型生成的正文纯文本摘要。 */
  readonly snippet: string
  readonly kind: 'topic' | 'tweet' | 'qa'
  readonly author: string
  readonly categoryId: string
  readonly tags: readonly string[]
  readonly pinned: boolean
  readonly recommended: boolean
  readonly replyCount: number
  readonly viewCount: number
  readonly likeCount: number
  readonly qaStatus: 'unsolved' | 'solved'
  readonly bounty: number
  readonly createdAt: number
}

/** One topic with its replies. 一个话题及其回复。 */
export interface ApiTopicDetail {
  readonly topic: ApiTopicRow
  readonly body: string
  readonly hideContent: string
  readonly comments: readonly {
    readonly id: string
    readonly depth: number
    readonly author: string
    readonly body: string
    readonly createdAt: number
    readonly likeCount: number
    readonly replies: readonly ApiTopicDetail['comments'][number][]
  }[]
}

/** The envelope every route answers with. 每个路由回答的信封。 */
interface Envelope<T> {
  readonly success: boolean
  readonly data: T
  readonly message: string
  readonly errorCode: number
}

/**
 * Read one catalog page.
 * @param options - the fetch implementation and an abort signal.
 * @returns the rows, or an empty list when the site is unreachable.
 */
export async function fetchFeed(options: {
  readonly fetchImpl: typeof fetch
  readonly signal?: AbortSignal
}): Promise<readonly ApiTopicRow[]> {
  const body = await readJson<{ topics: readonly ApiTopicRow[] }>(options, `${API_PREFIX}/topic/topics`)
  return body?.topics ?? []
}

/**
 * Read the feed while keeping the reason a read produced nothing.
 *
 * The panel needs the reason: a guest must see a login prompt, a member without the code must be
 * told to ask the owner, and a site with no topics must say so rather than spin. `fetchFeed`
 * answers an empty list for all three, which is why the panel could not tell them apart.
 * 读流，同时保留「没有结果」的原因。
 *
 * 面板需要这个原因：访客必须看到登录引导，缺权限的成员必须被告知去请站长授予，而没有话题的站点必须说出来而不是一直
 * 转圈。`fetchFeed` 对三者都答空列表，这正是面板无法区分它们的原因。
 * @param options - the fetch implementation and an abort signal.
 * @returns the rows, or the failure.
 */
/**
 * One page of the feed, with the cursor that continues it.
 *
 * The route answers `nextCursor` and `hasMore`; passing them through is what lets the panel offer
 * "load more" instead of silently truncating at the first page.
 * 一页流，以及继续它的游标。
 *
 * 路由答 `nextCursor` 与 `hasMore`；把它们透传出去，面板才能提供「加载更多」，而不是在第一页悄悄截断。
 */
export interface FeedPage {
  readonly topics: readonly ApiTopicRow[]
  readonly nextCursor: string
  readonly hasMore: boolean
}

/**
 * Read one page of the feed while keeping the reason a read produced nothing.
 *
 * The panel needs the reason: a guest must see a login prompt, a member without the code must be
 * told to ask the owner, and a site with no topics must say so rather than spin. `fetchFeed`
 * answers an empty list for all three, which is why the panel could not tell them apart.
 * 读流的一页，同时保留「没有结果」的原因。
 *
 * 面板需要这个原因：访客必须看到登录引导，缺权限的成员必须被告知去请站长授予，而没有话题的站点必须说出来而不是一直
 * 转圈。`fetchFeed` 对三者都答空列表，这正是面板无法区分它们的原因。
 * @param options - the fetch implementation, an abort signal and the cursor to continue from.
 * @returns the page, or the failure.
 */
export async function fetchFeedResult(options: {
  readonly fetchImpl: typeof fetch
  readonly signal?: AbortSignal
  readonly cursor?: string
  /** Sort order the server understands (query-params.ts). 服务端理解的排序。 */
  readonly sort?: 'new' | 'heat' | 'views'
  /** Board filter, named `categoryId` in the route. 板块筛选，路由里叫 `categoryId`。 */
  readonly categoryId?: string
}): Promise<ReadResult<FeedPage>> {
  const query = new URLSearchParams()
  if (options.cursor !== undefined && options.cursor !== '') query.set('cursor', options.cursor)
  if (options.sort !== undefined) query.set('sort', options.sort)
  if (options.categoryId !== undefined && options.categoryId !== '') query.set('categoryId', options.categoryId)
  const suffix = query.size === 0 ? '' : `?${query.toString()}`
  const result = await readResult<FeedPage>(options, `${API_PREFIX}/topic/topics${suffix}`)
  return result.ok
    ? { ok: true, data: { topics: result.data.topics, nextCursor: result.data.nextCursor ?? '', hasMore: result.data.hasMore === true } }
    : result
}

/**
 * Read the board tree the community navigates by.
 *
 * The route is public (`/api/topic/categories`), so the same read serves a guest and a
 * member; an unreachable or refused read answers an empty list, and the toolbar simply
 * shows "all" — a missing board list must not take the feed down with it.
 * 读社区用来导航的板块树。
 *
 * 该路由是公开的（`/api/topic/categories`），因此同一读取服务访客与成员；读不到或被拒绝时答空列表，工具栏就只显示「全部」
 * ——板块列表缺失不该把内容流一起拖垮。
 * @param options - the fetch implementation and an abort signal.
 * @returns the top-level boards.
 */
export async function fetchCategories(options: {
  readonly fetchImpl: typeof fetch
  readonly signal?: AbortSignal
}): Promise<readonly ApiCategory[]> {
  const body = await readJson<readonly ApiCategory[]>(options, `${API_PREFIX}/topic/categories`)
  return body ?? []
}

/**
 * Read one topic with its replies.
 * @param id - the topic id.
 * @param options - the fetch implementation and an abort signal.
 * @returns the detail, or `undefined` when it does not exist.
 */
export async function fetchTopic(id: string, options: {
  readonly fetchImpl: typeof fetch
  readonly signal?: AbortSignal
}): Promise<ApiTopicDetail | undefined> {
  // 服务端用 `null` 表示「没有这个资源」，而本模块对外只承认一种「不存在」：`undefined`。
  // 统一在一处，调用方就不必同时处理两种空值——那正是漏判的来源。
  // The server answers `null` for "no such resource", while this module admits only one
  // absence: `undefined`. Normalising here means no caller handles both, which is
  // exactly where a missed check comes from.
  const detail = await readJson<ApiTopicDetail | null>(options, `${API_PREFIX}/topic/${encodeURIComponent(id)}`)
  return detail ?? undefined
}

/**
 * Read the caller's inbox.
 * @param options - the fetch implementation and an abort signal.
 * @returns the inbox, or an empty one when the caller has no session.
 */
export async function fetchInbox(options: {
  readonly fetchImpl: typeof fetch
  readonly signal?: AbortSignal
}): Promise<{ readonly unread: number, readonly messages: readonly { readonly id: string, readonly title: string, readonly status: 'unread' | 'read' }[] }> {
  const body = await readJson<{ unread: number, messages: readonly { id: string, title: string, status: 'unread' | 'read' }[] }>(
    options, `${API_PREFIX}/user/messages`,
  )
  return body ?? { unread: 0, messages: [] }
}

/**
 * Read one envelope, returning its data or `undefined`.
 *
 * Deliberately total: a network failure, a non-JSON body, a refused envelope and an
 * aborted request are all "no data" to the caller, which then renders its own state.
 * An abort is distinguished only by not being logged as a fault.
 * 读取一个信封并返回其数据或 `undefined`。刻意做成全函数：网络失败、非 JSON 响应、被拒绝的信封与被中断的请求，对调用方
 * 都是「没有数据」，由它渲染自己的状态。中断只以「不记为故障」这一点体现差别。
 * @param options - the fetch implementation and an abort signal.
 * @param path - the API path.
 * @returns the envelope's data, or `undefined`.
 */
/**
 * Read one path and answer what happened, keeping the failure distinguishable.
 *
 * The error codes are the design's own (`errors.md`): `1` not logged in, `2` no permission. They
 * are carried out rather than flattened, because a guest and a member without the code deserve
 * different screens — one needs a login prompt, the other needs to be told to ask the owner.
 * 读一条路径并答出发生了什么，同时保持失败可区分。
 *
 * 错误码是设计自己的（`errors.md`）：`1` 未登录、`2` 无权限。它们被带出来而不是抹平，因为访客与缺权限的成员应当看到
 * 不同的屏——一个需要登录引导，另一个需要被告知去请站长授予。
 * @param options - the fetch implementation and an abort signal.
 * @param path - the request path.
 * @returns the data, or the failure that explains its absence.
 */
async function readResult<T>(
  options: { readonly fetchImpl: typeof fetch, readonly signal?: AbortSignal },
  path: string,
): Promise<ReadResult<T>> {
  try {
    const response = await options.fetchImpl(path, {
      headers: { accept: 'application/json' },
      ...options.signal === undefined ? {} : { signal: options.signal },
    })
    // 401 是「没有会话」，403 是「有会话但不够」，两者都不是网络问题。
    // A 401 is "no session" and a 403 is "a session without enough"; neither is a network fault.
    if (response.status === 401) return { ok: false, failure: 'notLogin', errorCode: 1 }
    if (response.status === 403) return { ok: false, failure: 'noPermission', errorCode: 2 }
    if (!response.ok) return { ok: false, failure: 'unexpected', errorCode: -1 }
    const envelope = await response.json() as Envelope<T>
    if (envelope.success) return { ok: true, data: envelope.data }
    const failure = envelope.errorCode === 1 ? 'notLogin' : envelope.errorCode === 2 ? 'noPermission' : 'unexpected'
    return { ok: false, failure, errorCode: envelope.errorCode }
  } catch (error: unknown) {
    // 中断是正常生命周期，不是故障；真正到不了站点才是 `network`。
    // An abort is normal lifecycle, not a fault; only failing to reach the site is `network`.
    if (error instanceof DOMException && error.name === 'AbortError') return { ok: false, failure: 'unexpected', errorCode: -1 }
    return { ok: false, failure: 'network', errorCode: -1 }
  }
}

/**
 * Read one path, answering `undefined` for every kind of absence.
 *
 * Kept for the callers that genuinely do not care why: a probe that only needs the body has no use
 * for the distinction, and forcing it to handle four cases would add noise without adding a
 * decision.
 * 读一条路径，对所有「没有」都答 `undefined`。保留给确实不关心原因的调用方：只想要正文的探针用不上这个区分，强迫它
 * 处理四种情况只会增加噪音而不增加判断。
 * @param options - the fetch implementation and an abort signal.
 * @param path - the request path.
 * @returns the data, or `undefined`.
 */
async function readJson<T>(
  options: { readonly fetchImpl: typeof fetch, readonly signal?: AbortSignal },
  path: string,
): Promise<T | undefined> {
  const result = await readResult<T>(options, path)
  return result.ok ? result.data : undefined
}
