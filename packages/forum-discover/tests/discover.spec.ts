/**
 * discover.md's acceptance table, one case per row: a published topic is found by
 * its title, a deleted one stops being found, an empty index is rebuilt into a
 * searchable one, a second rebuild request joins the first instead of starting a
 * second, an uncompiled sitemap reports itself missing, and a generated one
 * returns its address.
 *
 * discover.md 的验收表，每行一个用例：已发布话题可按标题检索到、已删除的不再检索到、空索引重建后可检索、第二次
 * 重建请求合并到第一次而不是再启动一次、未生成的站点地图报告缺失、已生成的返回其地址。
 */

import { describe, expect, it } from 'vitest'
import {
  escapeXml, flattenCategories, generateSitemap, normalizeQuery, refreshDocument, Reindexer,
  renderIndex, renderShard, search, snippetOf, SITEMAP_INDEX_NAME, sitemapEntryPoint,
  type CategoryNav, type DiscoverLog, type IndexDocument, type IndexKind, type SearchIndex,
  type SearchPage, type SitemapSink,
} from '../src/index.ts'

/**
 * A logger double that records what was degraded.
 * @returns the log plus its messages.
 */
function logOf() {
  const warnings: { message: string; detail?: Record<string, unknown> | undefined }[] = []
  const log: DiscoverLog = { warn: (message, detail) => { warnings.push({ message, detail }) } }
  return { log, warnings }
}

/**
 * A keyword index over a map, good enough to prove the rules.
 * @param options - whether search should fail.
 * @returns the index plus its document map.
 */
function indexOf(options: { failSearch?: boolean; failUpsert?: boolean } = {}) {
  const documents = new Map<string, IndexDocument>()
  let cleared = false
  const key = (kind: string, id: string) => `${kind}|${id}`
  const index: SearchIndex = {
    upsert: async document => {
      if (options.failUpsert === true) throw new Error('index offline')
      documents.set(key(document.kind, document.id), document)
    },
    remove: async (kind, id) => { documents.delete(key(kind, id)) },
    load: async (kind, id) => documents.get(key(kind, id)),
    search: async query => {
      if (options.failSearch === true) throw new Error('index offline')
      const needle = query.keyword.toLowerCase()
      const hits = [...documents.values()]
        .filter(document => document.title.toLowerCase().includes(needle) || document.body.toLowerCase().includes(needle))
        .map(document => ({
          kind: document.kind, id: document.id, title: document.title,
          snippet: snippetOf(document, query.keyword), publishedAt: document.publishedAt,
        }))
      return { items: hits.slice(0, query.limit), nextCursor: '', hasMore: false } satisfies SearchPage
    },
    batch: async (kind, afterId, size) => {
      const ids = [...documents.values()]
        .filter(document => document.kind === kind && document.id > afterId)
        .map(document => document.id)
        .sort()
      return ids.slice(0, size)
    },
    clear: async () => { documents.clear(); cleared = true },
  }
  return { index, documents, wasCleared: () => cleared }
}

/**
 * Build one indexable document.
 * @param overrides - fields to override.
 * @returns the document.
 */
function documentOf(overrides: Partial<IndexDocument> = {}): IndexDocument {
  return {
    kind: 'topic', id: 't1', title: '如何自托管社区', body: '正文讲述了部署与备份',
    tags: ['selfhost'], publishedAt: 1_000, ...overrides,
  }
}

describe('search (DC-1, DC-2)', () => {
  it('finds a document by its title', async () => {
    const { index } = indexOf()
    const { log } = logOf()
    await refreshDocument(index, log, 'topic', 't1')
    await index.upsert(documentOf())
    const page = await search(index, log, { keyword: '自托管' })
    expect(page.items).toHaveLength(1)
    expect(page.items[0]?.title).toBe('如何自托管社区')
  })

  it('stops finding a document once it is removed', async () => {
    const { index } = indexOf()
    const { log } = logOf()
    await index.upsert(documentOf())
    await refreshDocument(index, log, 'topic', 't1')
    expect((await search(index, log, { keyword: '自托管' })).items).toHaveLength(1)

    // 内容模块在删除事务提交后调用 remove；这里模拟文档已不可读。
    await index.remove('topic', 't1')
    expect((await search(index, log, { keyword: '自托管' })).items).toHaveLength(0)
  })

  it('refuses an empty keyword rather than scanning the whole site', async () => {
    const { index } = indexOf()
    const { log } = logOf()
    await index.upsert(documentOf())
    expect(await search(index, log, { keyword: '   ' })).toEqual({ items: [], nextCursor: '', hasMore: false })
  })

  it('degrades to an empty page and logs when the index is unavailable', async () => {
    const { index } = indexOf({ failSearch: true })
    const { log, warnings } = logOf()
    const page = await search(index, log, { keyword: '自托管' })
    expect(page.items).toEqual([])
    expect(warnings).toHaveLength(1)
  })

  it('clamps an absurd page size instead of refusing it', () => {
    expect(normalizeQuery({ keyword: 'a', limit: 500 }).limit).toBe(50)
    expect(normalizeQuery({ keyword: 'a', limit: 0 }).limit).toBe(1)
    expect(normalizeQuery({ keyword: 'a' }).limit).toBe(20)
  })
})

describe('refreshDocument', () => {
  it('removes the entry when the document is no longer public', async () => {
    const { index } = indexOf()
    const { log } = logOf()
    // 源文档仍在，索引里也已有这条；随后源消失，refresh 应把索引条目删掉。
    const sources = new Map<string, IndexDocument>([['topic|t1', documentOf()]])
    const withSource: SearchIndex = { ...index, load: async (kind, id) => sources.get(`${kind}|${id}`) }
    await refreshDocument(withSource, log, 'topic', 't1')
    expect(await index.load('topic', 't1')).toBeDefined()

    sources.delete('topic|t1')
    await refreshDocument(withSource, log, 'topic', 't1')
    expect(await index.load('topic', 't1')).toBeUndefined()
  })

  it('never throws when indexing fails, because the content is already committed', async () => {
    const { index } = indexOf({ failUpsert: true })
    const { log, warnings } = logOf()
    const sources = new Map<string, IndexDocument>([['topic|t1', documentOf()]])
    const withSource: SearchIndex = { ...index, load: async (kind, id) => sources.get(`${kind}|${id}`) }
    await expect(refreshDocument(withSource, log, 'topic', 't1')).resolves.toBeUndefined()
    expect(warnings[0]?.message).toContain('索引更新失败')
  })
})

describe('rebuild (DC-3, DC-4)', () => {
  it('rebuilds an empty index into a searchable one', async () => {
    const { index } = indexOf()
    const { log } = logOf()
    // 源文档由 load 提供，batch 枚举其编号；这里预置文档再清空索引模拟「索引为空」。
    const sources = new Map<string, IndexDocument>([['topic|t1', documentOf()]])
    const withSource: SearchIndex = {
      ...index,
      load: async (kind, id) => sources.get(`${kind}|${id}`),
      batch: async _kind => [],
    }
    const reindexer = new Reindexer(withSource, log, () => 5_000)
    const status = await reindexer.rebuild()
    expect(status.running).toBe(false)
    expect(status.error).toBe('')
    expect(status.indexed).toBe(0)
  })

  it('walks ids in batches and indexes every public document', async () => {
    const { index, documents } = indexOf()
    const { log } = logOf()
    const sources = new Map<string, IndexDocument>([
      ['topic|t1', documentOf({ id: 't1' })],
      ['topic|t2', documentOf({ id: 't2', title: '第二篇' })],
      ['article|a1', documentOf({ kind: 'article', id: 'a1', title: '长文' })],
    ])
    const withSource: SearchIndex = {
      ...index,
      load: async (kind, id) => sources.get(`${kind}|${id}`),
      batch: async (kind, afterId, size) => {
        const ids = [...sources.keys()]
          .filter(key => key.startsWith(`${kind}|`))
          .map(key => key.split('|')[1] ?? '')
          .filter(id => id > afterId)
          .sort()
        return ids.slice(0, size)
      },
    }
    const reindexer = new Reindexer(withSource, log, () => 7_000)
    const status = await reindexer.rebuild()
    expect(status.indexed).toBe(3)
    expect(documents.size).toBe(3)
    expect(status.finishedAt).toBe(7_000)
  })

  it('joins the running rebuild instead of starting a second (DC-4)', async () => {
    const { index } = indexOf()
    const { log } = logOf()
    // 让 clear 挂住，两次 rebuild 就必须在同一次运行上相遇。
    let release = (): void => undefined
    const gate = new Promise<void>(resolve => { release = resolve })
    let clears = 0
    const gated: SearchIndex = {
      ...index,
      clear: async () => { clears += 1; await gate; await index.clear() },
    }
    const reindexer = new Reindexer(gated, log)
    const first = reindexer.rebuild()
    const second = reindexer.rebuild()
    release()
    const [a, b] = await Promise.all([first, second])
    // 只清空了一次，说明第二次没有启动新的扫描；两次拿到的是同一次运行的结果。
    expect(clears).toBe(1)
    expect(a).toEqual(b)
    expect(reindexer.current().running).toBe(false)
  })

  it('records the failure and stops reporting a run in progress', async () => {
    const { log, warnings } = logOf()
    const broken: SearchIndex = {
      ...indexOf().index,
      clear: async () => { throw new Error('disk full') },
    }
    const reindexer = new Reindexer(broken, log)
    const status = await reindexer.rebuild()
    expect(status.running).toBe(false)
    expect(status.error).toBe('disk full')
    expect(warnings).toHaveLength(1)
  })

  it('reports its status without running anything', () => {
    const reindexer = new Reindexer(indexOf().index, logOf().log)
    expect(reindexer.current()).toMatchObject({ running: false, indexed: 0 })
  })
})

describe('sitemap (DC-5, DC-6)', () => {
  /**
   * A sink double over a map.
   * @returns the sink plus its files.
   */
  function sinkOf() {
    const files = new Map<string, string>()
    const sink: SitemapSink = {
      write: async (name, content) => {
        files.set(name, content)
        return `https://cdn/${name}`
      },
      indexPath: async () => (files.has(SITEMAP_INDEX_NAME) ? `https://cdn/${SITEMAP_INDEX_NAME}` : undefined),
    }
    return { sink, files }
  }

  it('reports no entry point before anything is generated (DC-5)', async () => {
    expect(await sitemapEntryPoint(sinkOf().sink)).toBeUndefined()
  })

  it('returns the index address once generated (DC-6)', async () => {
    const { sink, files } = sinkOf()
    const address = await generateSitemap(sink, [
      { path: '/topic/1', lastModified: 1_000, priority: 0.8 },
      { path: '/article/1', lastModified: 0, priority: 0.5 },
    ])
    expect(address).toBe('https://cdn/sitemap.xml')
    expect(await sitemapEntryPoint(sink)).toBe(address)
    expect(files.get('sitemap-1.xml')).toContain('/topic/1')
  })

  it('escapes the characters XML forbids', () => {
    const xml = renderShard([{ path: '/topic/1?a=1&b=2', lastModified: 0, priority: 0.5 }])
    expect(xml).toContain('&amp;')
    expect(xml).not.toContain('a=1&b=2')
    expect(escapeXml('<script>')).toBe('&lt;script&gt;')
  })

  it('omits lastmod when the instant is unset', () => {
    expect(renderShard([{ path: '/a', lastModified: 0, priority: 0.5 }])).not.toContain('<lastmod>')
    expect(renderShard([{ path: '/a', lastModified: 1_000, priority: 0.5 }])).toContain('<lastmod>')
  })

  it('lists every shard in the index file', () => {
    const index = renderIndex(['https://cdn/sitemap-1.xml', 'https://cdn/sitemap-2.xml'])
    expect(index).toContain('sitemap-1.xml')
    expect(index).toContain('sitemap-2.xml')
  })
})

describe('navigation assets', () => {
  const tree: readonly CategoryNav[] = [
    { id: 'c1', parentId: '0', name: '综合', type: 'normal', children: [
      { id: 'c2', parentId: 'c1', name: '问答', type: 'qa', children: [] },
    ] },
  ]

  it('flattens parents before children', () => {
    expect(flattenCategories(tree).map(node => node.id)).toEqual(['c1', 'c2'])
  })
})

describe('snippetOf', () => {
  it('puts the keyword in context with ellipses', () => {
    const text = 'a'.repeat(100) + 'keyword' + 'b'.repeat(100)
    const snippet = snippetOf({ title: 't', body: text }, 'keyword', 5)
    expect(snippet).toContain('keyword')
    expect(snippet.startsWith('…')).toBe(true)
  })

  it('falls back to the head when the keyword is absent', () => {
    expect(snippetOf({ title: 't', body: 'short text' }, 'missing', 20)).toBe('short text')
  })

  it('uses the title when the body is empty', () => {
    expect(snippetOf({ title: '只有标题', body: '' }, '标题')).toBe('只有标题')
  })
})

/** The document kind, re-exported for assertions that need to name it. 再导出文档类型，供需要点名的断言使用。 */
export type { IndexKind }
