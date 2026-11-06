/**
 * Reading the design's query parameters off one request.
 *
 * `routes.ts` keeps the route table and the handler map; turning a query string into a typed
 * argument is a different job, and one that grows with every list endpoint.
 *
 * `routes.ts` 保留路由表与处理器映射；把查询串变成有类型的参数是另一件事，而它会随每一个列表端点增长。
 *
 * @module @veren/forum/query-params
 */

/**
 * Build the catalog query from the request's query string.
 *
 * Every field is included only when the caller sent it: a board filter of `''` would mean "the
 * board named empty string", which is not the same as "no board filter".
 * 由请求查询串构造目录查询。每个字段只在调用方确实发送时才出现：`''` 的板块筛选意味着「名字为空串的板块」，与「不筛板块」
 * 不是一回事。
 * @param query - the request query.
 * @returns the catalog query.
 */
export function catalogQueryOf(query: Readonly<Record<string, string>>): {
  readonly boardId?: string
  readonly keyword?: string
  readonly tag?: string
  readonly sort?: 'heat' | 'new' | 'views'
  readonly cursor?: string
} {
  const sort = query.sort
  return {
    ...(query.categoryId === undefined || query.categoryId === '' ? {} : { boardId: query.categoryId }),
    ...(query.q === undefined ? {} : { keyword: query.q }),
    ...(query.tag === undefined ? {} : { tag: query.tag }),
    ...(sort === 'heat' || sort === 'new' || sort === 'views' ? { sort } : {}),
    ...(query.cursor === undefined || query.cursor === '' ? {} : { cursor: query.cursor }),
  }
}

/**
 * Read the one-based page number from the request query.
 *
 * A missing, non-numeric or out-of-range page answers one rather than refusing: a hand-edited URL
 * should land on the first page, not on an error.
 * 从请求查询里读一基的页码。缺失、非数字或越界的页码答一而不是拒绝：手工改过的 URL 应当落回第一页而不是报错。
 * @param query - the request query.
 * @returns the page number, defaulting to one.
 */
export function pageOf(query: Readonly<Record<string, string>>): number {
  const raw = Number(query.page ?? '1')
  return Number.isFinite(raw) && raw >= 1 ? Math.trunc(raw) : 1
}
