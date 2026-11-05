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

import { MainShell, PageState, TopicList, type TopicListItem } from './composite.tsx'
import { ConsoleDataPage, InboxSection, ReplySection, type ReplyItem } from './business.tsx'

/** What the feed page receives. 首页流页收到的内容。 */
export interface FeedPageProps {
  readonly title: string
  readonly topics: readonly TopicListItem[]
  readonly loading: boolean
  readonly hasMore: boolean
  readonly errorText?: string
  readonly onLoadMore: () => void
  readonly onOpen: (id: string) => void
  readonly onRetry: () => void
  readonly aside?: React.ReactNode
}

/**
 * The feed page: a list inside the two-column shell.
 * @param props - the list and its callbacks.
 * @returns the page.
 */
export function FeedPage(props: FeedPageProps) {
  return (
    <MainShell aside={props.aside}>
      <h1 className="forum-page-title">{props.title}</h1>
      <PageState
        state={props.errorText === undefined ? 'ready' : 'error'}
        {...(props.errorText === undefined ? {} : { errorText: props.errorText })}
        onRetry={props.onRetry}
      >
        <TopicList
          items={props.topics}
          loading={props.loading}
          hasMore={props.hasMore}
          onLoadMore={props.onLoadMore}
          onOpen={props.onOpen}
          emptyTitle="站点还没有内容"
          emptyBody="发布第一条话题，让这里开始有内容。"
        />
      </PageState>
    </MainShell>
  )
}

/** What the topic detail page receives. 话题详情页收到的内容。 */
export interface TopicPageProps {
  readonly title: string
  readonly author: string
  readonly body: string
  readonly tags: readonly string[]
  readonly viewCount: number
  readonly qaStatus: 'unsolved' | 'solved'
  readonly replies: readonly ReplyItem[]
  readonly loading: boolean
  readonly canReply: boolean
  readonly submitting: boolean
  readonly errorText?: string
  readonly onSubmitReply: (body: string) => Promise<void>
  readonly onAccept?: ((commentId: string) => Promise<void>) | undefined
  readonly onRetry: () => void
}

/**
 * The topic detail page: body, tags, question state, and the reply tree.
 * @param props - the topic and its callbacks.
 * @returns the page.
 */
export function TopicPage(props: TopicPageProps) {
  return (
    <MainShell>
      <PageState
        state={props.loading ? 'loading' : props.errorText === undefined ? 'ready' : 'error'}
        {...(props.errorText === undefined ? {} : { errorText: props.errorText })}
        onRetry={props.onRetry}
      >
        <article className="forum-topic">
          <h1 className="forum-page-title">{props.title}</h1>
          <p className="forum-topic-meta">
            {props.author} · 浏览 {props.viewCount}
            {props.qaStatus === 'solved' ? ' · 已解决' : ''}
          </p>
          {props.tags.length === 0
            ? null
            : <p className="forum-list-tags">{props.tags.map(tag => <span key={tag} className="forum-tag">{tag}</span>)}</p>}
          <div className="forum-topic-body">{props.body}</div>
        </article>
        <ReplySection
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

/** What the inbox page receives. 收件箱页收到的内容。 */
export interface InboxPageProps {
  readonly unread: number
  readonly messages: readonly {
    readonly id: string
    readonly title: string
    readonly status: 'unread' | 'read'
  }[]
  readonly onMarkAllRead: () => Promise<void>
}

/**
 * The inbox page.
 * @param props - the messages and the action.
 * @returns the page.
 */
export function InboxPage(props: InboxPageProps) {
  return (
    <MainShell>
      <h1 className="forum-page-title">我的消息</h1>
      <InboxSection unread={props.unread} messages={props.messages} onMarkAllRead={props.onMarkAllRead} />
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
