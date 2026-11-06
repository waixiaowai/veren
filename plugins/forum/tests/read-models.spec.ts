/**
 * The read models: rows in, views out.
 *
 * These are pure functions over fixtures, which is what makes the read paths testable
 * without a database. The failures worth pinning are the ones a type checker cannot
 * see: a soft-deleted row leaking into a catalog, a reply tree that loses an orphan,
 * a sort that quietly demotes a pinned topic.
 *
 * 读模型：行进，视图出。
 *
 * 这些是对夹具的纯函数，正因如此读路径不需要数据库就能测。值得钉的失败是类型检查器看不见的那些：软删除的行漏进目录、回复树
 * 丢掉孤儿节点、排序悄悄把置顶话题降下去。
 */

import { describe, expect, it } from 'vitest'
import {
  articleSummaryOf, isPublished, searchHitsOf, sortCatalog, topicDetailOf,
  topicSummaryOf, type ArticleRow, type TopicRow,
} from '../src/read-models.ts'
import { commentTreeOf, type CommentRow } from '../src/comment-tree.ts'

/** A published topic row with the fields a list row reads. 一条已发布的话题行，带列表行读取的字段。 */
function topicRow(overrides: Partial<TopicRow> = {}): TopicRow {
  return {
    id: 't-1', title: '第一条', kind: 'topic', author_id: 'u_admin', category_id: 'c-general',
    content: '正文', hide_content: '', sticky: false, recommend: false, comment_count: 2,
    view_count: 10, like_count: 1, qa_status: 'unsolved', bounty_score: 0, status: 0,
    create_time: 1_000, ...overrides,
  }
}

/** A published comment row. Comments are polymorphic: they hang off `entity_type` + `entity_id`,
 *  and a reply names its parent there.
 *  一条已发布的评论行。评论是多态的：挂在 `entity_type` + `entity_id` 上，而一条回复在那里点名它的父级。 */
function commentRow(overrides: Partial<CommentRow> = {}): CommentRow {
  return {
    id: 'm-1', entity_type: 'topic', entity_id: 't-1',
    author_id: 'u_admin', content: '回复', like_count: 0, status: 0, create_time: 2_000, ...overrides,
  }
}

describe('visibility', () => {
  it('publishes status 0 only', () => {
    expect(isPublished({ status: 0 })).toBe(true)
    expect(isPublished({ status: 1 })).toBe(false)
    expect(isPublished({ status: 2 })).toBe(false)
  })

  it('treats a missing status as published, so a fixture without one still reads', () => {
    expect(isPublished({})).toBe(true)
  })
})

describe('topic projection', () => {
  it('maps every counter the design names', () => {
    const view = topicSummaryOf(topicRow({ comment_count: 7, view_count: 42, like_count: 3 }))
    expect(view).toMatchObject({ id: 't-1', replyCount: 7, viewCount: 42, likeCount: 3 })
  })

  it('narrows an unknown kind to a discussion rather than surfacing it', () => {
    expect(topicSummaryOf(topicRow({ kind: 'poll' })).kind).toBe('topic')
    expect(topicSummaryOf(topicRow({ kind: 'qa' })).kind).toBe('qa')
    expect(topicSummaryOf(topicRow({ kind: 'tweet' })).kind).toBe('tweet')
  })

  it('reports a question as unsolved unless it is exactly solved', () => {
    expect(topicSummaryOf(topicRow({ qa_status: 'solved' })).qaStatus).toBe('solved')
    expect(topicSummaryOf(topicRow({ qa_status: 'anything' })).qaStatus).toBe('unsolved')
  })

  it('keeps tags as the caller supplied them, because the row does not carry them', () => {
    expect(topicSummaryOf(topicRow(), ['置顶', '公告']).tags).toEqual(['置顶', '公告'])
  })

  it('carries a plain-text snippet of the body, stripped of markup and clamped', () => {
    // 列表卡片需要一段可读的摘录；正文里的标记不该漏到卡片上，过长的正文要被截断。
    // The list card needs a readable excerpt; body markup must not leak into the card, and a
    // too-long body is truncated.
    const long = topicSummaryOf(topicRow({ content: `# 标题\n\n${'正文'.repeat(100)}` }))
    expect(long.snippet.startsWith('#')).toBe(false)
    expect(long.snippet.length).toBeLessThanOrEqual(120)
    expect(topicSummaryOf(topicRow({ content: '短正文' })).snippet).toBe('短正文')
  })
})

describe('reply tree', () => {
  it('nests a reply under the comment it answers', () => {
    const tree = commentTreeOf([
      commentRow({ id: 'a', create_time: 10 }),
      commentRow({ id: 'b', entity_type: 'comment', entity_id: 'a', create_time: 20 }),
    ])
    expect(tree).toHaveLength(1)
    expect(tree[0]?.replies[0]?.id).toBe('b')
  })

  it('nests a reply to a reply one level deeper', () => {
    const tree = commentTreeOf([
      commentRow({ id: 'a', create_time: 10 }),
      commentRow({ id: 'b', entity_type: 'comment', entity_id: 'a', create_time: 20 }),
      commentRow({ id: 'c', entity_type: 'comment', entity_id: 'b', create_time: 30 }),
    ])
    expect(tree[0]?.replies[0]?.replies[0]?.id).toBe('c')
  })

  it('keeps a reply whose parent is missing, rather than dropping it silently', () => {
    const tree = commentTreeOf([commentRow({ id: 'orphan', entity_type: 'comment', entity_id: 'gone' })])
    expect(tree.map(node => node.id)).toEqual(['orphan'])
  })

  it('orders siblings oldest first', () => {
    const tree = commentTreeOf([
      commentRow({ id: 'late', create_time: 30 }),
      commentRow({ id: 'early', create_time: 10 }),
    ])
    expect(tree.map(node => node.id)).toEqual(['early', 'late'])
  })

  it('keeps a deep depth, because the thread nests', () => {
    const tree = commentTreeOf([
      commentRow({ id: 'a', create_time: 10 }),
      commentRow({ id: 'b', entity_type: 'comment', entity_id: 'a', create_time: 20 }),
      commentRow({ id: 'c', entity_type: 'comment', entity_id: 'b', create_time: 30 }),
    ])
    expect(tree[0]?.depth).toBe(1)
    expect(tree[0]?.replies[0]?.depth).toBe(2)
    expect(tree[0]?.replies[0]?.replies[0]?.depth).toBe(3)
  })

  it('survives a corrupted parent chain instead of recursing forever', () => {
    const tree = commentTreeOf([
      commentRow({ id: 'a', entity_type: 'comment', entity_id: 'b', create_time: 10 }),
      commentRow({ id: 'b', entity_type: 'comment', entity_id: 'a', create_time: 20 }),
    ])
    expect(tree).toHaveLength(1)
    expect(tree[0]?.replies).toHaveLength(1)
  })

  it('renders the topic body and the reply-to-unlock body separately', () => {
    const detail = topicDetailOf(topicRow({ hide_content: '回复可见' }), [commentRow()])
    expect(detail.body).toBe('正文')
    expect(detail.hideContent).toBe('回复可见')
    expect(detail.comments).toHaveLength(1)
  })
})

describe('article projection', () => {
  it('maps the counters a row renders', () => {
    const row: ArticleRow = {
      id: 'a-1', title: '文章', summary: '摘要', author_id: 'u_admin',
      view_count: 5, comment_count: 2, status: 0, create_time: 100,
    }
    expect(articleSummaryOf(row)).toMatchObject({ id: 'a-1', viewCount: 5, replyCount: 2 })
  })
})

describe('search hits', () => {
  it('strips markup and clamps a long snippet', () => {
    const hits = searchHitsOf([{ id: 't-1', title: '标题', content: `# ${'长'.repeat(300)}` }], 'topic')
    expect(hits[0]?.snippet.length).toBeLessThanOrEqual(120)
    expect(hits[0]?.snippet.startsWith('#')).toBe(false)
  })

  it('leaves a short body intact', () => {
    const hits = searchHitsOf([{ id: 't-1', title: 't', content: '短正文' }], 'topic')
    expect(hits[0]?.snippet).toBe('短正文')
  })
})

describe('catalog ordering', () => {
  it('keeps a pinned topic first under every sort', () => {
    const pinned = topicSummaryOf(topicRow({ id: 'pinned', sticky: true, create_time: 1, view_count: 0, comment_count: 0 }))
    const fresh = topicSummaryOf(topicRow({ id: 'fresh', create_time: 9_999, view_count: 999, comment_count: 99 }))
    for (const sort of ['heat', 'new', 'views'] as const) {
      expect(sortCatalog([fresh, pinned], sort)[0]?.id).toBe('pinned')
    }
  })

  it('orders by newest when no sort is given', () => {
    const older = topicSummaryOf(topicRow({ id: 'older', create_time: 1 }))
    const newer = topicSummaryOf(topicRow({ id: 'newer', create_time: 2 }))
    expect(sortCatalog([older, newer], undefined).map(row => row.id)).toEqual(['newer', 'older'])
  })

  it('orders heat by replies plus likes', () => {
    const quiet = topicSummaryOf(topicRow({ id: 'quiet', comment_count: 1, like_count: 0 }))
    const busy = topicSummaryOf(topicRow({ id: 'busy', comment_count: 5, like_count: 5 }))
    expect(sortCatalog([quiet, busy], 'heat')[0]?.id).toBe('busy')
  })
})
