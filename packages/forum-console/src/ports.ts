/**
 * The console module's seams: the aggregate reads behind the overview, the one
 * resource list every admin table goes through, and the audit trail.
 *
 * The list seam takes a resource name and a query rather than exposing a method
 * per table, because console.md key decision 2 is that every admin list shares
 * one pagination and filter semantic. Thirteen hand-written methods would drift
 * the moment someone adds a fourteenth table in a hurry.
 *
 * 运营台模块的接缝：概览背后的聚合读取、每张管理表共用的唯一资源列表、以及审计轨迹。
 *
 * 列表接缝接受资源名与查询，而不是为每张表暴露一个方法，因为 console.md 关键决策 2 是每张管理列表共用一套分页与
 * 筛选语义。十三个手写方法会在某人匆忙添加第十四张表的那一刻开始漂移。
 *
 * @module @veren/forum-console/ports
 */

import type { MemberId, OperateLogRecord, Timestamp } from '@veren/forum-domain'

/** One page request (console.md §3). 一次分页请求（console.md §3）。 */
export interface PageQuery {
  /** One-based page number. 从 1 开始的页码。 */
  readonly page: number
  /** Page size; `20` by default, `100` at most. 页大小；默认 20，最多 100。 */
  readonly limit: number
  /** Column filters, passed straight to the resource. 列筛选，原样传给资源。 */
  readonly filters?: Readonly<Record<string, string | number | boolean>> | undefined
  /** Sort key, when the table offers one. 排序键，表支持时才有。 */
  readonly sort?: string | undefined
}

/** One page of results (console.md §3). 一页结果（console.md §3）。 */
export interface PageResult<Row> {
  readonly results: readonly Row[]
  readonly page: { readonly page: number; readonly limit: number; readonly total: number }
}

/** One recent item shown beside the metrics. 指标旁展示的一条最近项。 */
export interface RecentItem {
  readonly id: string
  readonly title: string
  readonly createTime: Timestamp
}

/** The overview aggregation (console.md §3). 概览聚合（console.md §3）。 */
export interface OverviewMetrics {
  readonly metrics: {
    readonly totalUsers: number
    readonly totalTopics: number
    readonly totalArticles: number
    readonly todayUsers: number
    readonly todayTopics: number
  }
  readonly pending: {
    readonly pendingTopics: number
    readonly pendingArticles: number
    readonly pendingReports: number
    readonly failedEmails: number
  }
  readonly recent: {
    readonly topics: readonly RecentItem[]
    readonly users: readonly RecentItem[]
  }
}

/** Where the console's reads and its audit write live. 运营台读取与审计写入所在之处。 */
export interface ConsoleStore {
  /**
   * Read the aggregated overview.
   * @param now - current epoch milliseconds, so "today" is one instant.
   * @returns the overview.
   */
  overview(now: Timestamp): Promise<OverviewMetrics>
  /**
   * Read one page of a resource.
   * @param resource - the resource name, e.g. `topic` or `user`.
   * @param query - the normalized page request.
   * @returns the page.
   */
  list(resource: string, query: PageQuery): Promise<PageResult<Readonly<Record<string, unknown>>>>
  /**
   * Append one audit entry.
   * @param entry - the entry to append.
   */
  appendAudit(entry: OperateLogRecord): Promise<void>
}

/** One item of a batch action and what happened to it. 批处理动作中的一项及其结果。 */
export interface BatchResult {
  readonly id: string
  readonly ok: boolean
  /** Why it failed, when it did. 失败时的原因。 */
  readonly reason?: string | undefined
}

/** The console service's dependencies. 运营台服务的依赖。 */
export interface ConsoleDeps {
  readonly store: ConsoleStore
  /** Current epoch milliseconds. 当前毫秒时间戳。 */
  readonly now: () => Timestamp
  /** Who is operating, and what it may do. 操作者是谁，它能做什么。 */
  readonly principal: () => { readonly memberId: MemberId; readonly permissions: readonly string[]; readonly roles: readonly string[] }
}
