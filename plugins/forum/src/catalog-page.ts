/**
 * Reading one page of the catalog.
 *
 * The route has always accepted a `cursor` and the view has always answered `nextCursor` and
 * `hasMore` — but the reader ignored the cursor and hard-coded "no more", so a site with a thousand
 * topics asked the database for all of them on every page fetch and the client never learned there
 * was another page. This module makes the cursor mean what the contract says it means.
 *
 * 读取目录的一页。
 *
 * 路由一直接受 `cursor`，视图也一直答 `nextCursor` 与 `hasMore`——但读取方忽略游标并把「没有更多」写死，于是上千条
 * 话题的站点每次取页都向数据库要全部，而客户端永远不知道还有下一页。本模块让游标成为契约所说的那样。
 *
 * @module @veren/forum/catalog-page
 */

import type { CatalogQuery } from './views.ts'

/** One page of any list whose rows carry an id. 任何「行带编号」的列表的一页。 */
export interface PageOf<T> {
  readonly topics: readonly T[]
  readonly nextCursor: string
  readonly hasMore: boolean
}

/** How many topics one page holds. 一页容纳多少条话题。 */
export const CATALOG_PAGE_SIZE = 20

/**
 * Slice one page out of the already-ordered list.
 *
 * The cursor is the id of the last topic the caller saw, not an offset: an offset shifts when a
 * new topic arrives at the head, so a client paging with offsets silently sees one topic twice and
 * never sees another. An id stays put.
 * 从已排好序的列表里切出一页。
 *
 * 游标是调用方看到的最后一条话题的编号，不是偏移量：新话题出现在头部时偏移量会整体移动，于是用偏移量翻页的客户端
 * 会静默地重复看到一条、并且永远看不到另一条。编号不会移动。
 * @param ordered - every matching row, already sorted; any row that carries an id.
 * @param query - the query, whose `cursor` names the last topic seen.
 * @returns the page.
 */
export function catalogPageOf<T extends { readonly id: string }>(ordered: readonly T[], query: CatalogQuery): PageOf<T> {
  const start = startAfter(ordered, query.cursor)
  const page = ordered.slice(start, start + CATALOG_PAGE_SIZE)
  const hasMore = start + page.length < ordered.length
  const last = page.at(-1)
  // 没有更多时答空串：一个指向不存在的下一页的游标会让调用方多请求一次空页。
  // Answer an empty cursor when there is no more: a cursor pointing at a page that does not exist
  // makes the caller fetch one empty page for nothing.
  return { topics: page, nextCursor: hasMore && last !== undefined ? last.id : '', hasMore }
}

/**
 * The index to start at, given the cursor.
 *
 * A cursor naming a row that is no longer present (deleted between pages) starts from the
 * beginning: repeating a page is better than silently skipping every topic after the missing one.
 * 给定游标时的起始下标。
 *
 * 游标指向的行已不存在时（两页之间被删除），从头开始：重复一页好过静默跳过缺失那条之后的全部话题。
 * @param ordered - the ordered topics.
 * @param cursor - the last id seen, if any.
 * @returns the start index.
 */
function startAfter(ordered: readonly { readonly id: string }[], cursor: string | undefined): number {
  if (cursor === undefined || cursor === '') return 0
  const index = ordered.findIndex(topic => topic.id === cursor)
  return index < 0 ? 0 : index + 1
}
