/**
 * The sitemap and the navigation assets: the parts of discover that are pure
 * projections over content someone else owns.
 *
 * discover.md key decision 4 is why the sitemap is written to storage rather than
 * served from memory — 生成结果可被 CDN 或静态服务直接托管 — and DC-5 is why the
 * entry point answers "not generated yet" instead of inventing an empty map.
 *
 * 站点地图与导航资产：discover 中纯粹是对别人拥有的内容做投影的那部分。
 *
 * discover.md 关键决策 4 正是站点地图写进存储而不是从内存提供的原因——生成结果可被 CDN 或静态服务直接托管——而
 * DC-5 正是入口在尚未生成时回答「未生成」而不是伪造一张空地图的原因。
 *
 * @module @veren/forum-discover/sitemap
 */

import type { SitemapSink } from './ports.ts'

/** One URL entry in a sitemap. 站点地图中的一条 URL。 */
export interface SitemapEntry {
  /**
   * The in-site path, e.g. `/topic/12`.
   *
   * Stored as a path rather than a URL so the site's address can change without
   * rewriting every generated file.
   * 站内路径，如 `/topic/12`。存成路径而不是完整 URL，因此站点地址变化时不必重写每个已生成文件。
   */
  readonly path: string
  /** Last modification instant in epoch milliseconds; `0` omits the tag. 最后修改毫秒时间戳；`0` 时省略该标签。 */
  readonly lastModified: number
  /** Relative priority, `0`–`1`. 相对优先级，`0`–`1`。 */
  readonly priority: number
}

/** How many entries one sitemap shard holds, as the sitemap protocol allows at most. 一个分片容纳的条目数，即协议允许的上限。 */
export const SITEMAP_SHARD_SIZE = 50_000

/** The name of the index file. 索引文件名。 */
export const SITEMAP_INDEX_NAME = 'sitemap.xml'

/**
 * Escape the five characters XML forbids in text.
 *
 * A community writes `&` and `<` constantly, so this is not optional politeness —
 * an unescaped ampersand makes the whole file unparseable and the search engine
 * silently drops the site.
 * 转义 XML 文本中禁用的五个字符。社区天天写 `&` 和 `<`，因此这不是可选的礼节——未转义的与号会让整个文件无法解析，
 * 搜索引擎会静默丢弃站点。
 * @param value - the raw text.
 * @returns the escaped text.
 */
export function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

/**
 * Render one shard.
 * @param entries - the entries of this shard.
 * @returns the XML body.
 */
export function renderShard(entries: readonly SitemapEntry[]): string {
  const body = entries.map(entry => renderEntry(entry)).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`
}

/**
 * Render one entry.
 * @param entry - the entry.
 * @returns the XML fragment.
 */
function renderEntry(entry: SitemapEntry): string {
  const lastmod = entry.lastModified === 0
    ? ''
    : `<lastmod>${new Date(entry.lastModified).toISOString()}</lastmod>`
  const priority = `<priority>${entry.priority.toFixed(1)}</priority>`
  return `  <url><loc>${escapeXml(entry.path)}</loc>${lastmod}${priority}</url>`
}

/**
 * Render the index file that points at every shard.
 * @param shardPaths - the public addresses of the shards, in order.
 * @returns the XML body.
 */
export function renderIndex(shardPaths: readonly string[]): string {
  const body = shardPaths.map(path => `  <sitemap><loc>${escapeXml(path)}</loc></sitemap>`).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</sitemapindex>\n`
}

/**
 * Split entries into shards and write them, then write the index.
 *
 * Batched rather than one file because the protocol caps a shard at fifty
 * thousand URLs, and a community that grows past that should not discover the
 * limit by having its sitemap silently truncated.
 * 分批而不是一个文件，因为协议把一个分片的上限设为五万条 URL，而成长到超过该上限的社区不应通过站点地图被静默截断来
 * 发现这个限制。
 * @param sink - where the files go.
 * @param entries - every URL to publish.
 * @returns the index file's address.
 */
export async function generateSitemap(sink: SitemapSink, entries: readonly SitemapEntry[]): Promise<string> {
  const addresses: string[] = []
  for (let offset = 0; offset < entries.length; offset += SITEMAP_SHARD_SIZE) {
    const shard = entries.slice(offset, offset + SITEMAP_SHARD_SIZE)
    const ordinal = addresses.length + 1
    addresses.push(await sink.write(`sitemap-${ordinal}.xml`, renderShard(shard)))
  }
  return sink.write(SITEMAP_INDEX_NAME, renderIndex(addresses))
}

/**
 * Read the sitemap entry point, or report that none was generated (DC-5).
 * @param sink - where the files go.
 * @returns the address, or `undefined` when nothing was generated yet.
 */
export async function sitemapEntryPoint(sink: SitemapSink): Promise<string | undefined> {
  return sink.indexPath()
}
