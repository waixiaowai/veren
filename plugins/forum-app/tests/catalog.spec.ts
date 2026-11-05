/**
 * The application's contract: every page the design names is registered, every page
 * URL is derived from the catalogue rather than hand-written, and the catalogue
 * carries no duplicate keys or paths.
 *
 * These are the failures that a type checker cannot catch — a page that exists in
 * product.md but not in code, an entry page that is not actually registered, or two
 * pages claiming one URL — and each of them is a 404 or a silent overwrite at
 * runtime.
 *
 * 应用的契约：设计点名的每个页面都已登记、每个页面 URL 由目录派生而非手写、目录里没有重复的键或路径。
 *
 * 这些是类型检查器抓不到的失败——product.md 里有而代码里没有的页面、名为入口却没有被登记的页面、两个页面争同一个 URL
 * ——每一个在运行期都是 404 或静默覆盖。
 */

import { describe, expect, it } from 'vitest'
import {
  FORUM_APP_DEFINITION, FORUM_APP_ID, FORUM_ENTRY_KEY, FORUM_PAGES, pageOf, urlPrefixOf,
} from '../src/catalog.ts'
import { ALL_PAGES, BROWSE_PAGES, MEMBER_PAGES, UNREGISTERED_EXPLICITLY } from '../src/pages.ts'

describe('catalogue', () => {
  it('registers exactly one page per registerable catalogue entry', () => {
    const registerable = FORUM_PAGES.filter(page => !UNREGISTERED_EXPLICITLY.includes(page.key))
    expect(ALL_PAGES).toHaveLength(registerable.length)
    const registeredUrls = ALL_PAGES.map(pair => pair.meta.url).sort()
    const catalogueUrls = registerable
      .map(page => `/apps/${FORUM_APP_ID}${page.path}`)
      .sort()
    expect(registeredUrls).toEqual(catalogueUrls)
  })

  it('accounts for every catalogue entry as either registered or explicitly not', () => {
    const registered = new Set(ALL_PAGES.map(pair => pair.meta.name))
    for (const page of FORUM_PAGES) {
      const accounted = registered.has(page.key) || UNREGISTERED_EXPLICITLY.includes(page.key)
      expect(accounted, `page ${page.key} is neither registered nor exempt`).toBe(true)
    }
  })

  it('splits the pages between the two product ends without overlap', () => {
    expect(BROWSE_PAGES.length + MEMBER_PAGES.length).toBe(ALL_PAGES.length)
    const browseUrls = new Set(BROWSE_PAGES.map(pair => pair.meta.url))
    for (const pair of MEMBER_PAGES) expect(browseUrls.has(pair.meta.url)).toBe(false)
  })

  it('has no duplicate keys or paths', () => {
    expect(new Set(FORUM_PAGES.map(page => page.key)).size).toBe(FORUM_PAGES.length)
    expect(new Set(FORUM_PAGES.map(page => page.path)).size).toBe(FORUM_PAGES.length)
  })

  it('names the entry page it actually registers', () => {
    expect(FORUM_APP_DEFINITION.entry).toBe(FORUM_ENTRY_KEY)
    expect(ALL_PAGES.some(pair => pair.meta.name === FORUM_ENTRY_KEY)).toBe(true)
    expect(pageOf(FORUM_ENTRY_KEY)).toBeDefined()
  })

  it('derives every page url from the application prefix', () => {
    for (const pair of ALL_PAGES) {
      expect(pair.meta.url?.startsWith(`/apps/${FORUM_APP_ID}/`)).toBe(true)
    }
  })

  it('registers the parameterised detail pages with their parameter', () => {
    const topic = pageOf('topic')
    expect(topic?.path).toBe('/topic/:id')
    expect(urlPrefixOf('topic')).toBe('/apps/forum/topic/:id')
  })

  it('answers undefined for an unknown page key', () => {
    expect(pageOf('nope')).toBeUndefined()
    expect(urlPrefixOf('nope')).toBeUndefined()
  })

  it('gives every page a description naming its design chapter', () => {
    for (const pair of ALL_PAGES) {
      expect(pair.meta.description).toMatch(/product §\d/u)
    }
  })

  it('declares reads as reads: no page claims a write it does not serve', () => {
    for (const pair of ALL_PAGES) expect(pair.meta.writes).toBe(false)
  })
})

describe('application definition', () => {
  it('uses the id as the tool prefix, so page tools read forum__*', () => {
    expect(FORUM_APP_DEFINITION.toolPrefix).toBe(FORUM_APP_ID)
  })

  it('names every capability its instructions promise as a registered page', () => {
    // instructions 点名的每一项能力都必须是真登记的页面：承诺=挂载。
    const pages = new Set(ALL_PAGES.map(pair => pair.meta.name))
    for (const capability of ['home', 'topics', 'topic', 'dashboard']) {
      expect(pages.has(capability)).toBe(true)
    }
  })
})
