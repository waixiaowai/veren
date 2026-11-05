/**
 * The service's read surface: the projections the Web panel and the application
 * pages consume.
 *
 * Every method here is a read; the writes live in the domain packages and are
 * reached through the same service, but none of them is re-implemented here. A read
 * that cannot be served yet — because the SQL repositories are still being wired —
 * answers with the empty projection its caller can render, never with an exception
 * the page would have to swallow.
 *
 * 服务的读取面：Web 面板与应用页面消费的投影。
 *
 * 这里每个方法都是读取；写入住在领域包里、经同一个服务触达，但没有一个在这里被重新实现。暂时还服务不了的读取——因为
 * SQL 仓储仍在接线——以调用方能渲染的空投影作答，绝不抛出页面不得不吞掉的异常。
 *
 * @module @veren/forum/service-reads
 */

import type { ConfigSnapshot } from '@veren/forum-config'
import type {
  CatalogQuery, SearchHit, TopicDetailView, TopicSummaryView,
} from './views.ts'

/** The guest-visible configuration a page renders in its chrome. 页面在外壳里渲染的访客可见配置。 */
export interface PublicConfigView {
  readonly siteTitle: string
  readonly siteDescription: string
  readonly modules: Readonly<Record<string, boolean>>
  readonly loginMethods: readonly string[]
}

/** One catalog page. 一页目录。 */
export interface CatalogPageView {
  readonly topics: readonly TopicSummaryView[]
  readonly nextCursor: string
  readonly hasMore: boolean
}

/** One inbox page. 一页收件箱。 */
export interface InboxPageView {
  readonly unread: number
  readonly messages: readonly {
    readonly id: string
    readonly title: string
    readonly status: 'unread' | 'read'
    readonly createdAt: number
  }[]
}

/** The console overview. 运营概览。 */
export interface OverviewView {
  readonly metrics: Readonly<Record<string, number>>
  readonly pending: Readonly<Record<string, number>>
  readonly recent: {
    readonly topics: readonly { readonly id: string; readonly title: string }[]
    readonly users: readonly { readonly id: string; readonly title: string }[]
  }
}

/** One console page. 一页运营台列表。 */
export interface ConsolePageView {
  readonly rows: readonly Readonly<Record<string, unknown>>[]
  readonly page: { readonly page: number; readonly limit: number; readonly total: number }
}

/**
 * Project the configuration snapshot onto the guest-visible view.
 * @param snapshot - the site configuration.
 * @returns the guest view.
 */
export function publicConfigOf(snapshot: ConfigSnapshot): PublicConfigView {
  const methods: string[] = []
  if (snapshot.login.password) methods.push('password')
  if (snapshot.login.sms) methods.push('sms')
  if (snapshot.login.weixin.enabled) methods.push('weixin')
  if (snapshot.login.google.enabled) methods.push('google')
  if (snapshot.login.github.enabled) methods.push('github')
  for (const provider of snapshot.login.oidc) {
    if (provider.enabled) methods.push(`oidc:${provider.providerKey}`)
  }
  return {
    siteTitle: snapshot.site.title,
    siteDescription: snapshot.site.description,
    modules: {
      topic: snapshot.modules.topic,
      tweet: snapshot.modules.tweet,
      qa: snapshot.modules.qa,
      article: snapshot.modules.article,
    },
    loginMethods: methods,
  }
}

/**
 * The empty catalog page a read answers with before the repositories are wired.
 *
 * An empty page is a truthful answer — "the site has no content yet" — while
 * throwing would tell the reader the site is broken.
 * 仓储接线之前读取所回答的空目录页。空页是一个诚实的答案——「站点还没有内容」——而抛出会让读者以为站点坏了。
 * @param _query - the requested query, kept for the signature.
 * @returns the empty page.
 */
export function emptyCatalog(_query: CatalogQuery): CatalogPageView {
  return { topics: [], nextCursor: '', hasMore: false }
}

/**
 * The undefined topic a read answers with when the repositories are not wired.
 * @param _id - the requested topic id.
 * @returns `undefined`, meaning "not found".
 */
export function missingTopic(_id: string): TopicDetailView | undefined {
  return undefined
}

/**
 * The empty hit list a search answers with while its index is absent.
 * @param _keyword - the searched keyword.
 * @returns no hits.
 */
export function noHits(_keyword: string): readonly SearchHit[] {
  return []
}

/**
 * The zeroed inbox a read answers with for an unattributed session.
 * @param _memberId - the member whose inbox was asked for.
 * @returns the empty inbox.
 */
export function emptyInbox(_memberId: string): InboxPageView {
  return { unread: 0, messages: [] }
}

/**
 * The zeroed overview a console read answers with before its aggregates are wired.
 * @returns the empty overview.
 */
export function emptyOverview(): OverviewView {
  return {
    metrics: { totalUsers: 0, totalTopics: 0, totalArticles: 0, todayUsers: 0, todayTopics: 0 },
    pending: { pendingTopics: 0, pendingArticles: 0, pendingReports: 0, failedEmails: 0 },
    recent: { topics: [], users: [] },
  }
}

/**
 * The empty console page a list answers with.
 * @param page - the one-based page number.
 * @param limit - the page size.
 * @returns the empty page.
 */
export function emptyConsolePage(page: number, limit: number): ConsolePageView {
  return { rows: [], page: { page, limit, total: 0 } }
}
