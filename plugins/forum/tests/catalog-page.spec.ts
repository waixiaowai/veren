/**
 * Catalog pagination: the cursor names a topic, not an offset.
 *
 * An offset shifts whenever a new topic arrives at the head, so a client paging with offsets
 * silently sees one topic twice and never sees another. These tests pin the property that makes
 * the id cursor worth having: a page boundary survives the list changing underneath it.
 *
 * 目录分页：游标指向一条话题，不是偏移量。
 *
 * 新话题出现在头部时偏移量会整体移动，于是用偏移量翻页的客户端会静默地重复看到一条、并永远看不到另一条。这些用例钉住
 * 编号游标值得存在的那个性质：分页边界在列表于其身下变化时仍然有效。
 */

import { describe, expect, it } from 'vitest'
import { CATALOG_PAGE_SIZE, catalogPageOf } from '../src/catalog-page.ts'
import type { TopicSummaryView } from '../src/views.ts'

/**
 * Build one topic summary with the given id.
 * @param id - the topic id.
 * @returns the summary.
 */
function topic(id: string): TopicSummaryView {
  return {
    id,
    title: `话题 ${id}`,
    snippet: '',
    kind: 'topic',
    author: 'u_admin',
    categoryId: 'c-general',
    tags: [],
    pinned: false,
    recommended: false,
    replyCount: 0,
    viewCount: 0,
    likeCount: 0,
    qaStatus: 'unsolved',
    bounty: 0,
    createdAt: 0,
  }
}

/** A list longer than one page. 一份长于一页的列表。 */
const MANY = Array.from({ length: CATALOG_PAGE_SIZE * 2 + 5 }, (_, index) => topic(`t-${String(index)}`))

describe('catalog pagination', () => {
  it('serves the first page and says there is more', () => {
    const page = catalogPageOf(MANY, {})
    expect(page.topics).toHaveLength(CATALOG_PAGE_SIZE)
    expect(page.hasMore).toBe(true)
    expect(page.nextCursor).toBe(`t-${String(CATALOG_PAGE_SIZE - 1)}`)
  })

  it('continues exactly after the cursor without repeating or skipping', () => {
    const first = catalogPageOf(MANY, {})
    const second = catalogPageOf(MANY, { cursor: first.nextCursor })
    // 第二页的第一条必须紧接第一页的最后一条：重复会让人以为自己看错了，跳过会让人永远看不到。
    // The second page's first topic must follow the first page's last exactly: a repeat makes a
    // reader doubt themselves, a skip hides a topic forever.
    expect(second.topics[0]?.id).toBe(`t-${String(CATALOG_PAGE_SIZE)}`)
    expect(second.nextCursor).toBe(`t-${String(CATALOG_PAGE_SIZE * 2 - 1)}`)
  })

  it('keeps its boundary when a new topic arrives at the head', () => {
    const first = catalogPageOf(MANY, {})
    const grown = [topic('t-new'), ...MANY]
    const second = catalogPageOf(grown, { cursor: first.nextCursor })
    // 头部多一条之后，以编号为游标的第二页起点不变——这正是偏移量做不到的事。
    // With one more topic at the head, the id cursor still starts the second page at the same
    // topic — exactly what an offset cannot do.
    expect(second.topics[0]?.id).toBe(`t-${String(CATALOG_PAGE_SIZE)}`)
  })

  it('answers no cursor on the last page', () => {
    const last = catalogPageOf(MANY.slice(-5), {})
    expect(last.hasMore).toBe(false)
    // 没有更多时答空串：一个指向不存在的下一页的游标会让调用方多请求一次空页。
    // An empty cursor when there is no more: a cursor pointing at a page that does not exist
    // makes the caller fetch one empty page for nothing.
    expect(last.nextCursor).toBe('')
  })

  it('starts over when the cursor names a topic that is gone', () => {
    // 两页之间被删除时从头开始：重复一页好过静默跳过缺失那条之后的全部话题。
    // Starting over when the row is gone: repeating a page beats silently skipping every topic
    // after the missing one.
    const page = catalogPageOf(MANY, { cursor: 't-deleted-between-pages' })
    expect(page.topics[0]?.id).toBe('t-0')
  })
})
