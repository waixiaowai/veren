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
import { fetchTopic } from './api-topic.ts'
import { publishTopic, reactTopic, searchTopics, uploadAttachment } from './api-actions.ts'
import { adminTopicAction, fetchAdminTopics } from './api-console.ts'
import { fetchFavorites, fetchProfile } from './api-member.ts'
import { INITIAL_FILTER, useCategories, useFeedRows } from './feed-state.ts'
import type { ForumPanelLive } from './panel-types.ts'
import { dataOf, topicOf, type Screen } from './live-map.ts'
import { markAllReadAction, openInboxOver, replyAction } from './live-reply.ts'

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
    onProfile: memberId => memberScreen(fetchImpl, memberId, setScreen),
    onFavorites: () => favoritesScreen(fetchImpl, setScreen),
  }
}

/**
 * Read one member's profile, or carry the refusal to the screen.
 * 读一位成员的资料，或把拒绝带到屏幕上。
 * @param fetchImpl - the fetch implementation.
 * @param memberId - the member.
 * @param setScreen - the screen setter.
 */
function memberScreen(
  fetchImpl: typeof fetch,
  memberId: string,
  setScreen: (screen: Screen) => void,
): void {
  setScreen({ kind: 'profile', profile: undefined, failure: undefined })
  void fetchProfile({ fetchImpl, memberId }).then(result => {
    if (result.ok) setScreen({ kind: 'profile', profile: result.data, failure: undefined })
    else setScreen({ kind: 'profile', profile: undefined, failure: result.failure })
  })
}

/**
 * Read the caller's favourites, or carry the refusal to the screen.
 * 读调用方的收藏，或把拒绝带到屏幕上。
 * @param fetchImpl - the fetch implementation.
 * @param setScreen - the screen setter.
 */
function favoritesScreen(
  fetchImpl: typeof fetch,
  setScreen: (screen: Screen) => void,
): void {
  setScreen({ kind: 'favorites', items: undefined, failure: undefined })
  void fetchFavorites({ fetchImpl }).then(result => {
    if (result.ok) setScreen({ kind: 'favorites', items: result.data, failure: undefined })
    else setScreen({ kind: 'favorites', items: undefined, failure: result.failure })
  })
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
    // 附件先上传：发布请求只带编号，因此每个选中的文件都要在发布前拿到站点给的 id。
    // Upload the attachments first: the publish request carries ids only, so every chosen
    // file needs the site's id before the post goes out.
    const attachmentIds: string[] = []
    for (const file of draft.attachments ?? []) {
      const uploaded = await uploadAttachment(fetchImpl, file)
      if (!uploaded.ok) return false
      attachmentIds.push(uploaded.attachmentId)
    }
    const result = await publishTopic(fetchImpl, { ...draft, attachmentIds })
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
 * Open one topic: read it, then switch the panel to that screen.
 * 打开一条话题：读它，然后把面板切到那一屏。
 * @param fetchImpl - the fetch implementation.
 * @param id - the topic id.
 * @param setScreen - the screen setter.
 */
export function openTopicOver(fetchImpl: typeof fetch, id: string, setScreen: (screen: Screen) => void): void {
  setScreen({ kind: 'topic', id, detail: undefined })
  void fetchTopic(id, { fetchImpl }).then(detail => { setScreen({ kind: 'topic', id, detail: topicOf(detail) }) })
}
