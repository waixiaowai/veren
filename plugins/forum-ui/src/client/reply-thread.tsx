/**
 * The reply thread: a tree of comments, each with its own branch under it.
 *
 * The tree is recursive rather than two-level: a reply may be answered, and that
 * answer may be answered again, so the component that renders one comment renders
 * the comments under it. The fold keeps a deep thread readable — a branch the
 * reader folds away stops costing space but keeps its place in the tree.
 *
 * 回复楼：一棵评论的树，每条评论带着自己下面的分支。
 *
 * 这棵树是递归的而不是两层的：一条回复可以被回答，那个回答又可以被回答，因此渲染一条评论的组件也渲染它下面的评论。折叠让
 * 深的楼读得下去——读者折起来的分支不再占地方，却仍在树里保有位置。
 *
 * @module @veren/forum-ui/client/reply-thread
 */

import { useCallback, useState } from 'react'
import type { ForumKey } from './locales.ts'
import { Avatar, Chip } from './display.tsx'
import { Icon } from './icons.tsx'
import { ReplyComposer, ReplyTools } from './reply-controls.tsx'
import type { ReplyItem, ThreadState } from './reply-tree.ts'
import { isUnfolded } from './reply-tree.ts'
import { absoluteTimeOf, isoTimeOf, relativeTimeLabel, relativeTimeOf, TIME_FALLBACK } from './time.ts'

/** The props every part of the thread needs. 楼里每一部分都需要的属性。 */
interface ThreadProps {
  /** 翻译函数。 / The translator. */
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly nodes: readonly ReplyItem[]
  readonly state: ThreadState
  readonly submitting: boolean
  readonly onSubmit: (body: string, parentId?: string) => Promise<boolean>
  readonly onAccept?: ((commentId: string) => Promise<void>) | undefined
}

/**
 * Hold the thread's own state: which composer is open and which branches are open.
 *
 * The thread is closed by default: a branch shows only its own comment and how many
 * replies it holds. Opening a composer opens the branch it sits in, because a reply
 * the reader cannot see is a reply they will not write.
 *
 * 持有楼自己的状态：哪个输入框开着，哪些分支展开着。
 *
 * 这条楼默认收起：一个分支只显示它自己那条评论与它有多少条回复。打开输入框时会把所在的分支展开，因为读者看不见的回复，
 * 是读者不会写的回复。
 *
 * @returns the thread's state and the actions that change it.
 */
export function useThreadState(): ThreadState {
  const [replyingTo, setReplyingTo] = useState<string | undefined>(undefined)
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set())
  const toggle = useCallback((id: string): void => {
    setUnfolded(current => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])
  const reply = useCallback((id: string): void => {
    setUnfolded(current => new Set(current).add(id))
    setReplyingTo(id)
  }, [])
  const close = useCallback((): void => { setReplyingTo(undefined) }, [])
  return { replyingTo, unfolded, toggle, reply, close }
}

/**
 * Render one level of the thread.
 *
 * The top level is the thread itself; every level below it is a branch, which
 * carries the connector line that shows the subordination.
 *
 * 渲染楼的一层。
 *
 * 顶层就是这条楼；下面每一层都是一个分支，分支上带着那条表达从属关系的连接线。
 *
 * @param props - the comments at this level and the thread's state.
 * @returns the element tree.
 */
export function ReplyTree(props: ThreadProps & { readonly nested?: boolean }) {
  const className = props.nested === true ? 'forum-reply-children' : 'forum-replies'
  return (
    <ol className={className}>
      {props.nodes.map(node => (
        <ReplyNode
          key={node.id}
          node={node}
          t={props.t}
          state={props.state}
          submitting={props.submitting}
          onSubmit={props.onSubmit}
          onAccept={props.onAccept}
        />
      ))}
    </ol>
  )
}

/**
 * Render one comment, with the branch under it.
 * @param props - the comment and the thread's state.
 * @returns the element tree.
 */
function ReplyNode(props: {
  readonly node: ReplyItem
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly state: ThreadState
  readonly submitting: boolean
  readonly onSubmit: (body: string, parentId?: string) => Promise<boolean>
  readonly onAccept?: ((commentId: string) => Promise<void>) | undefined
}) {
  const node = props.node
  const folded = !isUnfolded(props.state.unfolded, node.id)
  return (
    <li className="forum-reply" data-depth={node.depth}>
      <Avatar name={node.author} size="sm" />
      <div className="forum-reply-main">
        <ReplyMeta node={node} t={props.t} />
        <p className="forum-reply-body">{node.body}</p>
        <ReplyTools node={node} t={props.t} state={props.state} folded={folded} onAccept={props.onAccept} />
        <ReplyComposerIfOpen
          node={node}
          t={props.t}
          state={props.state}
          submitting={props.submitting}
          onSubmit={props.onSubmit}
        />
        <ReplyBranch
          node={node}
          folded={folded}
          t={props.t}
          state={props.state}
          submitting={props.submitting}
          onSubmit={props.onSubmit}
          onAccept={props.onAccept}
        />
      </div>
    </li>
  )
}

/**
 * Render the composer under a comment, but only while that comment is the one being answered.
 * 只在被回答的那条评论下面渲染输入框。
 * @param props - the comment and the thread's state.
 * @returns the element tree, or nothing.
 */
function ReplyComposerIfOpen(props: {
  readonly node: ReplyItem
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly state: ThreadState
  readonly submitting: boolean
  readonly onSubmit: (body: string, parentId?: string) => Promise<boolean>
}) {
  if (props.state.replyingTo !== props.node.id) return null
  return (
    <ReplyComposer
      node={props.node}
      t={props.t}
      submitting={props.submitting}
      onSubmit={props.onSubmit}
      onClose={props.state.close}
    />
  )
}

/**
 * Render the branch under a comment, unless it is folded away.
 * 渲染一条评论下面的分支，除非它被折起了。
 * @param props - the comment, whether the branch is folded, and the thread's state.
 * @returns the element tree, or nothing.
 */
function ReplyBranch(props: {
  readonly node: ReplyItem
  readonly folded: boolean
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly state: ThreadState
  readonly submitting: boolean
  readonly onSubmit: (body: string, parentId?: string) => Promise<boolean>
  readonly onAccept?: ((commentId: string) => Promise<void>) | undefined
}) {
  if (props.folded || props.node.replies.length === 0) return null
  return (
    <ReplyTree
      nested
      nodes={props.node.replies}
      t={props.t}
      state={props.state}
      submitting={props.submitting}
      onSubmit={props.onSubmit}
      onAccept={props.onAccept}
    />
  )
}

/**
 * Render who wrote a comment and when.
 * @param props - the comment and the translator.
 * @returns the element tree.
 */
function ReplyMeta(props: { readonly node: ReplyItem, readonly t?: ((key: ForumKey) => string) | undefined }) {
  const relative = relativeTimeLabel(relativeTimeOf(props.node.createdAt, Date.now()), key => props.t?.(key) ?? TIME_FALLBACK[key])
  return (
    <div className="forum-reply-meta">
      <span className="forum-reply-author">{props.node.author}</span>
      <time
        className="forum-reply-time"
        dateTime={isoTimeOf(props.node.createdAt)}
        title={absoluteTimeOf(props.node.createdAt)}
      >
        {relative}
      </time>
    </div>
  )
}

/**
 * Render the thread's heading and how many comments it holds.
 * 渲染这条楼的标题，以及它有多少条评论。
 * @param props - the count and the translator.
 * @returns the element tree.
 */
export function ReplyHead(props: { readonly count: number, readonly t?: ((key: ForumKey) => string) | undefined }) {
  return (
    <div className="forum-reply-head">
      <h2 className="forum-reply-title">
        <Icon name="reply" size={18} />
        {props.t?.('replies') ?? '回复'}
        <span className="forum-reply-count">{props.count}</span>
      </h2>
    </div>
  )
}

/**
 * Render the accepted answer above the rest, so the settled one reads first.
 * 把被采纳的答案渲染在其余之上，使已定论的那条先被读到。
 * @param props - the accepted reply, if any.
 * @returns the element tree.
 */
export function AcceptedAnswer(props: { readonly reply: ReplyItem | undefined, readonly t?: ((key: ForumKey) => string) | undefined }) {
  if (props.reply === undefined) return null
  return (
    <div className="forum-accepted">
      <Chip tone="success" icon="check">{props.t?.('accepted') ?? '已采纳'}</Chip>
      <p className="forum-accepted-author">{props.reply.author}</p>
      <p className="forum-accepted-body">{props.reply.body}</p>
    </div>
  )
}
