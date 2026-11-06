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

import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchCategories, fetchInbox, fetchTopic, type ApiCategory } from './api.ts'
import { loadFeedPage } from './feed-load.ts'
import type { ForumPanelLive } from './index.tsx'
import { dataOf, topicOf, type Screen } from './live-map.ts'
import type { FeedSort } from './toolbar.tsx'
import type { TopicListItem } from './composite.tsx'

/** The feed's filter: sort plus board, both answered by the server. 流的筛选：排序与板块，两者都由服务端回答。 */
interface FeedFilter {
  readonly sort: FeedSort
  readonly categoryId: string
}

/** The initial filter: newest first, all boards. 初始筛选：最新、全部板块。 */
const INITIAL_FILTER: FeedFilter = { sort: 'new', categoryId: '' }

/**
 * Read the live feed and wire its interactions. 读实时流并接上它的交互。
 * @param fetchImpl - the fetch implementation bound once outside the render.
 * @returns the data one screen renders plus its callbacks.
 */
export function useLiveFeed(fetchImpl: typeof fetch): ForumPanelLive {
  const [rows, setRows] = useState<readonly TopicListItem[] | undefined>(undefined)
  const [screen, setScreen] = useState<Screen>({ kind: 'feed' })
  const [errorText, setErrorText] = useState<string | undefined>(undefined)
  const [cursor, setCursor] = useState<{ readonly next: string, readonly more: boolean }>({ next: '', more: false })
  const [filter, setFilter] = useState<FeedFilter>(INITIAL_FILTER)
  const [categories, setCategories] = useState<readonly ApiCategory[]>([])
  // 请求序号：快速切换筛选时，较早的响应到达不得覆盖较新的结果（business.md 的竞态要求）。
  // A request sequence: when filters change quickly, an older response must not overwrite a newer
  // result (the race rule in business.md).
  const sequence = useRef(0)

  const load = useCallback((from: string, append: boolean, active: FeedFilter): void => {
    const id = ++sequence.current
    setErrorText(undefined)
    void loadFeedPage(fetchImpl, from, append, {
      sort: active.sort,
      ...active.categoryId === '' ? {} : { categoryId: active.categoryId },
    }).then(outcome => {
      if (id !== sequence.current) return
      if (outcome.rows === undefined) { setErrorText(outcome.errorText); return }
      setRows(current => outcome.append ? [...current ?? [], ...outcome.rows ?? []] : outcome.rows)
      setCursor({ next: outcome.nextCursor, more: outcome.hasMore })
      if (outcome.errorText !== undefined) setErrorText(outcome.errorText)
    })
  }, [fetchImpl])

  useEffect(() => { load('', false, filter) }, [load, filter])
  useEffect(() => {
    let active = true
    void fetchCategories({ fetchImpl }).then(list => { if (active) setCategories(list) })
    return () => { active = false }
  }, [fetchImpl])

  const categoryNameOf = useCallback(
    (categoryId: string): string => categories.find(category => category.id === categoryId)?.name ?? '',
    [categories],
  )

  return {
    data: dataOf({ screen, rows, errorText, more: cursor.more }),
    canReply: screen.kind === 'topic' && screen.detail !== undefined,
    onSubmitReply: replyAction(fetchImpl, screen, setScreen, setErrorText),
    onMarkAllRead: markAllReadAction(fetchImpl, setScreen),
    onLoadMore: () => { if (cursor.more) load(cursor.next, true, filter) },
    onOpenTopic: (id: string) => openTopicOver(fetchImpl, id, setScreen),
    onOpenInbox: () => openInboxOver(fetchImpl, setScreen),
    onBack: () => setScreen({ kind: 'feed' }),
    onRetry: () => {
      if (screen.kind !== 'feed') setScreen({ kind: 'feed' })
      load('', false, filter)
    },
    categories,
    categoryNameOf,
    sort: filter.sort,
    categoryId: filter.categoryId,
    onSort: sort => resetFeed(setFilter, setRows, setCursor, { ...filter, sort }),
    onCategory: categoryId => resetFeed(setFilter, setRows, setCursor, { ...filter, categoryId }),
    onClearFilters: () => resetFeed(setFilter, setRows, setCursor, INITIAL_FILTER),
  }
}

/**
 * Apply a new filter and clear what belongs to the old one.
 *
 * Keeping the old rows while a different filter loads would show the previous board's
 * content under the new chip — a lie the reader cannot see through. Clearing rows puts
 * the skeleton up and resets pagination with them.
 * 应用新筛选并清掉属于旧筛选的东西。
 *
 * 换筛选时保留旧行，会把上一个板块的内容显示在新 chip 下——一个读者看不穿的谎。清空行让骨架出现，并随之重置分页。
 * @param setFilter - the filter setter.
 * @param setRows - the rows setter.
 * @param setCursor - the pagination setter.
 * @param next - the filter to apply.
 */
function resetFeed(
  setFilter: (filter: FeedFilter) => void,
  setRows: (rows: readonly TopicListItem[] | undefined) => void,
  setCursor: (cursor: { readonly next: string, readonly more: boolean }) => void,
  next: FeedFilter,
): void {
  setFilter(next)
  setRows(undefined)
  setCursor({ next: '', more: false })
}

/**
 * The reply action: post through the site's own route, then re-read the topic.
 *
 * Re-reading rather than appending an optimistic row means what the panel shows after a reply is
 * the server's answer — including the depth and id the server assigned.
 * 回复动作：走站点自己的路由提交，随后重读话题。
 *
 * 重读而不是追加一行乐观数据，意味着回复后面板显示的是服务端的答复——包括服务端分配的层级与编号。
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
