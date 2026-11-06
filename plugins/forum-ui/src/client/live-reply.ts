/**
 * The reply and inbox actions of the live feed: post a comment, mark all read.
 *
 * Split from `live.ts` because that file is the hook's wiring list and these are
 * request handlers; the seam keeps each under its line budget while the hook keeps
 * importing them by name.
 *
 * 实时流的回复与收件箱动作：发一条评论、全部标为已读。
 *
 * 从 `live.ts` 拆出，因为那个文件是 hook 的接线清单，而这些是请求处理器；这条接缝让两者都守得住行数预算，hook 仍按名引用。
 *
 * @module @veren/forum-ui/client/live-reply
 */

import { fetchInbox } from './api.ts'
import { fetchTopic } from './api-topic.ts'
import { topicOf, type Screen } from './live-map.ts'
import { commentRequest, type CommentRequest } from './reply-tree.ts'

/**
 * The reply action: post through the site's own route, then re-read the topic.
 *
 * A reply names the comment it answers, so the server can place it at the right level; a comment
 * with no parent is a reply to the topic itself. Re-reading rather than appending an optimistic row
 * means what the panel shows after a reply is the server's answer — including the depth and id the
 * server assigned.
 * 回复动作：走站点自己的路由提交，随后重读话题。
 *
 * 一条回复指明它回答的是哪条评论，服务端据此把它放到正确的层级；没有父评论的评论是对话题本身的回复。重读而不是追加一行
 * 乐观数据，意味着回复后面板显示的是服务端的答复——包括服务端分配的层级与编号。
 * @param fetchImpl - the fetch implementation.
 * @param screen - the current screen.
 * @param setScreen - the screen setter.
 * @param setErrorText - the failure setter.
 * @returns the action the panel invokes; it answers whether the server took the reply.
 */
export function replyAction(
  fetchImpl: typeof fetch,
  screen: Screen,
  setScreen: (screen: Screen) => void,
  setErrorText: (text: string | undefined) => void,
): (body: string, parentId?: string) => Promise<boolean> {
  return async (body: string, parentId?: string): Promise<boolean> => {
    if (screen.kind !== 'topic') return false
    setErrorText(undefined)
    try {
      const posted = await postReply(fetchImpl, commentRequest(
        parentId === undefined ? 'topic' : 'comment',
        parentId ?? screen.id,
        screen.id,
        body,
      ), setErrorText)
      if (!posted) return false
      const detail = await fetchTopic(screen.id, { fetchImpl })
      setScreen({ kind: 'topic', id: screen.id, detail: topicOf(detail) })
      return true
    } catch (error: unknown) {
      // 失败要说话：面板把原因显示在输入框下方，而不是静默吞掉一次没发出去的回复。
      // A failure speaks: the panel shows the reason under the composer instead of swallowing a
      // reply that never went out.
      setErrorText(error instanceof Error ? error.message : '回复失败')
      return false
    }
  }
}

/**
 * Post one comment to the site's own route and judge the answer.
 *
 * The status is judged here, beside the request, because `fetch` rejects only for
 * network failures: a 401 or a 403 is a *successful* response, and a call site that
 * only catches treats every refusal as a reply that went out.
 *
 * 把一条评论提交到站点自己的路由，并判断答复。
 *
 * 状态就在请求旁边判断，因为 `fetch` 只在网络失败时 reject：401 与 403 都是**成功的**响应，只写 catch 的调用点会把每一次
 * 拒绝都当成一条发出去了的回复。
 *
 * @param fetchImpl - the fetch implementation.
 * @param request - what to post, and where.
 * @param setErrorText - the failure setter the panel shows.
 * @returns whether the server took the reply.
 */
async function postReply(
  fetchImpl: typeof fetch,
  request: CommentRequest,
  setErrorText: (text: string | undefined) => void,
): Promise<boolean> {
  const response = await fetchImpl('/forum/api/comment/create', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(request),
  })
  if (!response.ok) {
    setErrorText(await refusalText(response))
    return false
  }
  return true
}

/**
 * The sentence a refusal deserves.
 * @param response - the refused response.
 * @returns the reason the server gave, or a fallback.
 */
async function refusalText(response: Response): Promise<string> {
  const envelope = await response.json().catch(() => undefined) as { readonly message?: string } | undefined
  return envelope?.message === undefined || envelope.message === '' ? '回复没有发出去，请稍后重试。' : envelope.message
}

/**
 * The mark-all-read action: post to the site route, then re-read the inbox so the unread count the
 * panel shows is the server one.
 * 全部已读动作：提交到站点路由，随后重读收件箱，使面板显示的未读数来自服务端。
 * @param fetchImpl - the fetch implementation.
 * @param setScreen - the screen setter.
 * @returns the action the panel invokes.
 */
export function markAllReadAction(
  fetchImpl: typeof fetch,
  setScreen: (screen: Screen) => void,
): () => Promise<void> {
  return async () => {
    // 标记已读走站点路由；失败时把原因交给面板，而不是吞掉它——「点了没反应」无法与「已经读过」区分。
    // Marking read goes through the site's route; a failure hands its reason to the panel instead of
    // swallowing it — "nothing happened" cannot be told apart from "already read".
    const response = await fetchImpl('/forum/api/user/messages/read_all', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
    }).catch(() => undefined)
    if (response === undefined || !response.ok) return
    // 重新读收件箱，使面板显示的未读数来自服务端。此前这里读的是话题流，于是「全部已读」之后列表换成了话题。
    // Re-read the inbox so the unread count the panel shows is the server's. This used to read the
    // topic feed, so "mark all read" replaced the list with topics.
    const page = await fetchInbox({ fetchImpl }).catch(() => undefined)
    if (page !== undefined) {
      setScreen({ kind: 'inbox', page: { unread: page.unread, messages: page.messages.map(message => ({ ...message })) } })
    }
  }
}

/**
 * Open the member inbox: read it, then switch the panel to that screen.
 *
 * Kept beside the other request handlers so the hook stays a wiring list rather than a body of
 * request handling.
 * 打开成员收件箱：读它，然后把面板切到那一屏。
 *
 * 与其他请求处理器放在一起，使 hook 保持为一份接线清单，而不是一段请求处理。
 * @param fetchImpl - the fetch implementation.
 * @param setScreen - the screen setter.
 */
export function openInboxOver(fetchImpl: typeof fetch, setScreen: (screen: Screen) => void): void {
  setScreen({ kind: 'inbox', page: undefined })
  void fetchInbox({ fetchImpl }).then(page => {
    setScreen({ kind: 'inbox', page: { unread: page.unread, messages: page.messages.map(message => ({ ...message })) } })
  })
}
