/**
 * The reply tree: the projection, the count, the depth rule and the request body.
 *
 * These are the rules a nested thread depends on, and every one of them is a pure
 * function — which is the only reason they can be pinned at all: the panel has no
 * DOM test environment, so a rule that lives inside a component is a rule nobody
 * can check.
 *
 * 回复树：投影、计数、层级规则与请求体。
 *
 * 这些是嵌套的楼所依赖的规则，而它们每一条都是纯函数——也正因如此它们才能被钉住：面板没有 DOM 测试环境，因此写在组件
 * 里的规则就是没人能检查的规则。
 */

import { describe, expect, it } from 'vitest'
import { MAX_REPLY_DEPTH, canReplyAt, commentRequest, countComments, isUnfolded, toReplyTree } from '../src/client/reply-tree.ts'
import type { ApiComment } from '../src/client/api-topic.ts'

/**
 * Build one comment, with only the fields the tree reads made explicit.
 * 造一条评论，只显式写出这棵树读取的字段。
 * @param overrides - the fields this comment differs on.
 * @returns the comment.
 */
function commentOf(overrides: Partial<ApiComment> = {}): ApiComment {
  return {
    id: 'c-1',
    depth: 1,
    author: 'u-a',
    body: '正文',
    createdAt: 1,
    likeCount: 0,
    replies: [],
    ...overrides,
  }
}

describe('toReplyTree', () => {
  it('keeps every level the server sent, not only the first two', () => {
    // 两级是旧客户端画得出的形状；三级以上才是这条楼真正的样子，投影必须照原样接住。
    // Two levels is what the old client could draw; three and beyond is what the thread
    // really looks like, and the projection has to take it as it comes.
    const tree = toReplyTree([
      commentOf({
        id: 'c-1',
        replies: [
          commentOf({
            id: 'c-2',
            depth: 2,
            replies: [commentOf({ id: 'c-3', depth: 3, replies: [commentOf({ id: 'c-4', depth: 4 })] })],
          }),
        ],
      }),
    ])
    expect(tree[0]?.replies[0]?.replies[0]?.replies[0]?.id).toBe('c-4')
    expect(tree[0]?.replies[0]?.replies[0]?.depth).toBe(3)
  })

  it('carries the like count the server sent', () => {
    const tree = toReplyTree([commentOf({ likeCount: 7 })])
    expect(tree[0]?.likeCount).toBe(7)
  })

  it('stops at the forum’s own cap, so a malformed answer cannot walk the client', () => {
    // 服务端说这条评论在第十层：客户端照它说的停，并且不再往下展开。
    // The server says this comment sits at the tenth level: the client stops where it
    // says and does not unfold any further.
    const tree = toReplyTree([commentOf({ depth: 99, replies: [commentOf({ id: 'c-2', depth: 100 })] })])
    expect(tree[0]?.depth).toBe(MAX_REPLY_DEPTH)
    expect(tree[0]?.replies).toEqual([])
  })

  it('falls back to the level the tree says when the server states none', () => {
    const tree = toReplyTree([commentOf({ depth: 0, replies: [commentOf({ id: 'c-2', depth: 0 })] })])
    expect(tree[0]?.depth).toBe(1)
    expect(tree[0]?.replies[0]?.depth).toBe(2)
  })
})

describe('isUnfolded', () => {
  it('keeps a branch closed until the reader opens it', () => {
    // 这条楼默认收起：读者没动过的分支是收起的，因此「不在集合里」就是收起。
    // The thread is closed by default: a branch the reader never touched is closed, so
    // "not in the set" means closed.
    const unfolded = new Set<string>()
    expect(isUnfolded(unfolded, 'c-1')).toBe(false)
  })

  it('opens only the branch the reader opened', () => {
    // 展开一支不该把别的支也带出来：读者展开的是他要看的那一支。
    // Opening one branch must not bring others with it: the reader opens the one branch
    // he wants to see.
    const unfolded = new Set(['c-1'])
    expect(isUnfolded(unfolded, 'c-1')).toBe(true)
    expect(isUnfolded(unfolded, 'c-2')).toBe(false)
  })
})

describe('countComments', () => {
  it('counts every comment in the tree, not only the roots', () => {
    // 话题页在正文旁显示的那个数必须是整条楼的条数，否则读者数到的与看到的不一样。
    // The number the topic page shows beside the body must be the whole thread, or the
    // count the reader sees disagrees with the comments they can see.
    const tree = toReplyTree([
      commentOf({ id: 'c-1', replies: [commentOf({ id: 'c-2', depth: 2, replies: [commentOf({ id: 'c-3', depth: 3 })] })] }),
      commentOf({ id: 'c-4' }),
    ])
    expect(countComments(tree)).toBe(4)
  })

  it('answers zero for a thread with no comments', () => {
    expect(countComments([])).toBe(0)
  })
})

describe('canReplyAt', () => {
  it('allows a reply below the cap and refuses one at it', () => {
    expect(canReplyAt(1)).toBe(true)
    expect(canReplyAt(MAX_REPLY_DEPTH - 1)).toBe(true)
    expect(canReplyAt(MAX_REPLY_DEPTH)).toBe(false)
  })
})

describe('commentRequest', () => {
  it('names the parent comment when the reply answers one', () => {
    // 回复一条评论时，请求体必须指名那条评论；服务端据此推导层级，客户端不自报深度。
    // A reply that answers a comment has to name that comment: the server derives the
    // level from it, so the client states no depth of its own.
    expect(commentRequest('comment', 'c-9', 't-1', '正文')).toEqual({
      targetKind: 'comment',
      targetId: 'c-9',
      postId: 't-1',
      content: '正文',
    })
  })

  it('names the topic when the reply answers the topic itself', () => {
    expect(commentRequest('topic', 't-1', 't-1', '正文')).toEqual({
      targetKind: 'topic',
      targetId: 't-1',
      postId: 't-1',
      content: '正文',
    })
  })
})
