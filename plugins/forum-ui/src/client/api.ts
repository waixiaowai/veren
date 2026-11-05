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

/** One list row as the API returns it. API 返回的一条列表行。 */
export interface ApiTopicRow {
  readonly id: string
  readonly title: string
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
async function readJson<T>(
  options: { readonly fetchImpl: typeof fetch, readonly signal?: AbortSignal },
  path: string,
): Promise<T | undefined> {
  try {
    const response = await options.fetchImpl(path, {
      headers: { accept: 'application/json' },
      ...options.signal === undefined ? {} : { signal: options.signal },
    })
    if (!response.ok) return undefined
    const envelope = await response.json() as Envelope<T>
    return envelope.success ? envelope.data : undefined
  } catch (error: unknown) {
    // 中断是正常生命周期，不是故障。 / An abort is normal lifecycle, not a fault.
    if (error instanceof DOMException && error.name === 'AbortError') return undefined
    return undefined
  }
}
