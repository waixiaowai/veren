/**
 * The panel's data mapping: API rows projected onto the shapes the components declare.
 *
 * Kept apart from the hook so the hook stays a wiring list and the projection stays a
 * pure function that a test can call without React. Only fields a component reads are
 * carried across: passing the whole row through would hand components props they
 * never use and make the contract impossible to see.
 *
 * 面板的数据映射：把 API 行投影成组件声明的形状。
 *
 * 与 hook 分开，使 hook 保持接线清单、投影保持为不依赖 React 的纯函数。只搬组件读取的字段：整行透传会把组件从不使用的属性
 * 塞进去，也让契约变得不可见。
 *
 * @module @veren/forum-ui/client/live-map
 */

import type { ApiCategory, ApiTopicRow, ReadFailure } from './api.ts'
import type { ApiTopicDetail } from './api-topic.ts'
import type { SearchHitView } from './api-actions.ts'
import type { AdminTopicRow, ConsolePage } from './api-console.ts'
import type { FavoriteItem, MemberProfile } from './api-member.ts'
import type { ForumPanelData } from './panel-types.ts'
import { toReplyTree } from './reply-tree.ts'
import type { TopicListItem } from './composite.tsx'

/**
 * Project one API row onto the card's list item.
 * @param row - the API row.
 * @returns the list item.
 */
export function toListItem(row: ApiTopicRow): TopicListItem {
  return {
    id: row.id,
    title: row.title,
    snippet: row.snippet ?? '',
    author: row.author,
    kind: row.kind,
    categoryId: row.categoryId,
    replyCount: row.replyCount,
    viewCount: row.viewCount,
    likeCount: row.likeCount,
    createdAt: row.createdAt,
    pinned: row.pinned,
    recommended: row.recommended,
    qaStatus: row.qaStatus,
    bounty: row.bounty,
    tags: row.tags,
  }
}

/**
 * Project one fetched topic onto the panel's detail shape.
 *
 * The thread arrives as a tree and leaves as a tree: the projection only fixes
 * what the server did not state — a topic's answer state, and the level each
 * comment sits at.
 *
 * 把读到的投影成面板的详情形状。
 *
 * 这条楼以树进来，也以树出去：投影只补上服务端没有说明的部分——话题的问答状态，以及每条评论所在的层级。
 * @param detail - the fetched detail.
 * @returns the panel's topic, or `undefined` when the read found nothing.
 */
export function topicOf(detail: ApiTopicDetail | undefined): ForumPanelData['topic'] | undefined {
  if (detail === undefined) return undefined
  return {
    title: detail.topic.title,
    author: detail.topic.author,
    body: detail.body,
    tags: detail.topic.tags,
    viewCount: detail.topic.viewCount,
    likeCount: detail.topic.likeCount,
    kind: detail.topic.kind,
    categoryId: detail.topic.categoryId,
    createdAt: detail.topic.createdAt,
    qaStatus: detail.topic.qaStatus ?? 'unsolved',
    bounty: detail.topic.bounty,
    replies: toReplyTree(detail.comments),
  }
}

/** The board tree answered by the category route. 分类路由答复的板块树。 */
export type CategoryTree = readonly ApiCategory[]

/** The one screen the panel renders. 面板渲染的那一屏。 */
export type Screen =
  | { readonly kind: 'feed' }
  | { readonly kind: 'topic', readonly id: string, readonly detail: ForumPanelData['topic'] | undefined }
  | { readonly kind: 'inbox', readonly page: ForumPanelData['inbox'] | undefined }
  | { readonly kind: 'search', readonly hits: readonly SearchHitView[], readonly keyword: string }
  | { readonly kind: 'compose', readonly categories: readonly ApiCategory[] }
  | { readonly kind: 'console', readonly page: ConsolePage<AdminTopicRow> | undefined, readonly failure: ConsoleFailure | undefined }
  | { readonly kind: 'profile', readonly profile: MemberProfile | undefined, readonly failure: ConsoleFailure | undefined }
  | { readonly kind: 'favorites', readonly items: readonly FavoriteItem[] | undefined, readonly failure: ConsoleFailure | undefined }

/** Why the console shows nothing. 运营台为什么没有内容。 */
export type ConsoleFailure = 'notLogin' | 'noPermission' | 'network' | 'unexpected'

/** The one screen the panel renders and the facts every page needs. 面板渲染的那一屏以及每个页面都需要的事实。 */
export interface ScreenData {
  readonly screen: Screen
  readonly rows: readonly TopicListItem[] | undefined
  readonly errorText: string | undefined
  readonly more: boolean
}

/**
 * Project the hook's state onto the data a page renders.
 * @param state - the loaded screen, rows, failure and whether more exists.
 * @returns the panel data.
 */
export function dataOf(state: ScreenData): ForumPanelData {
  const emptyInbox = { unread: 0, messages: [] } as const
  const rows = state.rows ?? []
  const failure = state.errorText === undefined ? {} : { errorText: state.errorText }
  if (state.screen.kind === 'topic') {
    return {
      kind: 'topic', title: '', topics: rows, inbox: emptyInbox,
      loading: state.screen.detail === undefined, hasMore: false,
      ...state.screen.detail === undefined ? {} : { topic: state.screen.detail },
      ...failure,
    }
  }
  if (state.screen.kind === 'inbox') {
    return {
      kind: 'inbox', title: '', topics: rows, inbox: state.screen.page ?? emptyInbox,
      loading: state.screen.page === undefined, hasMore: false, ...failure,
    }
  }
  return otherScreenOf(state, rows, emptyInbox)
}

/**
 * The screens that carry no failure text and no loaded payload of their own.
 *
 * The search, compose, console, profile and favourites screens each answer one
 * question, so their projections are one line each — but five one-liners in a row
 * is a function that no longer fits on a page.
 *
 * 那些既不带失败文本、也不带自己那份已载入内容的屏。
 *
 * 搜索、发布、运营台、资料与收藏这五屏各自回答一个问题，因此它们的投影各是一行——但五行排在一起就是个放不下页面的函数。
 *
 * @param state - the loaded screen, rows, failure and whether more exists.
 * @param rows - the rows the feed holds.
 * @param emptyInbox - the inbox every screen carries.
 * @returns the panel data.
 */
function otherScreenOf(
  state: ScreenData,
  rows: readonly TopicListItem[],
  emptyInbox: { readonly unread: number, readonly messages: readonly [] },
): ForumPanelData {
  if (state.screen.kind === 'search') {
    return { kind: 'search', title: '', topics: rows, inbox: emptyInbox, loading: false, hasMore: false, hits: state.screen.hits }
  }
  if (state.screen.kind === 'compose') {
    return { kind: 'compose', title: '', topics: rows, inbox: emptyInbox, loading: false, hasMore: false }
  }
  if (state.screen.kind === 'console') {
    return { kind: 'console', title: '', topics: rows, inbox: emptyInbox, loading: state.screen.page === undefined, hasMore: false }
  }
  if (state.screen.kind === 'profile') {
    return {
      kind: 'profile', title: '', topics: rows, inbox: emptyInbox,
      loading: state.screen.profile === undefined, hasMore: false,
      ...state.screen.profile === undefined ? {} : { profile: state.screen.profile },
    }
  }
  if (state.screen.kind === 'favorites') {
    return {
      kind: 'favorites', title: '', topics: rows, inbox: emptyInbox,
      loading: state.screen.items === undefined, hasMore: false,
      ...state.screen.items === undefined ? {} : { favoriteItems: state.screen.items },
    }
  }
  return { kind: 'feed', title: '', topics: rows, inbox: emptyInbox, loading: state.rows === undefined, hasMore: state.more }
}

/**
 * The sentence one failure deserves.
 *
 * The four states separate here rather than upstream: a guest needs a login prompt, a
 * member without the code needs to ask the owner, a dropped connection needs a retry,
 * and an unexpected answer needs patience. One sentence for all four would tell most
 * callers nothing useful.
 * 一种失败该得到的那句话。
 *
 * 四态在这里分开而不是更上游：访客需要登录引导，缺权限的成员需要去请站长授予，连接断了需要重试，意外的答复需要耐心。
 * 四种情况共用一句话，对大多数调用方都不会有说有用的话。
 * @param failure - why the read produced nothing.
 * @returns the sentence to show.
 */
export function messageOf(failure: ReadFailure): string {
  if (failure === 'notLogin') return '登录后即可查看社区内容。'
  if (failure === 'noPermission') return '当前账号没有查看该内容的权限，请联系站长授予。'
  if (failure === 'network') return '无法连接站点，请检查网络后重试。'
  return '站点返回了无法识别的内容，请稍后重试。'
}
