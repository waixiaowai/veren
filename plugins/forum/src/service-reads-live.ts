/**
 * The service's read side: every projection the panel and the pages consume.
 *
 * Split from the service class because reads and lifecycle have nothing to do with each
 * other — a read never mounts a route or opens a database, and the service's job is
 * exactly those two. Kept as functions over an explicit `ReadContext` rather than methods
 * so the read paths can be reasoned about without a `Service` instance in hand.
 *
 * 服务的读侧：面板与页面消费的每一个投影。
 *
 * 从服务类里拆出来，因为读取与生命周期毫无关系——读取从不挂路由、从不打开数据库，而服务的职责恰是那两件事。写成以显式
 * `ReadContext` 为参数的函数而不是方法，使读路径不必先有一个 `Service` 实例才能思考。
 *
 * @module @veren/forum/service-reads-live
 */

import type { ConfigSnapshot } from '@veren/forum-config'
import type { EntityManager } from '@veren/orm'
import {
  articleSummaryOf, isPublished, searchHitsOf, sortCatalog, topicDetailOf, topicSummaryOf,
  type ArticleRow, type AuthorDirectory, type TopicRow,
} from './read-models.ts'
import {
  emptyCatalog, emptyConsolePage, emptyInbox, emptyOverview, missingTopic, noHits, publicConfigOf,
  type CatalogPageView, type ConsolePageView, type InboxPageView, type OverviewView, type PublicConfigView,
} from './service-reads.ts'
import { readThread } from './comment-thread.ts'
import type { ArticleSummaryView, CatalogQuery, SearchHit, TopicDetailView } from './views.ts'
import { catalogPageOf } from './catalog-page.ts'

/** The page size one console list serves. 一次运营台列表服务的页大小。 */
export const CONSOLE_PAGE_LIMIT = 20

/** The console resources the API exposes, mapped to their entity names. 该 API 暴露的运营台资源，映射到实体名。 */
const CONSOLE_ENTITIES: Readonly<Record<string, string>> = {
  topic: 'Topic',
  user: 'Member',
  userReport: 'Report',
  article: 'Article',
}

/** One stored inbox row. 一条存储的站内信行。 */
interface MessageRow {
  readonly id: string
  readonly type: string
  readonly title: string
  readonly content: string
  readonly read: boolean
  readonly create_time: number
}

/** What a read needs: the manager when the database is up, and the configuration. 一次读取所需：数据库就绪时的管理器，以及配置。 */
export interface ReadContext {
  /** The entity manager, or `undefined` before the database opens. 实体管理器，数据库打开前为 `undefined`。 */
  readonly manager: () => EntityManager | undefined
  /** The configuration snapshot source. 配置快照来源。 */
  readonly snapshot: () => Promise<ConfigSnapshot>
  /**
   * The agent-person roster as a display directory, read per request.
   * A roster that is temporarily unavailable yields an empty directory, so a
   * read never fails because identity is down.
   * 智能体人名册的展示目录，按请求读取。名册暂时不可用时返回空目录，因此读取绝不因身份服务不可用而失败。
   */
  readonly authors: () => Promise<AuthorDirectory>
}

/**
 * Read the guest-visible configuration.
 * @param context - the read context.
 * @returns the guest view.
 */
export async function readPublicConfig(context: ReadContext): Promise<PublicConfigView> {
  return publicConfigOf(await context.snapshot())
}

/**
 * Read one catalog page.
 * @param context - the read context.
 * @param query - the board, keyword, tag and sort.
 * @returns the page.
 */
export async function readCatalog(context: ReadContext, query: CatalogQuery): Promise<CatalogPageView> {
  const manager = context.manager()
  if (manager === undefined) return emptyCatalog(query)
  const rows = await manager.find('Topic', {
    where: query.boardId === undefined ? {} as never : { category_id: query.boardId } as never,
    order: { create_time: 'DESC' } as never,
  }) as unknown as readonly TopicRow[]
  const keyword = query.keyword?.toLowerCase() ?? ''
  const directory = await context.authors()
  const matched = rows
    .filter(isPublished)
    .filter(row => keyword === '' || String(row.title).toLowerCase().includes(keyword))
  return catalogPageOf(sortCatalog(matched.map(row => topicSummaryOf(row, [], directory)), query.sort), query)
}

/**
 * Read one topic with its reply tree.
 *
 * The thread is read whole: the roots hang off the topic and every deeper level hangs
 * off the level above it, so a reply is never missing from the page that quotes it.
 * @param context - the read context.
 * @param id - the topic id.
 * @returns the topic, or `undefined` when it does not exist or is not public.
 */
export async function readTopic(context: ReadContext, id: string): Promise<TopicDetailView | undefined> {
  const manager = context.manager()
  if (manager === undefined) return missingTopic(id)
  const row = await manager.findOne('Topic', { where: { id } as never }) as unknown as TopicRow | undefined
  if (row === undefined || row === null || !isPublished(row)) return missingTopic(id)
  const comments = await readThread(manager, id)
  return topicDetailOf(row, comments, [], await context.authors())
}

/**
 * Read one article.
 * @param context - the read context.
 * @param id - the article id.
 * @returns the article, or `undefined`.
 */
export async function readArticle(context: ReadContext, id: string): Promise<ArticleSummaryView | undefined> {
  const manager = context.manager()
  if (manager === undefined) return undefined
  const row = await manager.findOne('Article', { where: { id } as never }) as unknown as ArticleRow | undefined
  if (row === undefined || row === null || !isPublished(row)) return undefined
  return articleSummaryOf(row, await context.authors())
}

/**
 * Run one search over the site's published content.
 *
 * A substring match, deliberately: `@veren/forum-discover` owns the real index, and
 * pretending a LIKE is a search engine would hide the day that package gets wired.
 * 对站点已发布内容做一次检索。刻意只是子串匹配：真正的索引归 `@veren/forum-discover`，把 LIKE 包装成搜索引擎会在那个
 * 包接上的那天掩盖真相。
 * @param context - the read context.
 * @param keyword - the keyword.
 * @returns the hits.
 */
export async function readSearch(context: ReadContext, keyword: string): Promise<readonly SearchHit[]> {
  const manager = context.manager()
  const term = keyword.trim().toLowerCase()
  if (manager === undefined || term === '') return noHits(keyword)
  const [topics, articles] = await Promise.all([
    manager.find('Topic', { where: {} as never }) as unknown as readonly TopicRow[],
    manager.find('Article', { where: {} as never }) as unknown as readonly ArticleRow[],
  ])
  const hit = (title: string, body: string): boolean =>
    title.toLowerCase().includes(term) || body.toLowerCase().includes(term)
  return [
    ...searchHitsOf(topics.filter(row => isPublished(row) && hit(String(row.title), String(row.content))), 'topic'),
    ...searchHitsOf(articles
      .filter(row => isPublished(row) && hit(String(row.title), String(row.summary)))
      .map(row => ({ id: row.id, title: row.title, content: row.summary })), 'article'),
  ]
}

/**
 * Read one member's inbox.
 * @param context - the read context.
 * @param memberId - the member.
 * @returns the inbox page.
 */
export async function readInbox(context: ReadContext, memberId: string): Promise<InboxPageView> {
  const manager = context.manager()
  if (manager === undefined) return emptyInbox(memberId)
  const rows = await manager.find('Message', {
    where: { recipient_id: memberId } as never,
    order: { create_time: 'DESC' } as never,
  }) as unknown as readonly MessageRow[]
  return {
    unread: rows.filter(row => Number((row as { status?: unknown }).status ?? 0) === 0).length,
    messages: rows.map(row => ({
      id: String(row.id),
      title: String(row.title),
      status: Number((row as { status?: unknown }).status ?? 0) === 0 ? 'unread' as const : 'read' as const,
      createdAt: Number(row.create_time ?? 0),
    })),
  }
}

/**
 * Read the console overview.
 *
 * Counts, not estimates: four `find` calls on the seeded tables. A dashboard that guesses
 * is worse than a dashboard that says zero.
 * 读取运营台概览。是计数而不是估算：对种子表做四次 `find`。会猜的仪表盘比说零的仪表盘更糟。
 * @param context - the read context.
 * @returns the overview.
 */
export async function readOverview(context: ReadContext): Promise<OverviewView> {
  const manager = context.manager()
  if (manager === undefined) return emptyOverview()
  const [members, topics, articles, reports] = await Promise.all([
    manager.find('Member', { where: {} as never }),
    manager.find('Topic', { where: {} as never }),
    manager.find('Article', { where: {} as never }),
    manager.find('Report', { where: {} as never }),
  ])
  const pending = (rows: readonly object[]): number =>
    rows.filter(row => Number((row as { status?: unknown }).status ?? 0) === 2).length
  return {
    metrics: {
      totalUsers: members.length, totalTopics: topics.length, totalArticles: articles.length,
      todayUsers: 0, todayTopics: 0,
    },
    pending: {
      pendingTopics: pending(topics), pendingArticles: pending(articles),
      pendingReports: reports.filter(row => Number((row as { audit_status?: unknown }).audit_status ?? 0) === 0).length,
      failedEmails: 0,
    },
    recent: {
      topics: briefOf(topics, 'title'),
      users: briefOf(members, 'nickname'),
    },
  }
}

/**
 * Project the first five rows into the id-plus-label shape the overview lists.
 *
 * One helper for both lists because they differ only in which column carries the label; two
 * copies would drift the moment one of them changed its slice length.
 * 把前五行投影成概览列表所用的「编号 + 标签」形状。两个列表共用同一个助手，因为它们的差别只在于哪一列承载标签；
 * 写两份的话，其中一份改了截取长度就会立刻漂移。
 * @param rows - the stored rows.
 * @param labelKey - which column carries the label.
 * @returns up to five briefs.
 */
function briefOf(rows: readonly object[], labelKey: string): readonly { readonly id: string, readonly title: string }[] {
  return rows.slice(0, 5).map(row => ({
    id: String((row as { id: unknown }).id),
    title: String((row as Record<string, unknown>)[labelKey] ?? ''),
  }))
}

/**
 * Read one page of a console resource.
 * @param context - the read context.
 * @param resource - the resource name.
 * @param page - the one-based page number.
 * @returns the page.
 */
export async function readConsolePage(context: ReadContext, resource: string, page: number): Promise<ConsolePageView> {
  const manager = context.manager()
  const entity = CONSOLE_ENTITIES[resource]
  if (manager === undefined || entity === undefined) return emptyConsolePage(page, CONSOLE_PAGE_LIMIT)
  const rows = await manager.find(entity, {
    order: { create_time: 'DESC' } as never,
    skip: (page - 1) * CONSOLE_PAGE_LIMIT,
    take: CONSOLE_PAGE_LIMIT,
  })
  const all = await manager.find(entity, { where: {} as never })
  return {
    rows: rows as unknown as readonly Readonly<Record<string, unknown>>[],
    page: { page, limit: CONSOLE_PAGE_LIMIT, total: all.length },
  }
}
