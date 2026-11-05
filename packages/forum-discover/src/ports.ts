/**
 * The discover module's seams: the index, the nav assets, the sitemap sink and a
 * minimal logging hook.
 *
 * The index is an interface rather than a schema because discover.md leaves the
 * mechanism open — it fixes that the index is a projection, that a rebuild is
 * always possible, and that only public content enters it. A host may back it
 * with SQLite's FTS, a directory of files, or anything else, and none of the
 * rules below change.
 *
 * 检索模块的接缝：索引、导航资产、站点地图落点与最小日志钩子。
 *
 * 索引是接口而不是模式，因为 discover.md 留空了实现机制——它固定的是：索引是投影、重建永远可行、只有公开内容进入
 * 索引。宿主可以用 SQLite FTS、一个文件目录或任何别的东西来承载，下面这些规则一条都不变。
 *
 * @module @veren/forum-discover/ports
 */

/** The three document kinds the index holds (discover.md §2). 索引持有的三种文档（discover.md §2）。 */
export const INDEX_KINDS = ['topic', 'article', 'member'] as const

/** One indexed document kind. 一种被索引的文档类型。 */
export type IndexKind = (typeof INDEX_KINDS)[number]

/** One document ready to be indexed. 一份待索引的文档。 */
export interface IndexDocument {
  readonly kind: IndexKind
  readonly id: string
  readonly title: string
  /** The body reduced to plain text, since markup must not be matched. 正文转为纯文本，因为标记不应参与匹配。 */
  readonly body: string
  readonly tags: readonly string[]
  /** The category a topic belongs to, used as a filter. 话题所属节点，用作筛选。 */
  readonly categoryId?: string | undefined
  /** When it was published, used as a time-range filter. 发布时间，用作时间范围筛选。 */
  readonly publishedAt: number
}

/** One search hit, already a summary rather than a full document. 一条检索命中，已是摘要而非完整文档。 */
export interface SearchHit {
  readonly kind: IndexKind
  readonly id: string
  readonly title: string
  /** A snippet with the keyword in context. 带有关键词上下文的片段。 */
  readonly snippet: string
  readonly publishedAt: number
}

/** A search query (discover.md §3). 一次检索查询（discover.md §3）。 */
export interface SearchQuery {
  readonly keyword: string
  /** Restrict to one category. 限定到一个节点。 */
  readonly categoryId?: string | undefined
  /** Restrict to content published within this many days. 限定在最近若干天内发布的内容。 */
  readonly timeRangeDays?: number | undefined
  /** The cursor from the previous page, or `''`. 上一页的游标，或 `''`。 */
  readonly cursor?: string | undefined
  /** The page size; `20` by default, `50` at most. 页大小；默认 20，最多 50。 */
  readonly limit?: number | undefined
}

/** One page of hits. 一页命中。 */
export interface SearchPage {
  readonly items: readonly SearchHit[]
  readonly nextCursor: string
  readonly hasMore: boolean
}

/** The rebuild state the console displays (discover.md §3). 运营台展示的重建状态（discover.md §3）。 */
export interface ReindexStatus {
  readonly running: boolean
  readonly startedAt: number
  readonly finishedAt: number
  readonly error: string
  /** How many documents the last completed run wrote. 上一次完成的重建写入了多少文档。 */
  readonly indexed: number
}

/** The full-text backend. 全文检索后端。 */
export interface SearchIndex {
  /**
   * Write or replace one document.
   * @param document - the document.
   */
  upsert(document: IndexDocument): Promise<void>
  /**
   * Remove one document; removing something absent is a no-op.
   * @param kind - the document kind.
   * @param id - the document id.
   */
  remove(kind: IndexKind, id: string): Promise<void>
  /**
   * Run one query.
   * @param query - the normalised query.
   * @returns the page.
   */
  search(query: Required<Pick<SearchQuery, 'keyword' | 'cursor' | 'limit'>> & SearchQuery): Promise<SearchPage>
  /**
   * Read one source document for indexing, or `undefined` when it is not public.
   *
   * This is deliberately part of the index seam rather than a separate reader:
   * the rule "only public content is indexed" then lives where the document is
   * built, and every implementation gets it for free.
   * 读取一份待索引的源文档，不公开时返回 `undefined`。刻意把它放在索引接缝而不是单独的读取器里：这样「只有公开
   * 内容进入索引」这条规则就住在构造文档的地方，每个实现都免费获得它。
   * @param kind - the document kind.
   * @param id - the document id.
   * @returns the document, or `undefined`.
   */
  load(kind: IndexKind, id: string): Promise<IndexDocument | undefined>
  /**
   * List one batch of ids to rebuild, ordered by id.
   * @param kind - the document kind.
   * @param afterId - the last id of the previous batch, or `''` for the first.
   * @param size - how many ids to return.
   * @returns the ids, possibly empty when exhausted.
   */
  batch(kind: IndexKind, afterId: string, size: number): Promise<readonly string[]>
  /**
   * Drop every document, so a rebuild starts from nothing.
   */
  clear(): Promise<void>
}

/** One category as navigation renders it (discover.md §2). 导航渲染的一个节点（discover.md §2）。 */
export interface CategoryNav {
  readonly id: string
  readonly parentId: string
  readonly name: string
  /** `normal` accepts discussions and tweets; `qa` accepts questions only. `normal` 承接讨论与动态；`qa` 只承接问答. */
  readonly type: 'normal' | 'qa'
  readonly children: readonly CategoryNav[]
}

/** One friendly link. 一条友链。 */
export interface LinkNav {
  readonly url: string
  readonly title: string
  readonly summary: string
}

/** The navigation assets discover serves. discover 提供的导航资产。 */
export interface NavStore {
  /**
   * Read the category tree, both levels.
   * @returns the top-level categories with their children nested.
   */
  categories(): Promise<readonly CategoryNav[]>
  /**
   * Read every tag in use, sorted.
   * @returns the tags.
   */
  tags(): Promise<readonly string[]>
  /**
   * Read the links, in display order.
   * @param limit - how many to return; `0` means all.
   * @returns the links.
   */
  links(limit: number): Promise<readonly LinkNav[]>
}

/** Where sitemap shards are written (discover.md key decision 4). 站点地图分片的落点（discover.md 关键决策 4）。 */
export interface SitemapSink {
  /**
   * Write one file and return its public address.
   * @param name - the file name, e.g. `sitemap-1.xml`.
   * @param content - the XML body.
   * @returns the public address.
   */
  write(name: string, content: string): Promise<string>
  /**
   * Read the address of the site map index, or `undefined` when none was generated.
   * @returns the address, or `undefined`.
   */
  indexPath(): Promise<string | undefined>
}

/** The minimal logging hook discover writes its degradations to. discover 记录降级的最小日志钩子。 */
export interface DiscoverLog {
  /**
   * Record one degraded condition.
   * @param message - what happened.
   * @param detail - optional structured context.
   */
  warn(message: string, detail?: Record<string, unknown>): void
}
