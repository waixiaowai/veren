/**
 * The feed page's parts: its heading, its toolbar, its list and its empty state.
 *
 * They live apart from the page itself so that the page stays a page: assembly and
 * nothing else. The page owns the route's parameters, these own the parts of what
 * the reader sees.
 *
 * 流页的零件：页头、工具栏、列表与空态。
 *
 * 它们与页面本身分开住，好让页面仍然是页面：只做组装，别的都不管。页面拥有路由的参数，这些拥有读者看到的那些部分。
 *
 * @module @veren/forum-ui/client/page-feed
 */

import type { ReactNode } from 'react'
import { Button } from './basic.tsx'
import type { ForumKey } from './locales.ts'
import { TopicList } from './composite.tsx'
import { Icon, type IconName } from './icons.tsx'
import { CategoryChips, FeedTabs, type FeedSort } from './toolbar.tsx'
import type { ApiCategory } from './api.ts'
import type { FeedPageProps } from './pages.tsx'

/** What an empty list says: what the area is for, and what to do next. 空列表说的话。 */
export interface EmptyStateText {
  readonly title: string
  readonly body: string
  readonly action?: ReactNode
}

/**
 * The page's title, its one-line description and the way into the inbox.
 * 页面标题、那一句说明，以及通往收件箱的入口。
 * @param props - the title, the translator and the inbox action.
 * @returns the element tree.
 */
export function FeedHeading(props: {
  readonly title: string
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly onOpenInbox?: (() => void) | undefined
  readonly onCompose?: (() => void) | undefined
  readonly onSearch?: (() => void) | undefined
  readonly onConsole?: (() => void) | undefined
  readonly onFavorites?: (() => void) | undefined
}) {
  return (
    <div className="forum-feed-head">
      <div className="forum-feed-heading">
        <h1 className="forum-page-title">{props.title}</h1>
        <p className="forum-page-subtitle">{props.t?.('feedSubtitle') ?? '社区最新话题，点开任意一条即可阅读与回复。'}</p>
      </div>
      <FeedActions {...props} />
    </div>
  )
}

/**
 * 页头那排动作：搜索、运营台、消息与发布。
 * The actions in the page head: search, console, messages and compose.
 * @param props - the translator and each action.
 * @returns the element tree.
 */
function FeedActions(props: {
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly onOpenInbox?: (() => void) | undefined
  readonly onCompose?: (() => void) | undefined
  readonly onSearch?: (() => void) | undefined
  readonly onConsole?: (() => void) | undefined
  readonly onFavorites?: (() => void) | undefined
}) {
  return (
    <div className="forum-feed-actions">
      <FeedAction onPress={props.onSearch} icon="sparkles" label={props.t?.('search') ?? '搜索'} />
      <FeedAction onPress={props.onConsole} label={props.t?.('console') ?? '运营台'} />
      <FeedAction onPress={props.onFavorites} label={props.t?.('myFavorites') ?? '我的收藏'} />
      <FeedAction onPress={props.onOpenInbox} icon="mail" label={props.t?.('messages') ?? '我的消息'} />
      <FeedAction onPress={props.onCompose} primary label={props.t?.('compose') ?? '发布话题'} />
    </div>
  )
}

/**
 * 页头的一个动作；没有动作时什么都不画。
 * One action in the page head; nothing is drawn when there is no action.
 * @param props - the action, its label and whether it is the primary one.
 * @returns the element tree.
 */
function FeedAction(props: {
  readonly onPress?: (() => void) | undefined
  readonly label: string
  readonly icon?: IconName | undefined
  readonly primary?: boolean | undefined
}) {
  if (props.onPress === undefined) return null
  return (
    <Button variant={props.primary === true ? 'primary' : 'secondary'} onPress={props.onPress}>
      {props.icon === undefined ? null : <Icon name={props.icon} />}
      {props.label}
    </Button>
  )
}

/**
 * The toolbar: sort tabs, the count and the board chips.
 * 工具栏：排序标签、计数与板块 chip。
 * @param props - the filter and its callbacks.
 * @returns the element tree.
 */
export function FeedControls(props: {
  readonly count: number
  readonly categories: readonly ApiCategory[]
  readonly sort: FeedSort
  readonly categoryId: string
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly onSort: (sort: FeedSort) => void
  readonly onCategory: (categoryId: string) => void
}) {
  return (
    <div className="forum-feed-controls">
      <div className="forum-feed-toolbar">
        <FeedTabs t={props.t} value={props.sort} onChange={props.onSort} />
        <span className="forum-feed-count">{props.count} {props.t?.('topicUnit') ?? '个话题'}</span>
      </div>
      {props.categories.length === 0 ? null : (
        <CategoryChips t={props.t} categories={props.categories} value={props.categoryId} onChange={props.onCategory} />
      )}
    </div>
  )
}

/**
 * The list of community cards, with its empty state.
 * 社区卡片列表，以及它的空态。
 * @param props - the page's props and the empty state they imply.
 * @returns the element tree.
 */
export function FeedList(props: { readonly page: FeedPageProps, readonly empty: EmptyStateText }) {
  const page = props.page
  const categoryNameOf = (categoryId: string): string => page.categories.find(category => category.id === categoryId)?.name ?? ''
  return (
    <TopicList
      t={page.t}
      items={page.topics}
      loading={page.loading}
      hasMore={page.hasMore}
      onLoadMore={page.onLoadMore}
      onOpen={page.onOpen}
      categoryNameOf={categoryNameOf}
      emptyTitle={props.empty.title}
      emptyBody={props.empty.body}
      emptyAction={props.empty.action}
    />
  )
}

/**
 * What an empty list says: what the area is for, and what to do next.
 * 空列表说的话：这块区域是干什么的，以及下一步做什么。
 * @param props - the page's props.
 * @param filtered - whether a filter is narrowing the list.
 * @returns the empty state's title, body and action.
 */
export function emptyStateOf(props: FeedPageProps, filtered: boolean): EmptyStateText {
  return filtered
    ? {
      title: props.t?.('emptyFilteredTitle') ?? '没有符合条件的话题',
      body: props.t?.('emptyFilteredBody') ?? '换个排序或板块，或者清除筛选看看全部话题。',
      action: <Button variant="secondary" onPress={props.onClearFilters}>{props.t?.('clearFilter') ?? '清除筛选'}</Button>,
    }
    : {
      title: props.t?.('emptyTopicsTitle') ?? '站点还没有内容',
      body: props.t?.('emptyTopicsBody') ?? '还没有人在这里发言，成为第一个。',
    }
}
