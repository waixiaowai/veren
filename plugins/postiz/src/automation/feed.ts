/**
 * 订阅源读取（automation.md §2）：一条订阅源条目 = 一个可被撰写接收的候选。
 * 缺省实现走 HTTP 并同时认 RSS / Atom / JSON 三种形状——真实订阅源多是前两种，
 * 而脚本化的内部源常用 JSON；三者都归一成同一个 `FeedEntry`。
 * The feed reader (automation.md §2): one entry is one candidate the authoring face
 * can take. The default implementation speaks HTTP and understands RSS, Atom and
 * JSON — real feeds are usually the first two, scripted internal feeds often the
 * third; all three normalize into one `FeedEntry`.
 * @module @veren/postiz/automation/feed
 */
import { PlatformFailure } from '../domain/errors.ts'

/** 一条订阅源条目 / one feed entry */
export interface FeedEntry {
  /** 稳定标识（幂等键的一半；缺失时由链接派生）/ the stable id (half of the idempotency key; derived from the link when absent) */
  readonly id: string
  readonly title: string
  readonly summary: string
  readonly link?: string
  readonly publishedAtUtc?: string
}

/** 订阅源读取接口 / the feed reader interface */
export interface FeedSource {
  fetch(url: string): Promise<FeedEntry[]>
}

/** 缺省订阅源读取：HTTP + RSS/Atom/JSON / the default reader: HTTP plus RSS, Atom or JSON */
export function createHttpFeedSource(fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis)): FeedSource {
  return {
    fetch: async (url) => parseFeed(await fetchText(fetchImpl, url)),
  }
}

/** 取文本（失败抛 PlatformFailure；调用方只记录，等下一轮）/ reads the text (a failure throws PlatformFailure; the caller records it and waits for the next round) */
async function fetchText(fetchImpl: typeof fetch, url: string): Promise<string> {
  const controller = new AbortController()
  const timer = globalThis.setTimeout(() => { controller.abort() }, 15_000)
  try {
    const response = await fetchImpl(url, { signal: controller.signal, headers: { accept: 'application/rss+xml, application/atom+xml, application/json, */*' } })
    if (!response.ok) throw new PlatformFailure('unavailable', `订阅源返回 HTTP ${String(response.status)}`)
    return await response.text()
  } catch (error: unknown) {
    if (error instanceof PlatformFailure) throw error
    throw new PlatformFailure('unavailable', `订阅源读取失败：${error instanceof Error ? error.message : String(error)}`)
  } finally {
    globalThis.clearTimeout(timer)
  }
}

/** 按形状解析（JSON 优先，其次 XML）/ parses by shape (JSON first, XML second) */
export function parseFeed(text: string): FeedEntry[] {
  const trimmed = text.trim()
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) return parseJsonFeed(trimmed)
  return parseXmlFeed(text)
}

/** JSON 形状：`[{id,title,summary,link}]` 或 `{items:[...]}` / the JSON shape */
function parseJsonFeed(text: string): FeedEntry[] {
  try {
    const parsed = JSON.parse(text) as unknown
    const items = Array.isArray(parsed) ? parsed : (parsed as { items?: unknown }).items
    if (!Array.isArray(items)) return []
    return items.flatMap((entry) => (typeof entry === 'object' && entry !== null ? [entryOf(entry as Record<string, unknown>)] : []))
  } catch {
    return []
  }
}

/** JSON 条目 → FeedEntry / a JSON entry → FeedEntry */
function entryOf(raw: Record<string, unknown>): FeedEntry {
  const link = typeof raw['link'] === 'string' ? raw['link'] : undefined
  const title = typeof raw['title'] === 'string' ? raw['title'] : ''
  const summary = typeof raw['summary'] === 'string' ? raw['summary'] : (typeof raw['content'] === 'string' ? raw['content'] : title)
  const id = typeof raw['id'] === 'string' ? raw['id'] : (link ?? title)
  return {
    id,
    title,
    summary,
    ...(link === undefined ? {} : { link }),
    ...(typeof raw['publishedAt'] === 'string' ? { publishedAtUtc: raw['publishedAt'] } : {}),
  }
}

/** XML 形状（RSS `<item>` 与 Atom `<entry>` 都认）/ the XML shape (both RSS `<item>` and Atom `<entry>`) */
function parseXmlFeed(text: string): FeedEntry[] {
  const blocks = [...text.matchAll(/(?:<item\b[\s\S]*?<\/item>)|(?:<entry\b[\s\S]*?<\/entry>)/gi)].map((match) => match[0])
  return blocks.map((block) => {
    const title = tagOf(block, 'title')
    const link = tagOf(block, 'link') || attrOf(block, 'link', 'href')
    const summary = tagOf(block, 'description') || tagOf(block, 'summary') || tagOf(block, 'content') || title
    const published = tagOf(block, 'pubDate') || tagOf(block, 'updated') || tagOf(block, 'published')
    const id = tagOf(block, 'guid') || tagOf(block, 'id') || link || title
    return {
      id,
      title,
      summary,
      ...(link.length === 0 ? {} : { link }),
      ...(published.length === 0 ? {} : { publishedAtUtc: published }),
    }
  }).filter((entry) => entry.id.length > 0)
}

/** 取一个标签的文本（去 CDATA 与首尾空白）/ reads one tag's text (CDATA stripped, trimmed) */
function tagOf(block: string, name: string): string {
  const match = new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, 'i').exec(block)
  if (match === null) return ''
  return stripCdata(match[1] ?? '').trim()
}

/** 取一个标签的属性值 / reads one tag's attribute value */
function attrOf(block: string, name: string, attribute: string): string {
  const match = new RegExp(`<${name}\\b[^>]*\\b${attribute}=["']([^"']*)["']`, 'i').exec(block)
  return match === null ? '' : (match[1] ?? '').trim()
}

/** 去 CDATA 包裹 / strips the CDATA wrapper */
function stripCdata(text: string): string {
  const match = /^<!\[CDATA\[([\s\S]*?)\]\]>$/.exec(text.trim())
  return match === null ? text : (match[1] ?? '')
}
