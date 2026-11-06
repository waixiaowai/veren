/**
 * The console's data reads: the admin routes the console table consumes.
 *
 * The console is the one screen whose reads are not public, so every read here carries
 * the refusal through instead of flattening it — a member who opened the console by
 * accident must see "no permission", not an empty table that looks like no data.
 *
 * 运营台的数据读取：运营台表格消费的管理路由。
 *
 * 运营台是唯一一个读取不公开的屏，因此这里每次读取都把拒绝原样带出而不是抹平——误点进运营台的成员必须看到「没有权限」，
 * 而不是一张看起来像没数据的空表。
 *
 * @module @veren/forum-ui/client/api-console
 */

import { API_PREFIX, type ReadFailure } from './api.ts'

/** What one console read produced: data, or the reason there is none. 一次运营台读取的结果：有数据，或没有的原因。 */
export type ConsoleResult<T> =
  | { readonly ok: true, readonly data: T }
  | { readonly ok: false, readonly failure: ReadFailure }

/** One topic row the admin list answers. 管理列表答复的一条话题行。 */
export interface AdminTopicRow {
  readonly id: string
  readonly title: string
  readonly author: string
  readonly kind: 'topic' | 'tweet' | 'qa'
  readonly status: 'published' | 'pending' | 'deleted'
  readonly replyCount: number
  readonly viewCount: number
  readonly createdAt: number
}

/** One console page: the rows and the pager facts. 一页运营台数据：行与分页事实。 */
export interface ConsolePage<T> {
  readonly rows: readonly T[]
  readonly total: number
  readonly page: number
  readonly limit: number
}

/**
 * Read one page of the admin topic list.
 * 读一页管理话题列表。
 * @param options - the fetch implementation, the page and its size.
 * @returns the page, or the refusal.
 */
export async function fetchAdminTopics(options: {
  readonly fetchImpl: typeof fetch
  readonly page?: number
  readonly limit?: number
}): Promise<ConsoleResult<ConsolePage<AdminTopicRow>>> {
  return postJson(options, `${API_PREFIX}/admin/topic/list`, { page: options.page ?? 1, limit: options.limit ?? 20 })
}

/**
 * One console action on one topic: audit, recommend, sticky, solve, delete or restore.
 * 对一条话题的一次运营动作：审核、推荐、置顶、解决、删除或恢复。
 * @param fetchImpl - the fetch implementation.
 * @param action - the route segment after `/admin/topic/`.
 * @param topicId - the topic.
 * @param pass - for the audit action, whether it passes review.
 * @returns whether the site took the action.
 */
export async function adminTopicAction(
  fetchImpl: typeof fetch,
  action: 'audit' | 'recommend' | 'sticky' | 'solve' | 'delete' | 'restore',
  topicId: string,
  pass?: boolean,
): Promise<ConsoleResult<{ readonly changed: boolean }>> {
  try {
    const suffix = action === 'audit' ? `audit/${encodeURIComponent(topicId)}` : `${action}/${encodeURIComponent(topicId)}`
    const body = action === 'audit' ? JSON.stringify({ pass: pass ?? true }) : '{}'
    const response = await fetchImpl(`${API_PREFIX}/admin/topic/${suffix}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    })
    if (response.status === 401) return { ok: false, failure: 'notLogin' }
    if (response.status === 403) return { ok: false, failure: 'noPermission' }
    const envelope = await response.json() as { success: boolean, data?: { changed?: boolean } }
    return envelope.success
      ? { ok: true, data: { changed: envelope.data?.changed === true } }
      : { ok: false, failure: 'unexpected' }
  } catch {
    return { ok: false, failure: 'network' }
  }
}

/**
 * Post one JSON body to an admin route and read the paged answer.
 * 向管理路由提交一个 JSON 主体并读取分页答复。
 * @param options - the fetch implementation and the paging params.
 * @param path - the admin path.
 * @param body - the request body.
 * @returns the page, or the refusal.
 */
async function postJson<T extends ConsolePage<AdminTopicRow>>(
  options: { readonly fetchImpl: typeof fetch, readonly page?: number, readonly limit?: number },
  path: string,
  body: Readonly<Record<string, number>>,
): Promise<ConsoleResult<T>> {
  try {
    const response = await options.fetchImpl(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (response.status === 401) return { ok: false, failure: 'notLogin' }
    if (response.status === 403) return { ok: false, failure: 'noPermission' }
    const envelope = await response.json() as { success: boolean, data?: T }
    return envelope.success && envelope.data !== undefined
      ? { ok: true, data: envelope.data }
      : { ok: false, failure: 'unexpected' }
  } catch {
    return { ok: false, failure: 'network' }
  }
}
