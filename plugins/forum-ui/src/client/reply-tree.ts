/**
 * The reply tree as the panel holds it: one comment, its direct children, and the
 * rules that decide whether another reply may be posted under it.
 *
 * The server answers the whole thread as a nested tree, so this module projects
 * that tree onto the shape the components declare — and nothing else does. It is
 * deliberately free of React so a node-environment test can call it directly: the
 * panel has no DOM test environment, so every rule worth pinning has to live here
 * rather than inside a component.
 *
 * 回复树：面板持有的一条评论、它的直接子回复，以及「还能不能再回一条」的规则。
 *
 * 服务端把整条楼作为嵌套的树答回来，因此本模块只做一件事——把那棵树投影成组件声明的形状。它刻意不含 React，
 * 好让 node 环境的测试直接调用：面板没有 DOM 测试环境，因此每一条值得钉住的规则都得住在这里而不是组件里。
 *
 * @module @veren/forum-ui/client/reply-tree
 */

import type { ApiComment } from './api-topic.ts'

/**
 * The deepest reply level the forum allows.
 *
 * The server is authoritative: it refuses a reply below its own cap with the
 * message 「不支持更深层的回复」, and that refusal wins over anything this
 * constant says. The client keeps its own copy only so it can disable the reply
 * action before the reader types a reply that would be thrown away.
 *
 * 论坛允许的最深层级。
 *
 * 服务端才是权威：它会用自己的上限拒掉更深的回复，并给出「不支持更深层的回复」这条理由，那条拒绝胜过本常量的任何说法。
 * 客户端留一份，只是为了在读者写下注定被丢掉的回复之前，先把回复动作置灰。
 */
export const MAX_REPLY_DEPTH = 10

/** One comment as the thread renders it. 楼里渲染的一条评论。 */
export interface ReplyItem {
  readonly id: string
  /** The level this comment sits at, counting from 1. 这条评论所在的层级，从 1 数起。 */
  readonly depth: number
  readonly author: string
  readonly body: string
  readonly createdAt: number
  /** Whether this comment is the accepted answer. 这条评论是不是被采纳的答案。 */
  readonly accepted: boolean
  readonly likeCount: number
  /** The direct children, oldest first; empty on a leaf. 直接子回复，最早在前；叶子为空。 */
  readonly replies: readonly ReplyItem[]
}

/**
 * What the thread holds while it is being read.
 *
 * The open composer and the unfolded branches are the reader's own view of the
 * thread, not part of the thread itself — which is why they live here rather than
 * in the data the server sent.
 *
 * The thread is **closed by default**: a branch shows only its own comment and how
 * many replies it holds, and the reader opens the branch they want. A deep thread
 * that opens every branch at once is a wall of indented text, and the reader has to
 * scroll to the bottom to find the comment they actually came for.
 *
 * 楼在被阅读期间持有的东西。
 *
 * 打开的输入框与展开的分支是读者自己对这条楼的视图，并不是这条楼本身——因此它们住在这里，而不是住在服务端发来的数据里。
 *
 * 这条楼**默认收起**：一个分支只显示它自己那条评论与它有多少条回复，读者打开自己要看的那一支。一条一上来就全部展开的深楼是一堵
 * 缩进的文字墙，读者得滚到底才能找到他真正要的那条评论。
 */
export interface ThreadState {
  /** The comment whose composer is open, or `undefined` when none is. 打开输入框的那条评论，或 `undefined` 表示没有。 */
  readonly replyingTo: string | undefined
  /** The comments whose branches are open. 展开着的那几支的评论。 */
  readonly unfolded: ReadonlySet<string>
  /** Open or close one branch. 展开或收起一支。 */
  readonly toggle: (id: string) => void
  /** Open the composer under one comment. 打开某条评论下面的输入框。 */
  readonly reply: (id: string) => void
  /** Close whichever composer is open. 关闭当前打开的输入框。 */
  readonly close: () => void
}

/**
 * Whether a branch is open.
 *
 * A branch is open only when the reader opened it: the thread is closed by default,
 * so "not in the set" means closed.
 *
 * 一支是否展开。
 *
 * 只有读者亲手展开过的分支才是展开的：这条楼默认收起，因此「不在集合里」就是收起。
 *
 * @param unfolded - the branches that are open.
 * @param id - the comment whose branch is asked about.
 * @returns whether the branch is open.
 */
export function isUnfolded(unfolded: ReadonlySet<string>, id: string): boolean {
  return unfolded.has(id)
}

/**
 * The body a comment write posts.
 *
 * `targetKind: 'comment'` with `targetId` naming the parent is what makes a reply
 * a reply: the server then derives the child's level from the parent it names,
 * so the client never states a depth of its own.
 *
 * 一次评论写入提交的内容。
 *
 * `targetKind: 'comment'` 且 `targetId` 指名父评论，才是「回复」二字的意思：服务端据此从被指名的父评论推导子评论的层级，
 * 因此客户端从不自报深度。
 */
export interface CommentRequest {
  readonly targetKind: 'topic' | 'comment'
  readonly targetId: string
  readonly postId: string
  readonly content: string
}

/**
 * Project the server's thread onto the shape the components read.
 *
 * The server's own depth is kept when it is sane, and the recursion stops at the
 * cap: a malformed answer must not be able to walk the client into a stack
 * overflow.
 *
 * 把服务端那条楼投影成组件读取的形状。
 *
 * 服务端自报的层级在合理时保留，递归在上限处停下：一份畸形的答复不该把客户端带进栈溢出。
 *
 * @param comments - the comments the server sent.
 * @param depth - the level these comments sit at.
 * @returns the tree the components render.
 */
export function toReplyTree(comments: readonly ApiComment[], depth = 1): readonly ReplyItem[] {
  return comments.map(comment => toReplyItem(comment, depth))
}

/**
 * Count every comment in a tree, at every level.
 *
 * The topic page shows this number beside the body, so it has to be the number of
 * comments in the thread and not the number of roots.
 *
 * 数一棵树里的每一条评论，含每一层。
 *
 * 话题页在正文旁显示这个数，因此它必须是整条楼里的评论数，而不是根的个数。
 *
 * @param replies - the tree to count.
 * @returns the total number of comments.
 */
export function countComments(replies: readonly ReplyItem[]): number {
  return replies.reduce((total, reply) => total + 1 + countComments(reply.replies), 0)
}

/**
 * Whether another reply may be posted under a comment at this level.
 *
 * @param depth - the level the comment sits at.
 * @returns whether the reply action stays enabled.
 */
export function canReplyAt(depth: number): boolean {
  return depth < MAX_REPLY_DEPTH
}

/**
 * Build the body of a comment write.
 *
 * @param targetKind - a reply to the post, or a reply to a comment.
 * @param targetId - the post id, or the parent comment id.
 * @param postId - the post the thread belongs to.
 * @param content - what the reader wrote.
 * @returns the request body.
 */
export function commentRequest(
  targetKind: 'topic' | 'comment',
  targetId: string,
  postId: string,
  content: string,
): CommentRequest {
  return { targetKind, targetId, postId, content }
}

/**
 * Project one server comment onto the shape the components read.
 *
 * @param comment - the comment the server sent.
 * @param depth - the level it is expected to sit at.
 * @returns the comment as the thread holds it.
 */
function toReplyItem(comment: ApiComment, depth: number): ReplyItem {
  const level = clampDepth(comment.depth, depth)
  return {
    id: comment.id,
    depth: level,
    author: comment.author,
    body: comment.body,
    createdAt: comment.createdAt,
    likeCount: comment.likeCount,
    accepted: false,
    replies: level >= MAX_REPLY_DEPTH ? [] : toReplyTree(comment.replies, level + 1),
  }
}

/**
 * Keep a declared level inside the range the forum allows.
 *
 * @param declared - the level the server stated.
 * @param fallback - the level the tree says this comment sits at.
 * @returns a level between 1 and the cap.
 */
function clampDepth(declared: number, fallback: number): number {
  if (!Number.isInteger(declared) || declared < 1) return fallback
  return Math.min(declared, MAX_REPLY_DEPTH)
}
