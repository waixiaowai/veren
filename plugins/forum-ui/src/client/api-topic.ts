/**
 * The topic's own read: one topic together with the whole thread under it.
 *
 * The thread comes back as a nested tree — every comment carries its direct
 * children — because the panel renders a reply tree and a flat list of comments
 * would make it rebuild the hierarchy the server already knows.
 *
 * 话题自己的读取：一条话题，以及它下面整条楼。
 *
 * 这条楼以嵌套的树答回来——每条评论带着自己的直接子回复——因为面板渲染的是回复树，而一份扁平的评论列表会让它重建服务端
 * 已经知道的层级。
 *
 * @module @veren/forum-ui/client/api-topic
 */

import { API_PREFIX, readJson, type ApiTopicRow } from './api.ts'

/**
 * One comment as the API returns it, with its direct children.
 *
 * `depth` counts from 1 for a comment that answers the post and 2 for one that
 * answers another comment; the forum's own cap decides how deep it may go.
 *
 * API 返回的一条评论，带着它的直接子回复。
 *
 * `depth` 从 1 数起：回答帖子的是 1，回答另一条评论的是 2；能有多深由论坛自己的上限决定。
 */
export interface ApiComment {
  readonly id: string
  readonly depth: number
  readonly author: string
  readonly body: string
  readonly createdAt: number
  readonly likeCount: number
  /** The direct children, oldest first; empty on a leaf. 直接子回复，最早在前；叶子为空。 */
  readonly replies: readonly ApiComment[]
}

/** One topic with its whole reply tree. 一个话题及其完整回复树。 */
export interface ApiTopicDetail {
  readonly topic: ApiTopicRow
  readonly body: string
  readonly hideContent: string
  readonly comments: readonly ApiComment[]
}

/**
 * Read one topic with the thread under it.
 *
 * @param id - the topic id.
 * @param options - the fetch implementation and an abort signal.
 * @returns the detail, or `undefined` when it does not exist.
 */
export async function fetchTopic(id: string, options: {
  readonly fetchImpl: typeof fetch
  readonly signal?: AbortSignal
}): Promise<ApiTopicDetail | undefined> {
  // 服务端用 `null` 表示「没有这个资源」，而本模块对外只承认一种「不存在」：`undefined`。
  // 统一在一处，调用方就不必同时处理两种空值——那正是漏判的来源。
  // The server answers `null` for "no such resource", while this module admits only one
  // absence: `undefined`. Normalising here means no caller handles both, which is
  // exactly where a missed check comes from.
  const detail = await readJson<ApiTopicDetail | null>(options, `${API_PREFIX}/topic/${encodeURIComponent(id)}`)
  return detail ?? undefined
}
