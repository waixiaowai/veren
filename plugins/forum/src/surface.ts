/**
 * The forum root package's public surface: the plugin entry plus the view types the
 * application layer, the Web panel and the Remote namespace all read.
 *
 * The sixteen domain packages each export their own faces; this entry re-exports
 * only what a *consumer outside the forum* needs, so the internal split can change
 * without a downstream import changing.
 *
 * 论坛根包的公共面：插件入口，以及应用层、Web 面板与 Remote 命名空间共同读取的视图类型。
 *
 * 十六个领域包各自导出自己的面；本入口只再导出**论坛之外的消费者**需要的东西，因此内部分包可以变化而下游 import 不变。
 *
 * @module @veren/forum
 */

export { Config } from './config.ts'
export type { DbDialect, ForumConfig } from './config.ts'
export { FORUM_PLUGIN_NAME } from './meta.ts'
export { dataSourceOptionsOf, openDatabase } from './database.ts'
export { ForumService } from './service.ts'
export {
  emptyCatalog, emptyConsolePage, emptyInbox, emptyOverview, missingTopic, noHits, publicConfigOf,
  type CatalogPageView, type ConsolePageView, type InboxPageView, type OverviewView,
  type PublicConfigView,
} from './service-reads.ts'
export type {
  ArticleSummaryView, CatalogQuery, CatalogSort, CommentView, SearchHit, TopicDetailView,
  TopicSummaryView,
} from './views.ts'
export { CATALOG_SORTS } from './views.ts'
