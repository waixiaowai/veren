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
import type { ForumKey } from './locales.ts'
import { MainShell, PageState, TopicList, type TopicListItem } from './composite.tsx'
import { ConsoleDataPage, InboxSection, ReplySection, type ReplyItem } from './business.tsx'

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
      <div className="forum-page-head">
        <h1 className="forum-page-title">{props.title}</h1>
        {props.onOpenInbox === undefined ? null : (
          <Button variant="secondary" onPress={props.onOpenInbox}>{props.t?.('messages') ?? '我的消息'}</Button>
        )}
      </div>
      <PageState
        t={props.t}
        // 加载时先答 loading：只判断 errorText 会让加载态走进 ready 分支，把加载指示和列表一起渲染出来。
        // Answer loading first: judging by errorText alone sends the loading state down the ready
        // branch, which renders the spinner and the list at the same time.
        state={props.loading ? 'loading' : props.errorText === undefined ? 'ready' : 'error'}
        {...(props.errorText === undefined ? {} : { errorText: props.errorText })}
        onRetry={props.onRetry}
      >
        <TopicList
          t={props.t}
          items={props.topics}
          loading={props.loading}
          hasMore={props.hasMore}
          onLoadMore={props.onLoadMore}
          onOpen={props.onOpen}
          emptyTitle="站点还没有内容"
          emptyBody="还没有人在这里发言，成为第一个。"
        />
      </PageState>
    </MainShell>
  )
}

/** What the topic detail page receives. 话题详情页收到的内容。 */
export interface TopicPageProps {
  /** 翻译函数。 / The translator. */
  readonly t?: ((key: ForumKey) => string) | undefined
  /** 翻译函数，使每句文字都跟着语言切换。 / The translator, so every sentence follows the language. */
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
  /** Return to the feed, so a reader who opened a topic can get back. 回到流，使打开话题的读者能往回走。 */
  readonly onBack?: (() => void) | undefined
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
        t={props.t}
        state={props.loading ? 'loading' : props.errorText === undefined ? 'ready' : 'error'}
        {...(props.errorText === undefined ? {} : { errorText: props.errorText })}
        onRetry={props.onRetry}
      >
        <article className="forum-topic">
          {props.onBack === undefined ? null : <Button variant="secondary" onPress={props.onBack}>{props.t?.('back') ?? '返回列表'}</Button>}
          <h1 className="forum-page-title">{props.title}</h1>
          <p className="forum-topic-meta">
            {props.author} · 浏览 {props.viewCount}{props.qaStatus === 'solved' ? ' · 已解决' : ''}
          </p>
          {props.tags.length === 0 ? null : <p className="forum-list-tags">{props.tags.map(tag => <span key={tag} className="forum-tag">{tag}</span>)}</p>}
          <div className="forum-topic-body">{props.body}</div>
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

/** What the inbox page receives. 收件箱页收到的内容。 */

export interface InboxPageProps {
  /** 翻译函数。 / The translator. */
  readonly t?: ((key: ForumKey) => string) | undefined
  /** 翻译函数，使每句文字都跟着语言切换。 / The translator, so every sentence follows the language. */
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
 * The inbox page.
 * @param props - the messages and the action.
 * @returns the page.
 */
export function InboxPage(props: InboxPageProps) {
  return (
    <MainShell>
      {props.onBack === undefined ? null : <Button variant="secondary" onPress={props.onBack}>{props.t?.('back') ?? '返回列表'}</Button>}
      <h1 className="forum-page-title">{props.t?.('messages') ?? '我的消息'}</h1>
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
