/**
 * Search and the guarded rebuild: the two halves of discover that can fail
 * without anyone losing data.
 *
 * discover.md's failure rules are what this file encodes. A search whose index is
 * unavailable returns an *empty result* and logs, never a server error — an empty
 * page is wrong but harmless, a 5xx tells the reader the site is broken. And a
 * rebuild refuses to start while one is running, returning the current status
 * instead, so an impatient operator cannot launch five scans of the same table.
 *
 * 检索与受保护的重建：discover 中两件可以失败而不丢数据的半壁。
 *
 * 本文件编码的是 discover.md 的失败规则。索引不可用时检索返回**空结果**并记录日志，绝不返回服务器错误——空页面是
 * 错的但无害，而 5xx 会告诉读者站点坏了。重建在已有一次运行时拒绝启动，改为返回当前状态，因此不耐烦的运营者无法
 * 启动五次对同一张表的扫描。
 *
 * @module @veren/forum-discover/search
 */

import { INDEX_KINDS, type DiscoverLog, type IndexDocument, type IndexKind, type ReindexStatus, type SearchIndex, type SearchPage, type SearchQuery } from './ports.ts'

/** The default page size (discover.md §3). 默认页大小（discover.md §3）。 */
export const SEARCH_PAGE_SIZE = 20

/** The largest page a client may ask for. 客户端可请求的最大页。 */
export const SEARCH_PAGE_MAX = 50

/** How many ids the rebuild reads per batch. 重建每批读取的 id 数。 */
export const REBUILD_BATCH_SIZE = 200

/** The empty page a degraded search returns. 降级检索返回的空页。 */
const EMPTY_PAGE: SearchPage = { items: [], nextCursor: '', hasMore: false }

/**
 * Normalize a query, clamping the page size and trimming the keyword.
 *
 * A blank keyword is refused rather than treated as "match everything": the
 * endpoint is a search box, and returning the whole site for an empty query is
 * both expensive and useless.
 * 归一化查询，夹紧页大小并修剪关键词。空关键词被拒绝而不是当作「匹配一切」：这个端点是搜索框，对空查询返回全站既
 * 昂贵又无用。
 * @param query - the client's query.
 * @returns the normalized query.
 */
export function normalizeQuery(query: SearchQuery): SearchQuery & { readonly keyword: string } {
  return {
    ...query,
    keyword: query.keyword.trim(),
    limit: Math.min(SEARCH_PAGE_MAX, Math.max(1, Math.trunc(query.limit ?? SEARCH_PAGE_SIZE))),
    cursor: query.cursor ?? '',
  }
}

/**
 * Run one search, degrading to an empty page instead of failing.
 *
 * The `keyword` is required at the type level, so a caller cannot forget it; an
 * empty keyword after trimming still returns an empty page rather than a full
 * table scan.
 * 执行一次检索，降级为空页而不是失败。`keyword` 在类型上就是必填的，因此调用方不会忘记它；修剪后为空的关键词仍
 * 返回空页而不是全表扫描。
 * @param index - the search backend.
 * @param log - where degradations are recorded.
 * @param query - the client's query.
 * @returns the page, or the empty page when the index failed.
 */
export async function search(
  index: SearchIndex,
  log: DiscoverLog,
  query: SearchQuery & { readonly keyword: string },
): Promise<SearchPage> {
  const normalized = normalizeQuery(query)
  if (normalized.keyword === '') return EMPTY_PAGE
  try {
    return await index.search({
      ...normalized,
      keyword: normalized.keyword,
      cursor: normalized.cursor ?? '',
      limit: normalized.limit ?? SEARCH_PAGE_SIZE,
    })
  } catch (error: unknown) {
    log.warn('检索失败，返回空结果', { keyword: normalized.keyword, error: describe(error) })
    return EMPTY_PAGE
  }
}

/**
 * Index one document asynchronously, after the caller's transaction committed.
 *
 * A document that is no longer public is *removed* rather than skipped, because
 * "the row vanished between publish and indexing" is exactly the case where the
 * stale entry must go.
 * 在调用方事务提交之后异步索引一份文档。不再公开的文档被**移除**而不是跳过，因为「行在发布与索引之间消失了」正是
 * 陈旧条目必须清掉的情形。
 * @param index - the search backend.
 * @param log - where degradations are recorded.
 * @param kind - the document kind.
 * @param id - the document id.
 */
export async function refreshDocument(
  index: SearchIndex,
  log: DiscoverLog,
  kind: IndexKind,
  id: string,
): Promise<void> {
  try {
    const document = await index.load(kind, id)
    if (document === undefined) {
      await index.remove(kind, id)
      return
    }
    await index.upsert(document)
  } catch (error: unknown) {
    log.warn('索引更新失败，内容不受影响', { kind, id, error: describe(error) })
  }
}

/**
 * Remove one document, ignoring the case where it was never indexed.
 * @param index - the search backend.
 * @param log - where degradations are recorded.
 * @param kind - the document kind.
 * @param id - the document id.
 */
export async function dropDocument(
  index: SearchIndex,
  log: DiscoverLog,
  kind: IndexKind,
  id: string,
): Promise<void> {
  try {
    await index.remove(kind, id)
  } catch (error: unknown) {
    log.warn('索引移除失败，内容不受影响', { kind, id, error: describe(error) })
  }
}

/**
 * The guarded full rebuild, owned by one instance so the guard is real.
 *
 * One instance per process is the point: the `running` flag is the protection,
 * and a second instance would happily start a second scan.
 * 受保护的完整重建，由一个实例拥有，因此守卫是真的。一个进程一个实例正是要点：`running` 标志就是保护，第二个
 * 实例会愉快地启动第二次扫描。
 */
export class Reindexer {
  private status: ReindexStatus = { running: false, startedAt: 0, finishedAt: 0, error: '', indexed: 0 }
  private inflight: Promise<ReindexStatus> | undefined

  /**
   * @param index - the search backend.
   * @param log - where degradations are recorded.
   * @param clock - current epoch milliseconds.
   */
  constructor(
    private readonly index: SearchIndex,
    private readonly log: DiscoverLog,
    private readonly clock: () => number = Date.now,
  ) {}

  /**
   * Read the current rebuild status.
   * @returns the status.
   */
  current(): ReindexStatus {
    return this.status
  }

  /**
   * Start a rebuild, or return the running one.
   *
   * Idempotent by design (discover.md DC-4): the second caller gets the first
   * caller's status rather than a second scan, because a rebuild over a large
   * table is the single most expensive thing this site does.
   * 由设计保证幂等（discover.md DC-4）：第二个调用方拿到第一个调用方的状态而不是第二次扫描，因为大表重建是本站点
   * 最昂贵的单件事。
   * @returns the final status of *a* run — the one this call started or joined.
   */
  async rebuild(): Promise<ReindexStatus> {
    if (this.inflight !== undefined) return this.inflight
    this.status = { running: true, startedAt: this.clock(), finishedAt: 0, error: '', indexed: 0 }
    this.inflight = this.run().finally(() => { this.inflight = undefined })
    return this.inflight
  }

  /**
   * The scan itself: clear, then rebuild kind by kind in id batches.
   * @returns the final status.
   */
  private async run(): Promise<ReindexStatus> {
    let indexed = 0
    try {
      await this.index.clear()
      for (const kind of INDEX_KINDS) indexed += await this.rebuildKind(kind)
      this.status = { running: false, startedAt: this.status.startedAt, finishedAt: this.clock(), error: '', indexed }
    } catch (error: unknown) {
      const message = describe(error)
      this.log.warn('索引重建失败', { error: message })
      this.status = { running: false, startedAt: this.status.startedAt, finishedAt: this.clock(), error: message, indexed }
    }
    return this.status
  }

  /**
   * Rebuild one kind, batch by batch.
   * @param kind - the document kind.
   * @returns how many documents this kind contributed.
   */
  private async rebuildKind(kind: IndexKind): Promise<number> {
    let afterId = ''
    let count = 0
    for (;;) {
      const ids = await this.index.batch(kind, afterId, REBUILD_BATCH_SIZE)
      if (ids.length === 0) return count
      for (const id of ids) {
        const document = await this.index.load(kind, id)
        if (document !== undefined) {
          await this.index.upsert(document)
          count += 1
        }
      }
      afterId = ids[ids.length - 1] ?? afterId
    }
  }
}

/**
 * Render a caught value as a short log reason.
 * @param error - the caught value.
 * @returns a human-readable reason.
 */
function describe(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}

/** A document narrowed to the fields a snippet needs. 收窄到生成片段所需字段的文档。 */
export type SnipetSource = Pick<IndexDocument, 'title' | 'body'>

/**
 * Build a short snippet around the first occurrence of a keyword.
 *
 * Exported because each backend would otherwise invent its own idea of "in
 * context", and two backends disagreeing about what a result looks like is a
 * panel bug waiting to happen.
 * 围绕关键词首次出现处生成短片段。导出是因为否则每个后端都会自创一套「上下文」的定义，而两个后端对结果长什么样意见
 * 不一会变成显示缺陷。
 * @param source - the document.
 * @param keyword - the searched keyword.
 * @param radius - characters of context on each side.
 * @returns the snippet.
 */
export function snippetOf(source: SnipetSource, keyword: string, radius = 40): string {
  const haystack = source.body === '' ? source.title : source.body
  const index = haystack.toLowerCase().indexOf(keyword.toLowerCase())
  if (index < 0) return haystack.slice(0, radius * 2)
  const start = Math.max(0, index - radius)
  const end = Math.min(haystack.length, index + keyword.length + radius)
  return `${start > 0 ? '…' : ''}${haystack.slice(start, end)}${end < haystack.length ? '…' : ''}`
}
