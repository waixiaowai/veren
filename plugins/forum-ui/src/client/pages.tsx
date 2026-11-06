/**
 * The page layer: thin wrappers that assemble composite and business components.
 *
 * pages.md §1 is explicit that a page owns only route-parameter parsing, assembly and
 * page-level orchestration — never business requests. Each component here therefore
 * takes a `data` prop and a set of callbacks, and the client plugin (which does own
 * the Remote calls) supplies both.
 *
 * 页面层：组装复合组件与业务组件的薄封装。
 *
 * pages.md §1 明确页面只负责路由参数解析、组件组装与页面级编排——绝不做业务请求。因此这里每个组件接收一个 `data` 属性与
 * 一组回调，由真正拥有远端调用的客户端插件提供两者。
 * @module @veren/forum-ui/client/pages
 */

import { HomeAside } from './aside.tsx'
import type { ForumKey } from './locales.ts'
import { MainShell, PageState, TopicSkeletonList, type TopicListItem } from './composite.tsx'
import { ReplySection } from './business.tsx'
import { InboxSection } from './business.tsx'
import { ConsoleDataPage } from './console.tsx'
import { Icon } from './icons.tsx'
import { FeedControls, FeedHeading, FeedList, emptyStateOf } from './page-feed.tsx'
import { DetailSkeleton, TopicArticle } from './page-topic.tsx'
import { ComposeForm, INITIAL_DRAFT, type ComposeDraft } from './page-compose.tsx'
import { SearchForm, SearchResults, SearchState } from './page-search.tsx'
import { FavoritesList, MemberBack, MemberCard } from './page-member.tsx'
import type { FavoriteItem, MemberProfile } from './api-member.ts'
import type { SearchHitView } from './api-actions.ts'
import type { ReplyItem } from './reply-tree.ts'
import { countComments } from './reply-tree.ts'
import type { ApiCategory } from './api.ts'
import type { FeedSort } from './toolbar.tsx'

/** What the feed page receives. 首页流页收到的内容。 */
export interface FeedPageProps {
  /** 翻译函数，使每句文字都跟着语言切换。 / The translator, so every sentence follows the language. */
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly title: string
  readonly topics: readonly TopicListItem[]
  readonly loading: boolean
  readonly hasMore: boolean
  readonly errorText?: string
  readonly onLoadMore: () => void
  readonly onOpen: (id: string) => void
  readonly onRetry: () => void
  readonly onOpenInbox?: (() => void) | undefined
  readonly onCompose?: (() => void) | undefined
  readonly onSearch?: (() => void) | undefined
  readonly onConsole?: (() => void) | undefined
  readonly onFavorites?: (() => void) | undefined
  readonly categories: readonly ApiCategory[]
  readonly sort: FeedSort
  readonly categoryId: string
  readonly onSort: (sort: FeedSort) => void
  readonly onCategory: (categoryId: string) => void
  readonly onClearFilters: () => void
}

/**
 * The feed page: a toolbar over a list of community cards, with the home rail beside it.
 *
 * The toolbar answers the two questions a content community is navigated by — newest or
 * hottest, which board — before the reader starts scanning; the cards carry the identity
 * a plain list lacks: a face, a board, a time and the counts.
 * @param props - the list, the filter and their callbacks.
 * @returns the page.
 */
export function FeedPage(props: FeedPageProps) {
  const filtered = props.sort !== 'new' || props.categoryId !== ''
  const empty = emptyStateOf(props, filtered)
  return (
    <MainShell width="wide" aside={<HomeAside t={props.t} topics={props.topics} loading={props.loading} onOpen={props.onOpen} />}>
      <FeedHeading title={props.title} t={props.t} onOpenInbox={props.onOpenInbox} onCompose={props.onCompose} onSearch={props.onSearch} onConsole={props.onConsole} onFavorites={props.onFavorites} />
      <FeedControls
        count={props.topics.length}
        categories={props.categories}
        sort={props.sort}
        categoryId={props.categoryId}
        t={props.t}
        onSort={props.onSort}
        onCategory={props.onCategory}
      />
      <PageState
        t={props.t}
        state={props.loading && props.topics.length === 0 ? 'loading' : props.errorText === undefined ? 'ready' : 'error'}
        {...(props.errorText === undefined ? {} : { errorText: props.errorText })}
        onRetry={props.onRetry}
        loadingContent={<TopicSkeletonList />}
      >
        <FeedList page={props} empty={empty} />
      </PageState>
    </MainShell>
  )
}

/** What the topic detail page receives. 话题详情页收到的内容。 */
export interface TopicPageProps {
  /** 翻译函数，使每句文字都跟着语言切换。 / The translator, so every sentence follows the language. */
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly title: string
  readonly author: string
  readonly body: string
  readonly tags: readonly string[]
  readonly viewCount: number
  readonly likeCount: number
  readonly kind: 'topic' | 'tweet' | 'qa'
  readonly categoryName: string
  readonly createdAt: number
  readonly qaStatus: 'unsolved' | 'solved'
  readonly bounty: number
  readonly replies: readonly ReplyItem[]
  readonly loading: boolean
  readonly canReply: boolean
  readonly submitting: boolean
  readonly errorText?: string
  readonly onSubmitReply: (body: string, parentId?: string) => Promise<boolean>
  readonly onBack?: (() => void) | undefined
  readonly onAccept?: ((commentId: string) => Promise<void>) | undefined
  readonly onReact?: ((action: 'like' | 'unlike' | 'favorite' | 'unfavorite') => Promise<boolean>) | undefined
  readonly onOpenAuthor?: ((author: string) => void) | undefined
  readonly onRetry: () => void
}

/**
 * The topic detail page: a byline card, the prose at a readable measure, then the thread.
 *
 * The frame narrows to the reading measure (ui.md §1.4) and the byline moves above the
 * body: on a community page the reader judges "who wrote this" before "what does it
 * say", and a title with no author is a document without a voice.
 * 话题详情页：作者信息卡、可读宽度的正文，然后才是回复树。
 *
 * 外框收窄到阅读度量（ui.md §1.4），作者信息移到正文之前：在社区页面里，读者先判断「谁写的」再判断「说了什么」，没有
 * 作者的标题是一份没有声音的文件。
 * @param props - the topic and its callbacks.
 * @returns the page.
 */
export function TopicPage(props: TopicPageProps) {
  return (
    <MainShell width="reading">
      {props.onBack === undefined ? null : <BackLink t={props.t} onBack={props.onBack} />}
      <PageState
        t={props.t}
        state={props.loading ? 'loading' : props.errorText === undefined ? 'ready' : 'error'}
        {...(props.errorText === undefined ? {} : { errorText: props.errorText })}
        onRetry={props.onRetry}
        loadingContent={<DetailSkeleton />}
      >
        <TopicArticle {...props} replyCount={countComments(props.replies)} />
        <ReplySection
          t={props.t}
          replies={props.replies}
          canReply={props.canReply}
          submitting={props.submitting}
          {...(props.errorText === undefined ? {} : { errorText: props.errorText })}
          onSubmit={props.onSubmitReply}
          onAccept={props.onAccept}
        />
      </PageState>
    </MainShell>
  )
}

/**
 * The way back to the feed.
 * 回到流的那条路。
 * @param props - the translator and the back action.
 * @returns the element tree.
 */
function BackLink(props: {
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly onBack: () => void
}) {
  return (
    <div className="forum-detail-back">
      <button type="button" className="forum-back-link" onClick={props.onBack}>
        <Icon name="arrow-left" />
        {props.t?.('back') ?? '返回列表'}
      </button>
    </div>
  )
}

/** What the inbox page receives. 收件箱页收到的内容。 */
export interface InboxPageProps {
  /** 翻译函数，使每句文字都跟着语言切换。 / The translator, so every sentence follows the language. */
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly unread: number
  readonly messages: readonly {
    readonly id: string
    readonly title: string
    readonly status: 'unread' | 'read'
  }[]
  readonly onMarkAllRead: () => Promise<void>
  /** Return to the feed, so a reader who opened the inbox can get back. 回到流，使打开收件箱的读者能往回走。 */
  readonly onBack?: (() => void) | undefined
}

/**
 * The inbox page, on the reading measure like every prose page.
 * 收件箱页，与每个以正文为主的页面一样取阅读度量。
 * @param props - the messages and the action.
 * @returns the page.
 */
export function InboxPage(props: InboxPageProps) {
  return (
    <MainShell width="reading">
      {props.onBack === undefined ? null : <BackLink t={props.t} onBack={props.onBack} />}
      <div className="forum-feed-head">
        <div className="forum-feed-heading">
          <h1 className="forum-page-title">{props.t?.('messages') ?? '我的消息'}</h1>
          <p className="forum-page-subtitle">{props.t?.('inboxSubtitle') ?? '有人回复、提到你或通过审核时，消息会出现在这里。'}</p>
        </div>
      </div>
      <InboxSection t={props.t} unread={props.unread} messages={props.messages} onMarkAllRead={props.onMarkAllRead} />
    </MainShell>
  )
}

/**
 * The console page: the shared table inside the shell.
 * @param props - the resource table and its callbacks.
 * @returns the page.
 */
export function ConsolePage(props: Parameters<typeof ConsoleDataPage>[0]) {
  return (
    <MainShell>
      <ConsoleDataPage {...props} />
    </MainShell>
  )
}

/** What the compose page receives. 发布页收到的内容。 */
export interface ComposePageProps {
  /** 翻译函数，使每句文字都跟着语言切换。 / The translator, so every sentence follows the language. */
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly categories: readonly ApiCategory[]
  readonly busy: boolean
  readonly problems: readonly string[]
  readonly onSubmit: (draft: ComposeDraft) => void
  readonly onCancel: () => void
}

/**
 * The compose page: one form on the reading measure, because writing is prose work.
 * 发布页：阅读度量上的一张表单，因为写作是正文的工作。
 * @param props - the boards, the draft state and the actions.
 * @returns the page.
 */
export function ComposePage(props: ComposePageProps) {
  return (
    <MainShell width="reading">
      <BackLink t={props.t} onBack={props.onCancel} />
      <div className="forum-feed-head">
        <div className="forum-feed-heading">
          <h1 className="forum-page-title">{props.t?.('compose') ?? '发布话题'}</h1>
        </div>
      </div>
      <ComposeForm
        draft={INITIAL_DRAFT}
        categories={props.categories}
        problems={props.problems}
        busy={props.busy}
        t={props.t}
        onDraft={() => undefined}
        onSubmit={() => props.onSubmit(INITIAL_DRAFT)}
        onCancel={props.onCancel}
      />
    </MainShell>
  )
}

/** What the search page receives. 搜索页收到的内容。 */
export interface SearchPageProps {
  /** 翻译函数，使每句文字都跟着语言切换。 / The translator, so every sentence follows the language. */
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly hits: readonly SearchHitView[]
  readonly busy: boolean
  readonly searched: boolean
  readonly onSubmit: (keyword: string) => void
  readonly onOpen: (hit: SearchHitView) => void
  readonly onBack: () => void
}

/**
 * The search page: one field above the same cards the feed opens.
 * 搜索页：一个输入框，下面是流里打开的同一些卡片。
 * @param props - the hits and their actions.
 * @returns the page.
 */
export function SearchPage(props: SearchPageProps) {
  return (
    <MainShell width="reading">
      <BackLink t={props.t} onBack={props.onBack} />
      <h1 className="forum-page-title">{props.t?.('search') ?? '搜索'}</h1>
      <SearchForm keyword={''} busy={props.busy} t={props.t} onKeyword={() => undefined} onSubmit={props.onSubmit} />
      <SearchState searched={props.searched} busy={props.busy} hits={props.hits} t={props.t} />
      <SearchResults hits={props.hits} t={props.t} onOpen={props.onOpen} />
    </MainShell>
  )
}

/** What the profile page receives. 资料页收到的内容。 */
export interface ProfilePageProps {
  /** 翻译函数，使每句文字都跟着语言切换。 / The translator, so every sentence follows the language. */
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly profile: MemberProfile | undefined
  readonly failure: 'notLogin' | 'noPermission' | 'network' | 'unexpected' | undefined
  readonly onBack: () => void
}

/**
 * The profile page: one identity card on the reading measure.
 * 资料页：阅读度量上的一张身份卡。
 * @param props - the profile and its state.
 * @returns the page.
 */
export function ProfilePage(props: ProfilePageProps) {
  return (
    <MainShell width="reading">
      <MemberBack t={props.t} onBack={props.onBack} />
      {props.profile === undefined
        ? <PageState t={props.t} state={props.failure === undefined ? 'loading' : 'error'} onRetry={props.onBack}>{null}</PageState>
        : <MemberCard profile={props.profile} t={props.t} />}
    </MainShell>
  )
}

/** What the favourites page receives. 收藏页收到的内容。 */
export interface FavoritesPageProps {
  /** 翻译函数，使每句文字都跟着语言切换。 / The translator, so every sentence follows the language. */
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly items: readonly FavoriteItem[] | undefined
  readonly failure: 'notLogin' | 'noPermission' | 'network' | 'unexpected' | undefined
  readonly onOpen: (item: FavoriteItem) => void
  readonly onBack: () => void
}

/**
 * The favourites page: the list of what the reader saved.
 * 收藏页：读者存下的内容的那份列表。
 * @param props - the items and their state.
 * @returns the page.
 */
export function FavoritesPage(props: FavoritesPageProps) {
  return (
    <MainShell width="reading">
      <MemberBack t={props.t} onBack={props.onBack} />
      <h1 className="forum-page-title">{props.t?.('myFavorites') ?? '我的收藏'}</h1>
      {props.items === undefined
        ? <PageState t={props.t} state={props.failure === undefined ? 'loading' : 'error'} onRetry={props.onBack}>{null}</PageState>
        : <FavoritesList items={props.items} t={props.t} onOpen={props.onOpen} />}
    </MainShell>
  )
}
