/**
 * The list protocol: one pagination semantic for every admin table.
 *
 * console.md key decision 2 is short — 所有管理列表同一套分页与筛选语义 — and the
 * visible consequence is OP-6: a request for `limit: 500` is *clamped* to the cap
 * and still returns correct paging information, not an error. A client that asks
 * for too much gets what the server can afford, plus a truthful total.
 *
 * 列表协议：每张管理表共用一套分页语义。
 *
 * console.md 关键决策 2 很短——所有管理列表同一套分页与筛选语义——可见的后果就是 OP-6：请求 `limit: 500` 被**夹紧**
 * 到上限，并仍返回正确的分页信息，而不是错误。要得太多的客户端拿到服务器负担得起的部分，外加一个如实的总数。
 *
 * @module @veren/forum-console/list
 */

import { can, noPermission, type Principal } from '@veren/forum-access'
import type { PageQuery, PageResult } from './ports.ts'

/** The default page size. 默认页大小。 */
export const DEFAULT_PAGE_SIZE = 20

/** The largest page a table may return. 表格可返回的最大页。 */
export const MAX_PAGE_SIZE = 100

/**
 * Clamp a page request into the range the server serves.
 *
 * A non-numeric or negative page falls back to the first page rather than
 * throwing: paging state usually comes from a URL, and a hand-typed URL should
 * land on page one, not on an error page.
 * 把分页请求夹紧到服务器愿意服务的范围。非数字或负页码回落到第一页而不是抛错：分页状态通常来自 URL，而手敲的
 * URL 应该落到第一页，而不是错误页。
 * @param query - the client's request.
 * @returns the normalized request.
 */
export function normalizePage(query: Partial<PageQuery>): PageQuery {
  const page = Number.isFinite(query.page) ? Math.trunc(query.page as number) : 1
  const limit = Number.isFinite(query.limit) ? Math.trunc(query.limit as number) : DEFAULT_PAGE_SIZE
  return {
    page: Math.max(1, page),
    limit: Math.min(MAX_PAGE_SIZE, Math.max(1, limit)),
    ...(query.filters === undefined ? {} : { filters: query.filters }),
    ...(query.sort === undefined ? {} : { sort: query.sort }),
  }
}

/**
 * The permission code a resource's read requires.
 *
 * Derived rather than looked up in a table, because the convention is the table:
 * `dashboard.<resource>.view` is what `@veren/forum-access` registers for every
 * resource, so adding a resource means adding its codes there and nothing here.
 * 资源读取所需的权限码。由约定派生而不是查表，因为约定本身就是表：`dashboard.<resource>.view` 正是
 * `@veren/forum-access` 为每个资源登记的码，因此新增资源就是去那边加码，这里什么都不用改。
 * @param resource - the resource name.
 * @returns the read code.
 */
export function viewCodeOf(resource: string): string {
  return `dashboard.${resource}.view`
}

/**
 * The console's dependency slice the list needs: a store and the acting principal.
 * 列表所需的运营台依赖切片：一个存储与正在操作的主体。
 */
export interface ListDeps {
  readonly store: { list: (resource: string, query: PageQuery) => Promise<PageResult<Readonly<Record<string, unknown>>>> }
  readonly principal: () => Principal
}

/**
 * Read one page after checking the operator's read permission.
 *
 * The permission is checked here rather than in each handler because console.md
 * key decision 1 forbids the console from owning business rules — the one rule it
 * is allowed to own is "who may look".
 * 在检查操作者读取权限之后读取一页。权限在这里而不是在每个处理器里检查，因为 console.md 关键决策 1 禁止运营台
 * 拥有业务规则——唯一被允许拥有的规则就是「谁能看」。
 * @param deps - the store and the acting principal.
 * @param resource - the resource name.
 * @param query - the client's page request.
 * @returns the page.
 * @throws ForumError - `2` when the operator lacks the resource's read code.
 */
export async function listPage(
  deps: ListDeps,
  resource: string,
  query: Partial<PageQuery>,
): Promise<PageResult<Readonly<Record<string, unknown>>>> {
  const principal = deps.principal()
  if (!can(principal, viewCodeOf(resource))) throw noPermission()
  return deps.store.list(resource, normalizePage(query))
}
