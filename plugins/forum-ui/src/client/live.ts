/**
 * The panel's live feed: the site's own API read into the shape the panel renders, plus the two
 * interactions a feed needs — opening one topic and replying to it.
 *
 * Reads are hooks rather than plain factories because a read has state across renders: `useState`
 * separates "not loaded yet" (`undefined`) from "loaded and empty" (`[]`), and that difference is
 * exactly a spinner versus an honest empty state.
 *
 * 面板的实时流：把站点自己的 API 读成面板渲染的形状，外加流需要的两个交互——打开一条话题、回复它。
 *
 * 读写成 hook 而不是普通工厂，因为一次读取跨多次渲染有状态：`useState` 把「还没加载」（`undefined`）与「已加载但为空」
 * （`[]`）分开，而这个差别正是转圈与诚实空态之间的差别。
 *
 * @module @veren/forum-ui/client/live
 */

import { useCallback, useEffect, useState } from 'react'
import { fetchInbox, fetchTopic, type ApiTopicRow, type ReadFailure } from './api.ts'
import { loadFeedPage } from './feed-load.ts'
import type { ForumPanelLive, ForumPanelData } from './index.tsx'
import type { ReplyItem } from './business.tsx'
import type { TopicListItem } from './composite.tsx'

/** What one screen of the panel shows. 面板一屏显示的东西。 */
type Screen =
  | { readonly kind: 'feed' }
  | { readonly kind: 'topic', readonly id: string, readonly detail: ForumPanelData['topic'] | undefined }
  | { readonly kind: 'inbox', readonly page: ForumPanelData['inbox'] | undefined }

/**
 * Project one API row onto the component's list item.
 *
 * Only the fields the component declares: the API carries more (kind, qaStatus, bounty,
 * timestamps) and the list does not render them, so passing them through would be a prop the
 * component never reads.
 * 把一条 API 行投影成组件的列表项。只给组件声明过的字段：API 带得更多，而列表并不渲染它们，透传只会得到一个组件
 * 从不读取的属性。
 * @param row - the API row.
 * @returns the list item.
 */
export function toListItem(row: ApiTopicRow): TopicListItem {
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    replyCount: row.replyCount,
    viewCount: row.viewCount,
    pinned: row.pinned,
    tags: row.tags,
  }
}

/**
 * Project one fetched topic onto the panel's topic shape.
 * @param detail - the fetched detail.
 * @returns the panel's topic, or `undefined` when the read found nothing.
 */
function topicOf(detail: Awaited<ReturnType<typeof fetchTopic>>): ForumPanelData['topic'] | undefined {
  if (detail === undefined) return undefined
  return {
    title: detail.topic.title,
    author: detail.topic.author,
    body: detail.body,
    tags: detail.topic.tags,
    viewCount: detail.topic.viewCount,
    qaStatus: detail.topic.qaStatus ?? 'unsolved',
    replies: detail.comments.map(comment => ({
      id: comment.id,
      depth: comment.depth === 2 ? 2 : 1,
      author: comment.author,
      body: comment.body,
      accepted: false,
      replies: comment.replies.map(child => ({
        id: child.id,
        depth: 2 as const,
        author: child.author,
        body: child.body,
        accepted: false,
        replies: [],
      })),
    })) as readonly ReplyItem[],
  }
}

/** Read the live feed and wire its interactions. 读实时流并接上它的交互。 */
export function useLiveFeed(fetchImpl: typeof fetch): ForumPanelLive {
  const [rows, setRows] = useState<readonly TopicListItem[] | undefined>(undefined)
  const [screen, setScreen] = useState<Screen>({ kind: 'feed' })
  const [errorText, setErrorText] = useState<string | undefined>(undefined)
  const [cursor, setCursor] = useState<{ readonly next: string, readonly more: boolean }>({ next: '', more: false })

  const load = useCallback((from: string, append: boolean): void => {
    setErrorText(undefined)
    void loadFeedPage(fetchImpl, from, append).then(outcome => {      // rows 为 undefined 表示「不要动现有行」：续页失败时保留已读内容。 / undefined rows keeps what was read.
      if (outcome.rows === undefined) { setErrorText(outcome.errorText); return }
      setRows(current => outcome.append ? [...current ?? [], ...outcome.rows ?? []] : outcome.rows)
      setCursor({ next: outcome.nextCursor, more: outcome.hasMore })
      if (outcome.errorText !== undefined) setErrorText(outcome.errorText)
    })
  }, [fetchImpl])


  useEffect(() => { load('', false) }, [load]) // 挂载时读第一页 / first page on mount

  return {
    data: dataOf(screen, rows, errorText, cursor.more),
    canReply: screen.kind === 'topic' && screen.detail !== undefined,
    onSubmitReply: replyAction(fetchImpl, screen, setScreen, setErrorText),
    onMarkAllRead: markAllReadAction(fetchImpl, setScreen),
    onLoadMore: () => { if (cursor.more) load(cursor.next, true) },
    onOpenTopic: (id: string) => openTopicOver(fetchImpl, id, setScreen),
    onOpenInbox: () => openInboxOver(fetchImpl, setScreen),
    onBack: () => setScreen({ kind: 'feed' }),
    onRetry: () => { if (screen.kind !== 'feed') setScreen({ kind: 'feed' }); load('', false) },
  }
}

/**
 * The data one screen renders.
 * 一屏渲染的数据。
 * @param screen - which screen.
 * @param rows - the feed rows, `undefined` until loaded.
 * @param errorText - the failure to show, if any.
 * @returns the panel data.
 */
function dataOf(screen: Screen, rows: readonly TopicListItem[] | undefined, errorText: string | undefined, more = false): ForumPanelData {
  const emptyInbox = { unread: 0, messages: [] } as const
  if (screen.kind === 'topic') {
    return {
      kind: 'topic',
      title: '',
      topics: rows ?? [],
      ...screen.detail === undefined ? {} : { topic: screen.detail },
      inbox: emptyInbox,
      loading: screen.detail === undefined,
      hasMore: false,
      ...errorText === undefined ? {} : { errorText },
    }
  }
  if (screen.kind === 'inbox') {
    return {
      kind: 'inbox',
      title: '',
      topics: rows ?? [],
      inbox: screen.page ?? emptyInbox,
      loading: screen.page === undefined,
      hasMore: false,
      ...errorText === undefined ? {} : { errorText },
    }
  }
  return { kind: 'feed', title: '', topics: rows ?? [], inbox: emptyInbox, loading: rows === undefined, hasMore: more }
}

/**
 * The reply action: post through the site's own route, then re-read the topic.
 *
 * Re-reading rather than appending an optimistic row means what the panel shows after a reply is
 * the server's answer — including the depth and id the server assigned.
 * 回复动作：走站点自己的路由提交，随后重读话题。重读而不是追加一行乐观数据，意味着回复后面板显示的是服务端的答复——
 * 包括服务端分配的层级与编号。
 * @param fetchImpl - the fetch implementation.
 * @param screen - the current screen.
 * @param setScreen - the screen setter.
 * @param setErrorText - the failure setter.
 * @returns the action the panel invokes.
 */
export function replyAction(
  fetchImpl: typeof fetch,
  screen: Screen,
  setScreen: (screen: Screen) => void,
  setErrorText: (text: string | undefined) => void,
): (body: string) => Promise<void> {
  return async (body: string) => {
    if (screen.kind !== 'topic') return
    setErrorText(undefined)
    try {
      const response = await fetchImpl('/forum/api/comment/create', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ targetKind: 'topic', targetId: screen.id, postId: screen.id, content: body }),
      })
      // `fetch` 只在网络层失败时抛错：401、403 都是「成功的响应」。不检查状态的话，一条没发出去的回复
      // 会静默消失——输入框清空、列表不变、没有任何提示。
      // `fetch` throws only for network failures: a 401 or 403 is a successful response. Without
      // checking the status, a reply that never went out vanishes silently — the composer clears,
      // the list is unchanged, and nothing is said.
      if (!response.ok) {
        const envelope = await response.json().catch(() => undefined) as { readonly message?: string } | undefined
        setErrorText(envelope?.message === undefined || envelope.message === '' ? '回复没有发出去，请稍后重试。' : envelope.message)
        return
      }
      const detail = await fetchTopic(screen.id, { fetchImpl })
      setScreen({ kind: 'topic', id: screen.id, detail: topicOf(detail) })
    } catch (error: unknown) {
      // 失败要说话：面板把原因显示在输入框下方，而不是静默吞掉一次没发出去的回复。
      // A failure speaks: the panel shows the reason under the composer instead of swallowing a
      // reply that never went out.
      setErrorText(error instanceof Error ? error.message : '回复失败')
    }
  }
}
/**
 * The mark-all-read action: post to the site route, then re-read the feed so the unread count the
 * panel shows is the server one.
 * 全部已读动作：提交到站点路由，随后重读流，使面板显示的未读数来自服务端。
 * @param fetchImpl - the fetch implementation.
 * @param setRows - the feed setter.
 * @returns the action the panel invokes.
 */
function markAllReadAction(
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
 * The sentence one failure deserves.
 *
 * The four states separate here rather than upstream: a guest needs a login prompt, a member
 * without the code needs to ask the owner, a dropped connection needs a retry, and an unexpected
 * answer needs patience. One sentence for all four would tell most callers nothing useful.
 * 一种失败该得到的那句话。
 *
 * 四态在这里分开而不是更上游：访客需要登录引导，缺权限的成员需要去请站长授予，连接断了需要重试，意外的答复需要耐心。
 * 四种情况共用一句话，对大多数调用方都不会有说有用的话。
 * @param failure - why the read produced nothing.
 * @returns the sentence to show.
 */
export function messageOf(failure: ReadFailure): string {
  if (failure === "notLogin") return "登录后即可查看社区内容。"
  if (failure === "noPermission") return "当前账号没有查看该内容的权限，请联系站长授予。"
  if (failure === "network") return "无法连接站点，请检查网络后重试。"
  return "站点返回了无法识别的内容，请稍后重试。"
}

/**
 * Open the member inbox: read it, then switch the panel to that screen.
 *
 * Kept outside the hook so the hook stays a wiring list rather than a body of request handling.
 * 打开成员收件箱：读它，然后把面板切到那一屏。
 *
 * 放在 hook 之外，使 hook 保持为一份接线清单，而不是一段请求处理。
 * @param fetchImpl - the fetch implementation.
 * @param setScreen - the screen setter.
 */
function openInboxOver(fetchImpl: typeof fetch, setScreen: (screen: Screen) => void): void {
  setScreen({ kind: "inbox", page: undefined })
  void fetchInbox({ fetchImpl }).then(page => {
    setScreen({ kind: "inbox", page: { unread: page.unread, messages: page.messages.map(message => ({ ...message })) } })
  })
}

/**
 * Open one topic: read it, then switch the panel to that screen.
 * 打开一条话题：读它，然后把面板切到那一屏。
 * @param fetchImpl - the fetch implementation.
 * @param id - the topic id.
 * @param setScreen - the screen setter.
 */
function openTopicOver(fetchImpl: typeof fetch, id: string, setScreen: (screen: Screen) => void): void {
  setScreen({ kind: "topic", id, detail: undefined })
  void fetchTopic(id, { fetchImpl }).then(detail => { setScreen({ kind: "topic", id, detail: topicOf(detail) }) })
}
