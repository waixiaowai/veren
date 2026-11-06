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
 *
 * @module @veren/forum-ui/client/pages
 */

import { Button } from './basic.tsx'
import { HomeAside } from './aside.tsx'
import type { ForumKey } from './locales.ts'
import { MainShell, PageState, TopicList, TopicSkeletonList, type TopicListItem } from './composite.tsx'
import { ReplySection, type ReplyItem } from './business.tsx'
import { ConsoleDataPage } from './console.tsx'
import { InboxSection } from './inbox.tsx'
import { Avatar, Chip, Skeleton, Stat, Tag } from './display.tsx'
import { Icon } from './icons.tsx'
import { CategoryChips, FeedTabs, type FeedSort } from './toolbar.tsx'
import type { ApiCategory } from './api.ts'
import { absoluteTimeOf, isoTimeOf, relativeTimeLabel, relativeTimeOf, TIME_FALLBACK } from './time.ts'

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
 * 首页流页：工具栏 + 社区卡片列表，旁边是首页侧栏。
 *
 * 工具栏在读者开始扫读前回答内容社区的两个导航问题——最新还是最热、哪个板块；卡片携带纯列表缺少的身份信息：一张脸、
 * 一个板块、一个时间与计数。
 * @param props - the list, the filter and their callbacks.
 * @returns the page.
 */
export function FeedPage(props: FeedPageProps) {
  const categoryNameOf = (categoryId: string): string => props.categories.find(category => category.id === categoryId)?.name ?? ''
  const filtered = props.sort !== 'new' || props.categoryId !== ''
  return (
    <MainShell aside={<HomeAside t={props.t} topics={props.topics} loading={props.loading} onOpen={props.onOpen} />}>
      <div className="forum-feed-head">
        <div className="forum-feed-heading">
          <h1 className="forum-page-title">{props.title}</h1>
          <p className="forum-page-subtitle">{props.t?.('feedSubtitle') ?? '社区最新话题，点开任意一条即可阅读与回复。'}</p>
        </div>
        {props.onOpenInbox === undefined ? null : (
          <div className="forum-feed-actions">
            <Button variant="secondary" onPress={props.onOpenInbox}>
              <Icon name="mail" />
              {props.t?.('messages') ?? '我的消息'}
            </Button>
          </div>
        )}
      </div>
      <div className="forum-feed-controls">
        <div className="forum-feed-toolbar">
          <FeedTabs t={props.t} value={props.sort} onChange={props.onSort} />
          <span className="forum-feed-count">{props.topics.length} {props.t?.('topicUnit') ?? '个话题'}</span>
        </div>
        {props.categories.length === 0 ? null : (
          <CategoryChips t={props.t} categories={props.categories} value={props.categoryId} onChange={props.onCategory} />
        )}
      </div>
      <PageState
        t={props.t}
        state={props.loading && props.topics.length === 0 ? 'loading' : props.errorText === undefined ? 'ready' : 'error'}
        {...(props.errorText === undefined ? {} : { errorText: props.errorText })}
        onRetry={props.onRetry}
        loadingContent={<TopicSkeletonList />}
      >
        <TopicList
          t={props.t}
          items={props.topics}
          loading={props.loading}
          hasMore={props.hasMore}
          onLoadMore={props.onLoadMore}
          onOpen={props.onOpen}
          categoryNameOf={categoryNameOf}
          emptyTitle={filtered ? (props.t?.('emptyFilteredTitle') ?? '没有符合条件的话题') : (props.t?.('emptyTopicsTitle') ?? '站点还没有内容')}
          emptyBody={filtered ? (props.t?.('emptyFilteredBody') ?? '换个排序或板块，或者清除筛选看看全部话题。') : (props.t?.('emptyTopicsBody') ?? '还没有人在这里发言，成为第一个。')}
          emptyAction={filtered
            ? <Button variant="secondary" onPress={props.onClearFilters}>{props.t?.('clearFilter') ?? '清除筛选'}</Button>
            : undefined}
        />
      </PageState>
    </MainShell>
  )
}

/** What the topic detail page receives. 话题详情页收到的内容。 */
export interface TopicPageProps {
  /** 翻译函数。 / The translator. */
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
  readonly onSubmitReply: (body: string) => Promise<void>
  readonly onBack?: (() => void) | undefined
  readonly onAccept?: ((commentId: string) => Promise<void>) | undefined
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
  const relative = relativeTimeLabel(relativeTimeOf(props.createdAt, Date.now()), key => props.t?.(key) ?? TIME_FALLBACK[key])
  return (
    <MainShell width="reading">
      {props.onBack === undefined ? null : (
        <div className="forum-detail-back">
          <button type="button" className="forum-back-link" onClick={props.onBack}>
            <Icon name="arrow-left" />
            {props.t?.('back') ?? '返回列表'}
          </button>
        </div>
      )}
      <PageState
        t={props.t}
        state={props.loading ? 'loading' : props.errorText === undefined ? 'ready' : 'error'}
        {...(props.errorText === undefined ? {} : { errorText: props.errorText })}
        onRetry={props.onRetry}
        loadingContent={<DetailSkeleton />}
      >
        <article className="forum-detail">
          <div className="forum-detail-chips">
            {props.kind === 'qa' ? <Chip tone="info" icon="sparkles">{props.t?.('kindQa') ?? '问答'}</Chip> : null}
            {props.kind === 'tweet' ? <Chip tone="info">{props.t?.('kindTweet') ?? '动态'}</Chip> : null}
            {props.kind === 'qa' && props.qaStatus === 'solved' ? <Chip tone="success" icon="check">{props.t?.('solved') ?? '已解决'}</Chip> : null}
            {props.bounty > 0 ? <Chip tone="warning">{props.t?.('bountyLabel') ?? '悬赏'} {props.bounty}</Chip> : null}
          </div>
          <h1 className="forum-detail-title">{props.title}</h1>
          <div className="forum-detail-byline">
            <Avatar name={props.author} size="lg" />
            <div className="forum-detail-author">
              <span className="forum-detail-author-name">{props.author}</span>
              <span className="forum-detail-meta">
                {props.categoryName === '' ? null : <>{props.categoryName}<span aria-hidden="true"> · </span></>}
                <time dateTime={isoTimeOf(props.createdAt)} title={absoluteTimeOf(props.createdAt)}>{relative}</time>
              </span>
            </div>
            <div className="forum-detail-stats">
              <Stat icon="reply" value={props.replies.length} label={props.t?.('metaReplies') ?? '回复'} />
              <Stat icon="eye" value={props.viewCount} label={props.t?.('metaViews') ?? '浏览'} />
              <Stat icon="like" value={props.likeCount} label={props.t?.('metaLikes') ?? '赞'} />
            </div>
          </div>
          {props.tags.length === 0 ? null : (
            <div className="forum-detail-tags">{props.tags.map(tag => <Tag key={tag}>{tag}</Tag>)}</div>
          )}
          <div className="forum-prose">{props.body}</div>
          <div className="forum-detail-actions">
            <Button onPress={focusComposer}>{props.t?.('joinDiscussion') ?? '参与讨论'}</Button>
          </div>
        </article>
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
 * Move the reader to the composer without leaving the page.
 *
 * The detail page's main action is replying; putting a "join the discussion" button
 * at the end of the body saves a scroll to a composer that is already on the page.
 * 把读者带到输入框而不离开页面。
 *
 * 详情页的主动作是回复；在正文末尾放一个「参与讨论」按钮，省掉滚到页尾输入框的那一步，而输入框本来就在本页。
 */
function focusComposer(): void {
  const field = document.getElementById('forum-reply')
  if (field === null) return
  field.scrollIntoView({ block: 'center' })
  field.focus()
}

/**
 * The detail page's loading shape: title, byline, prose lines and one reply.
 * 详情页的加载形状：标题、作者行、正文行与一条回复。
 * @returns the skeleton.
 */
function DetailSkeleton() {  return (
    <div className="forum-detail-skeleton" aria-hidden="true">
      <Skeleton variant="title" />
      <div className="forum-detail-byline">
        <Skeleton variant="avatar" />
        <Skeleton variant="line" />
      </div>
      <Skeleton variant="line" />
      <Skeleton variant="line" />
      <Skeleton variant="line" />
    </div>
  )
}

/** What the inbox page receives. 收件箱页收到的内容。 */
export interface InboxPageProps {
  /** 翻译函数。 / The translator. */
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
      {props.onBack === undefined ? null : (
        <div className="forum-detail-back">
          <button type="button" className="forum-back-link" onClick={props.onBack}>
            <Icon name="arrow-left" />
            {props.t?.('back') ?? '返回列表'}
          </button>
        </div>
      )}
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
