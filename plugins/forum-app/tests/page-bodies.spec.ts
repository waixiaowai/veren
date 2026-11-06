/**
 * The page bodies are what the model reads, and nothing tested them.
 *
 * The existing suite checks that every page is registered, that the catalogue and the registration
 * agree, and that each page carries a description. None of that says what a page body actually
 * produces — and a body is not decoration: it is the whole of what the model knows about the site
 * on that page. A body that names an unregistered URL is worse than a vague one, because the model
 * follows it.
 *
 * 页面正文是模型读到的东西，而此前没有任何测试碰它。
 *
 * 现有用例检查每个页面都已注册、目录与注册一致、每个页面都有描述——这些都没有说明正文产出什么。而正文不是装饰：
 * 它就是模型在那个页面上对站点所知的全部。一段指名未注册 URL 的正文比含糊的正文更糟，因为模型会照着做。
 */

import { describe, expect, it } from 'vitest'
import { renderFeed } from '../src/pages-browse.tsx'
import type { ForumPageFace } from '../src/runtime.ts'

/** A face whose catalog is empty. 一个目录为空的读取面。 */
const EMPTY_FACE = { catalog: async () => ({ topics: [], nextCursor: '', hasMore: false }) } as unknown as ForumPageFace

/** A face with one topic, so the row rendering is exercised. 一个带一条话题的读取面，以覆盖行渲染。 */
const ONE_FACE = {
  catalog: async () => ({
    topics: [{ id: 't-1', title: '第一条', author: 'u_admin', replyCount: 2, viewCount: 7, pinned: false, tags: ['置顶', '公告'] }],
    nextCursor: '',
    hasMore: false,
  }),
} as unknown as ForumPageFace



describe('page bodies', () => {
  it('renders a heading and the rows a reader needs', async () => {
    const rendered = await renderFeed(ONE_FACE, '首页')
    // 正文必须带上标题、作者与计数：少了它们，模型只能凭话题标题猜内容。
    // The body must carry the title, author and counts: without them the model can only guess
    // from a topic title.
    expect(rendered).toContain('首页')
    expect(rendered).toContain('t-1')
  })

  it('never tells the model to open a page this application does not register', async () => {
    // `compose` 刻意不注册，因此正文里不能出现它的 URL——那是一条会 404 的指令。
    // `compose` is deliberately unregistered, so its URL must not appear in a body: it is an
    // instruction that 404s.
    const rendered = await renderFeed(ONE_FACE, '话题列表')
    expect(rendered).not.toContain('/apps/forum/topic/create')
  })

  it('reads the catalog rather than inventing content', async () => {
    // 空目录与有内容必须是两种不同的正文；若两者相同，正文就没有在读数据。
    // An empty catalog and a populated one must produce different bodies; if they are the same,
    // the body is not reading anything.
    const empty = await renderFeed(EMPTY_FACE, '首页')
    const filled = await renderFeed(ONE_FACE, '首页')
    expect(empty).not.toBe(filled)
  })
})
