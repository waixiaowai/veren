/**
 * The forum plugin entry: the class the Loader instantiates.
 *
 * **One shape only.** The Loader's rule is simple and unforgiving: a module with a
 * `default` export has that treated as the plugin, and `apply` never runs; a module
 * with a class export gets the class constructed and `Service.init` run. Carrying both
 * makes the plugin behave differently depending on which rule wins — which is exactly
 * the bug this package spent two rounds on: the service activated (so the token was
 * minted and the tables created) while the HTTP surface silently never mounted.
 *
 * Therefore: the class is the entry, `Service.init` opens the database and mounts the
 * surface, and there is no `apply` and no `default` to compete with it.
 *
 * 论坛插件入口：Loader 实例化的类。
 *
 * **只有一种形态。** Loader 的规则简单且不留情面：模块有 `default` 导出时它被当作插件本体，`apply` 永不运行；
 * 有类导出时它构造该类并运行 `Service.init`。两者都有，插件的行为就取决于哪条规则生效——正是本包花了两轮才定位的缺陷：
 * 服务激活了（口令生成、表建好了），而 HTTP 面静默地从未挂上。因此：类是入口，`Service.init` 打开数据库并挂载面，
 * 没有 `apply`、没有 `default` 与之竞争。
 *
 * @module @veren/forum
 */

export { Config } from './config.ts'
export type { DbDialect, ForumConfig } from './config.ts'
export { FORUM_PLUGIN_NAME } from './meta.ts'
export { dataSourceOptionsOf, openDatabase } from './database.ts'
import type { ForumService as ForumServiceFace } from './service.ts'
export { ForumService } from './service.ts'
export { ForumService as default } from './service.ts'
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
export {
  SEED_BADGES, SEED_CATEGORIES, SEED_LEVELS, SEED_TASKS, seedNoticeConfig,
  type SeedBadge, type SeedCategory, type SeedLevel, type SeedTask,
} from './seed.ts'
export { bindOwner, seedSite, seedWelcomeTopic } from './installer.ts'
export { createBootstrapStore, createTokenFile } from './installer-store.ts'
export { buildRoutes, isPublicRoute, PUBLIC_ROUTES, ROUTE_TABLE, type RouteSpec } from './routes.ts'
export { FORUM_HTTP_PREFIX, mountHttp, usePublicPatterns } from './http-mount.ts'

/**
 * The service face a consumer sees as `ctx.forum`.
 * 使用方以 `ctx.forum` 看到的服务面。
 */
declare module '@deepseek-ai/cordis' {
  interface Context {
    /** The forum host service. 论坛宿主服务。 */
    forum: ForumServiceFace
  }
}
