/**
 * The search index over the site's real tables.
 *
 * `@veren/forum-discover` owns the rebuild protocol (clear, scan by id batches, record the
 * status) and the rule that only public content is indexed. This module answers the two
 * questions that rule needs answered: which ids exist, and what a document looks like.
 *
 * The index is a table rather than an in-memory map so a rebuild survives a restart, and
 * the "only public content" rule lives in `load` — the one place every backend shares.
 *
 * 基于站点真实表的检索索引。
 *
 * `@veren/forum-discover` 拥有重建协议（清空、按编号分批扫描、记录状态）以及「只有公开内容进索引」这条规则。本模块回答那条
 * 规则需要的两个问题：有哪些编号，以及一份文档长什么样。
 *
 * 索引是一张表而不是内存映射，因此重建能跨重启存活；而「只有公开内容」这条规则住在 `load`——每个后端共享的那一处。
 *
 * @module @veren/forum/search-index
 */

import type { DataSource, EntityManager } from '@veren/orm'
import type { IndexDocument, IndexKind, SearchHit, SearchIndex, SearchPage, SearchQuery } from '@veren/forum-discover'
import { readTagsOf } from './tags.ts'

/** The published status code: the only one that may enter the index. 已发布状态码：唯一可以进入索引的状态。 */
const PUBLISHED = 0

/** The page size the design defaults to. 设计的默认页大小。 */
const DEFAULT_LIMIT = 20

/**
 * Build the search index over the site's data source.
 * 在站点的数据源之上构建检索索引。
 * @param source - the open data source.
 * @param now - the clock.
 * @returns the index.
 */
export function createSearchIndex(source: () => DataSource | undefined, now: () => number): SearchIndex {
  const manager = (): EntityManager => {
    const dataSource = source()
    if (dataSource === undefined) throw new Error('forum: the database is not open')
    return dataSource.manager
  }
  return {
    upsert: async document => { await upsertDocument(manager(), document, now()) },
    remove: async (kind, id) => { await manager().delete('SearchDocument', { kind, doc_id: id } as never) },
    search: async query => await searchDocuments(manager(), query, now),
    load: async (kind, id) => await loadDocument(manager(), kind, id),
    clear: async () => { await manager().clear('SearchDocument') },
    batch: async (kind, afterId, size) => await batchIds(manager(), kind, afterId, size),
  } as SearchIndex
}

/**
 * Write one document, replacing any previous copy.
 * @param manager - the entity manager.
 * @param document - the document.
 * @param at - the instant.
 */
async function upsertDocument(manager: EntityManager, document: IndexDocument, at: number): Promise<void> {
  const id = `${document.kind}:${document.id}`
  await manager.delete('SearchDocument', { kind: document.kind, doc_id: document.id } as never)
  await manager.insert('SearchDocument', {
    id,
    kind: document.kind,
    doc_id: document.id,
    title: document.title,
    body: document.body,
    tags: JSON.stringify(document.tags ?? []),
    category_id: document.categoryId ?? '',
    published_at: Number(document.publishedAt ?? 0),
    indexed_at: at,
  })
}

/**
 * Read one source document, or `undefined` when it is not public.
 *
 * This is where "only public content is indexed" lives: a soft-deleted or pending row
 * answers `undefined`, so the rebuild never writes it and a stale entry is dropped.
 * 「只有公开内容进索引」就住在里：软删除或待审核的行回答 `undefined`，因此重建永不写入它、陈旧条目会被丢弃。
 * @param manager - the entity manager.
 * @param kind - the document kind.
 * @param id - the document id.
 * @returns the document, or `undefined`.
 */
async function loadDocument(manager: EntityManager, kind: IndexKind, id: string): Promise<IndexDocument | undefined> {
  const entity = kind === 'article' ? 'Article' : kind === 'member' ? 'Member' : 'Topic'
  const row = await manager.findOne(entity, { where: { id } as never })
  if (row === null || row === undefined) return undefined
  const stored = row as Record<string, unknown>
  if (Number(stored.status ?? PUBLISHED) !== PUBLISHED) return undefined
  if (kind === 'member') {
    return {
      kind, id: String(stored.id),
      title: String(stored.nickname ?? ''),
      body: String(stored.description ?? ''),
      tags: [],
      publishedAt: Number(stored.create_time ?? 0),
    }
  }
  return {
    kind,
    id: String(stored.id),
    title: String(stored.title ?? ''),
    body: stripMarkup(String(stored.content ?? stored.summary ?? '')),
    tags: kind === 'topic' ? await readTagsOf(manager, String(stored.id)) : [],
    ...kind === 'topic' ? { categoryId: String(stored.category_id ?? '') } : {},
    publishedAt: Number(stored.create_time ?? 0),
  }
}

/**
 * Reduce a body to plain text, since markup must not be matched.
 * @param body - the stored body.
 * @returns the plain text.
 */
function stripMarkup(body: string): string {
  return body
    .replace(/```[\s\S]*?```/gu, ' ')
    .replace(/[#>*_`[\]()]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
}

/**
 * List one batch of source ids, so the rebuild can scan without loading everything.
 * @param manager - the entity manager.
 * @param kind - the document kind.
 * @param afterId - the last id of the previous batch, `''` to start.
 * @param size - how many ids to return.
 * @returns the ids, ascending.
 */
async function batchIds(manager: EntityManager, kind: IndexKind, afterId: string, size: number): Promise<readonly string[]> {
  const entity = kind === 'article' ? 'Article' : kind === 'member' ? 'Member' : 'Topic'
  const rows = await manager.find(entity, { order: { id: 'ASC' } as never })
  return rows
    .map(row => String((row as { id: unknown }).id))
    .filter(id => id > afterId)
    .slice(0, size)
}

/**
 * Run one query over the indexed documents.
 *
 * A case-insensitive substring match on title and body, narrowed by the category filter and
 * the time range the design offers. Deliberately simple: the index's contract is a page of
 * hits, and a backend may be anything from LIKE to a dedicated engine.
 * 对已索引文档做一次查询：在标题与正文上做大小写不敏感的包含匹配，并按设计提供的节点与时间范围筛选。刻意简单：索引的契约是
 * 一页命中，后端可以是从 LIKE 到专用检索引擎的任何东西。
 * @param manager - the entity manager.
 * @param query - the normalised query.
 * @returns the page.
 */
async function searchDocuments(
  manager: EntityManager,
  query: SearchQuery & { readonly keyword: string },
  clock: () => number,
): Promise<SearchPage> {
  const limit = Math.min(query.limit ?? DEFAULT_LIMIT, 50)
  const needle = query.keyword.toLowerCase()
  const rows = await manager.find('SearchDocument', { where: {} as never })
  const matched = rows
    .map(row => row as Record<string, unknown>)
    .filter(row => String(row.title ?? '').toLowerCase().includes(needle)
      || String(row.body ?? '').toLowerCase().includes(needle))
    .filter(row => query.categoryId === undefined || query.categoryId === ''
      ? true
      : String(row.category_id ?? '') === String(query.categoryId))
    .filter(row => {
      if (query.timeRangeDays === undefined || query.timeRangeDays <= 0) return true
      const since = clock() - query.timeRangeDays * 86_400_000
      return Number(row.published_at ?? 0) >= since
    })
    .sort((left, right) => Number(right.published_at ?? 0) - Number(left.published_at ?? 0))
  const start = query.cursor === '' || query.cursor === undefined ? 0 : Number(query.cursor)
  const page = matched.slice(start, start + limit)
  const next = start + page.length
  return {
    items: page.map(row => ({
      kind: String(row.kind) as IndexKind,
      id: String(row.doc_id),
      title: String(row.title ?? ''),
      snippet: String(row.body ?? '').slice(0, 120),
    } as SearchHit)),
    nextCursor: next < matched.length ? String(next) : '',
    hasMore: next < matched.length,
  }
}
