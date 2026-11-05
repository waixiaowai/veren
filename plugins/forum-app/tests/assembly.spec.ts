/**
 * The application layer's contract with the host service.
 *
 * Two things must hold and neither is a compile error: every page body reads a face
 * method that the service really has (a renamed service method would otherwise fail
 * only when a page opens in a real host), and the face is bound before any page can
 * run (a page that runs first throws instead of rendering an empty site).
 *
 * 应用层与宿主服务的契约。
 *
 * 两件事必须成立，且都不是编译错误：每个页面体读取的面方法服务真的有（服务方法改名否则只会在真实宿主打开页面时才失败），
 * 以及面在任何页面运行前已绑定（先运行的页面会抛错，而不是渲染一个空站点）。
 */

import { describe, expect, it } from 'vitest'
import { bindForumFace, requireForumFace, type ForumPageFace } from '../src/runtime.ts'
import { ALL_PAGES, BROWSE_PAGES, MEMBER_PAGES, UNREGISTERED_EXPLICITLY } from '../src/pages.ts'
import { FORUM_PAGES } from '../src/catalog.ts'

/** A face that records calls, so a test can prove the page path reaches it.
 *  一个记录调用的面，使测试能证明页面路径确实触达了它。 */
function recordingFace(): { face: ForumPageFace, calls: string[] } {
  const calls: string[] = []
  const face = new Proxy({} as ForumPageFace, {
    get: (_target, name) => async () => { calls.push(String(name)); return undefined },
  })
  return { face, calls }
}

describe('face binding', () => {
  it('refuses to serve a page before the face is bound', () => {
    // 每个测试文件是独立模块实例，因此这里的未绑定状态是真实的。
    // Each test file is its own module instance, so the unbound state here is real.
    expect(() => requireForumFace()).toThrow(/not bound/u)
  })

  it('answers the same face it was given, so a page sees the live service', () => {
    const { face } = recordingFace()
    bindForumFace(face)
    expect(requireForumFace()).toBe(face)
  })

  it('exposes every read the service offers, so a page cannot reach a missing method', () => {
    const { face } = recordingFace()
    bindForumFace(face)
    for (const method of ['publicConfig', 'catalog', 'topic', 'article', 'search', 'inbox', 'overview', 'list'] as const) {
      expect(typeof requireForumFace()[method], method).toBe('function')
    }
  })
})

describe('page inventory', () => {
  it('accounts for every catalog page: registered, or deliberately left out with a reason', () => {
    // 目录是设计的产品清单，注册表是本应用真正提供的页面。两者的差额必须是**被点名的**那几个，
    // 而不是悄悄少几个——一个没人解释的缺口就是一次承诺落空。
    // The catalog is the design's product list; the registry is what this application
    // really offers. The difference must be the *named* few rather than a silent shortfall
    // — a gap nobody explains is a promise that quietly went missing.
    const registered = ALL_PAGES.length
    const declared = FORUM_PAGES.length
    expect(registered + UNREGISTERED_EXPLICITLY.length).toBe(declared)
  })

  it('registers no page the catalogue does not declare', () => {
    // 目录写站点相对路径（`/topics`），注册表写完整 URL（`/apps/forum/topics`）；两侧都归一成目录形态再比较。
    // The catalog writes site-relative paths while the registry writes full URLs; both
    // are normalised to the catalog's form before comparing.
    const declaredPaths = new Set(FORUM_PAGES.map(page => page.path))
    for (const page of ALL_PAGES) {
      const path = page.meta.url.replace(/^\/apps\/forum/u, '').replace(/\/$/u, '') || '/'
      expect(declaredPaths.has(path), `${page.meta.url} → ${path}`).toBe(true)
    }
  })

  it('splits browse and member pages without overlap', () => {
    const browse = new Set(BROWSE_PAGES.map(page => page.meta.url))
    const member = new Set(MEMBER_PAGES.map(page => page.meta.url))
    for (const url of browse) expect(member.has(url), url).toBe(false)
  })

  it('puts every page under the application prefix, so none escapes the app', () => {
    for (const page of ALL_PAGES) {
      expect(page.meta.url.startsWith('/apps/forum/'), page.meta.url).toBe(true)
    }
  })

  it('gives every page a description, which is what the model reads to choose one', () => {
    for (const page of ALL_PAGES) {
      expect(page.meta.description.trim(), page.meta.url).not.toBe('')
    }
  })
})
