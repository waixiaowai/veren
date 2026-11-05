/**
 * The discover module: making content findable again.
 *
 * discover.md's whole thesis is one sentence — 索引与地图都是可重建的投影 — and
 * every rule in this package follows from it: search degrades to an empty page
 * instead of a server error, index updates never block a write, only public
 * content enters the index, and a rebuild can always replace everything.
 *
 * 检索模块：让内容重新可被找到。
 *
 * discover.md 的全部命题就是一句话——索引与地图都是可重建的投影——本包每条规则都由此推出：检索降级为空页而不是
 * 服务器错误、索引更新从不阻塞写入、只有公开内容进入索引、重建总能替换一切。
 *
 * @module @veren/forum-discover
 */

export type {
  CategoryNav, DiscoverLog, IndexDocument, IndexKind, LinkNav, NavStore, ReindexStatus, SearchHit,
  SearchIndex, SearchPage, SearchQuery, SitemapSink,
} from './ports.ts'
export { INDEX_KINDS } from './ports.ts'

export type { SnipetSource } from './search.ts'
export {
  dropDocument, normalizeQuery, refreshDocument, Reindexer, REBUILD_BATCH_SIZE, search,
  SEARCH_PAGE_MAX, SEARCH_PAGE_SIZE, snippetOf,
} from './search.ts'

export type { SitemapEntry } from './sitemap.ts'
export {
  escapeXml, generateSitemap, renderIndex, renderShard, SITEMAP_INDEX_NAME, SITEMAP_SHARD_SIZE,
  sitemapEntryPoint,
} from './sitemap.ts'

export { categoryTree, flattenCategories, linkList, tagList } from './nav.ts'
