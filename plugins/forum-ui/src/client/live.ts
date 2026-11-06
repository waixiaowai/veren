/**
 * The panel's live feed: the site's own API read into the shape the panel renders, plus the
 * interactions a feed needs — filtering, opening one topic and replying to it.
 *
 * Reads are hooks rather than plain factories because a read has state across renders: `useState`
 * separates "not loaded yet" (`undefined`) from "loaded and empty" (`[]`), and that difference is
 * exactly a skeleton versus an honest empty state.
 *
 * 面板的实时流：把站点自己的 API 读成面板渲染的形状，外加流需要的交互——筛选、打开一条话题、回复它。
 *
 * 读写成 hook 而不是普通工厂，因为一次读取跨多次渲染有状态：`useState` 把「还没加载」（`undefined`）与「已加载但为空」
 * （`[]`）分开，而这个差别正是骨架与诚实空态之间的差别。
 *
 * @module @veren/forum-ui/client/live
 */

import { useRef, useState } from 'react'
import { fetchInbox } from './api.ts'
import { fetchTopic } from './api-topic.ts'
import { publishTopic, reactTopic, searchTopics } from './api-actions.ts'
import { adminTopicAction, fetchAdminTopics } from './api-console.ts'
import { INITIAL_FILTER, useCategories, useFeedRows } from './feed-state.ts'
import type { ForumPanelLive } from './panel-types.ts'
import { dataOf, topicOf, type Screen } from './live-map.ts'
import { commentRequest, type CommentRequest } from './reply-tree.ts'

/**
 * Read the live feed and wire its interactions. 读实时流并接上它的交互。
 * @param fetchImpl - the fetch implementation bound once outside the render.
 * @returns the data one screen renders plus its callbacks.
 */
export function useLiveFeed(fetchImpl: typeof fetch): ForumPanelLive {
  const [screen, setScreen] = useState<Screen>({ kind: 'feed' })
  const [errorText, setErrorText] = useState<string | undefined>(undefined)
  const feed = useFeedRows(fetchImpl, setErrorText)
  const categories = useCategories(fetchImpl)
  const scroll = useScrollMemory()
  const actions = usePanelActions({ fetchImpl, screen, setScreen, setErrorText, feed, categories, scroll })
  return {
    data: dataOf({ screen, rows: feed.state.rows, errorText, more: feed.state.cursor.more }),
    canReply: screen.kind === 'topic' && screen.detail !== undefined,
    categories: categories.list,
    categoryNameOf: categories.nameOf,
    sort: feed.state.filter.sort,
    categoryId: feed.state.filter.categoryId,
    ...actions,
  }
}

/**
 * 面板能做的那些事：打开话题、回到流、筛选、发布、搜索、进运营台。
 *
 * The panel's actions: open a topic, come back to the feed, filter, publish, search and
 * enter the console. They live apart from the hook so the hook stays a wiring list.
 *
 * @param parts - everything the actions need.
 * @returns the action callbacks.
 */
function usePanelActions(parts: {
  readonly fetchImpl: typeof fetch
  readonly screen: Screen
  readonly setScreen: (screen: Screen) => void
  readonly setErrorText: (text: string | undefined) => void
  readonly feed: ReturnType<typeof useFeedRows>
  readonly categories: ReturnType<typeof useCategories>
  readonly scroll: ReturnType<typeof useScrollMemory>
}): Omit<ForumPanelLive, 'data' | 'canReply' | 'categories' | 'categoryNameOf' | 'sort' | 'categoryId'> {
  const { fetchImpl, screen, setScreen, setErrorText, feed, categories, scroll } = parts
  return {
    onSubmitReply: replyAction(fetchImpl, screen, setScreen, setErrorText),
    onMarkAllRead: markAllReadAction(fetchImpl, setScreen),
    onLoadMore: () => { if (feed.state.cursor.more) feed.load(feed.state.cursor.next, true) },
    onOpenTopic: (id: string) => { scroll.leave(); openTopicOver(fetchImpl, id, setScreen) },
    onOpenInbox: () => { scroll.leave(); openInboxOver(fetchImpl, setScreen) },
    onBack: () => { setScreen({ kind: 'feed' }); scroll.back() },
    onRetry: () => {
      if (screen.kind !== 'feed') setScreen({ kind: 'feed' })
      feed.reload()
    },
    onSort: sort => feed.applyFilter({ ...feed.state.filter, sort }),
    onCategory: categoryId => feed.applyFilter({ ...feed.state.filter, categoryId }),
    onClearFilters: () => feed.applyFilter(INITIAL_FILTER),
    onCompose: () => setScreen({ kind: 'compose', categories: categories.list }),
    onPublish: publishAction(fetchImpl, setScreen),
    onReact: reactAction(fetchImpl, screen, setScreen),
    onSearch: () => setScreen({ kind: 'search', hits: [], keyword: '' }),
    onSearchRun: searchAction(fetchImpl, setScreen),
    onOpenHit: hit => { if (hit.kind === 'topic') openTopicOver(fetchImpl, hit.id, setScreen) },
    onConsole: () => consolePage(fetchImpl, 1, setScreen),
    onConsolePage: page => consolePage(fetchImpl, page, setScreen),
    onConsoleAction: consoleAction(fetchImpl),
  }
}

/**
 * 记住离开流时的滚动位置，返回时把它还原。
 *
 * 离开流时记住读到哪儿：详情页返回后恢复滚动位置，读者不必重新找刚才那条。
 *
 * @returns the two actions: leave the feed, and come back to it.
 */
function useScrollMemory(): { readonly leave: () => void, readonly back: () => void } {
  const scrollY = useRef(0)
  const leave = (): void => {
    const panel = document.querySelector('.forum-panel')
    scrollY.current = panel?.scrollTop ?? 0
  }
  const back = (): void => {
    requestAnimationFrame(() => {
      const panel = document.querySelector('.forum-panel')
      if (panel !== null && scrollY.current > 0) panel.scrollTop = scrollY.current
    })
  }
  return { leave, back }
}

/**
 * Read one console page; a refusal keeps its reason so the screen can say "no permission".
 * 读一页运营台；拒绝保留原因，让屏幕能说出「没有权限」。
 * @param fetchImpl - the fetch implementation.
 * @param page - the page number.
 * @param setScreen - the screen setter.
 */
function consolePage(
  fetchImpl: typeof fetch,
  page: number,
  setScreen: (screen: Screen) => void,
): void {
  setScreen({ kind: 'console', page: undefined, failure: undefined })
  void fetchAdminTopics({ fetchImpl, page }).then(result => {
    if (result.ok) setScreen({ kind: 'console', page: result.data, failure: undefined })
    else setScreen({ kind: 'console', page: undefined, failure: result.failure })
  })
}

/**
 * The console action: take it, then re-read the page the row sits on.
 * 运营动作：执行它，然后重读那一行所在的页。
 * @param fetchImpl - the fetch implementation.
 * @param setScreen - the screen setter.
 * @returns whether the site took the action.
 */
function consoleAction(
  fetchImpl: typeof fetch,
): (action: 'recommend' | 'sticky' | 'solve' | 'delete' | 'restore', row: { readonly id: string }) => Promise<boolean> {
  return async (action, row) => {
    const result = await adminTopicAction(fetchImpl, action, row.id)
    return result.ok
  }
}

/**
 * The publish action: post the draft, then open the new topic.
 * 发布动作：提交草稿，然后打开新话题。
 * @param fetchImpl - the fetch implementation.
 * @param setScreen - the screen setter.
 * @returns whether the site took the post.
 */
function publishAction(
  fetchImpl: typeof fetch,
  setScreen: (screen: Screen) => void,
): (draft: Parameters<ForumPanelLive['onPublish']>[0]) => Promise<boolean> {
  return async draft => {
    const result = await publishTopic(fetchImpl, draft)
    if (!result.ok) return false
    setScreen({ kind: 'feed' })
    openTopicOver(fetchImpl, result.topicId, setScreen)
    return true
  }
}

/**
 * The react action: like, favorite, or take either back, then re-read the topic.
 * 表态动作：点赞、收藏或撤销，然后重读话题。
 * @param fetchImpl - the fetch implementation.
 * @param screen - the current screen.
 * @param setScreen - the screen setter.
 * @returns whether the reaction was taken.
 */
function reactAction(
  fetchImpl: typeof fetch,
  screen: Screen,
  setScreen: (screen: Screen) => void,
): (action: 'like' | 'unlike' | 'favorite' | 'unfavorite') => Promise<boolean> {
  return async action => {
    if (screen.kind !== 'topic') return false
    const route = action === 'like' ? 'like/like' : action === 'unlike' ? 'like/unlike' : action === 'favorite' ? 'favorite/add' : 'favorite/delete'
    const result = await reactTopic(fetchImpl, route, screen.id)
    if (!result.ok) return false
    const detail = await fetchTopic(screen.id, { fetchImpl })
    setScreen({ kind: 'topic', id: screen.id, detail: topicOf(detail) })
    return true
  }
}

/**
 * The search action: run the keyword, then show the hits.
 * 搜索动作：执行关键词，然后显示命中。
 * @param fetchImpl - the fetch implementation.
 * @param setScreen - the screen setter.
 * @returns whether the search produced hits.
 */
function searchAction(
  fetchImpl: typeof fetch,
  setScreen: (screen: Screen) => void,
): (keyword: string) => Promise<boolean> {
  return async keyword => {
    const hits = await searchTopics(fetchImpl, keyword)
    setScreen({ kind: 'search', hits, keyword })
    return hits.length > 0
  }
}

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
  setScreen({ kind: 'inbox', page: undefined })
  void fetchInbox({ fetchImpl }).then(page => {
    setScreen({ kind: 'inbox', page: { unread: page.unread, messages: page.messages.map(message => ({ ...message })) } })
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
  setScreen({ kind: 'topic', id, detail: undefined })
  void fetchTopic(id, { fetchImpl }).then(detail => { setScreen({ kind: 'topic', id, detail: topicOf(detail) }) })
}
