/**
 * The panel's screen branches: one component per screen the panel can show.
 *
 * The panel component itself stays a router plus the registration ceremony; each
 * branch here is a straight projection of `ForumPanelLive` onto one page's props.
 * Keeping them apart keeps `index.tsx` about wiring and this file about what each
 * screen receives.
 *
 * 面板的各屏分支：面板能显示的每一屏一个组件。
 *
 * 面板组件本身保持为路由器加注册仪式；这里的每个分支都是把 `ForumPanelLive` 直接投影到一个页面的属性上。分开存放使
 * `index.tsx` 专注于接线，而本文件专注于每屏收到什么。
 *
 * @module @veren/forum-ui/client/panel-branches
 */

import type { ForumKey } from './locales.ts'
import type { ForumPanelData, ForumPanelLive } from './panel-types.ts'
import { FeedPage, InboxPage, TopicPage } from './pages.tsx'
import { FavoritesPage, ProfilePage } from './pages-member.tsx'
import { ComposePage, SearchPage } from './pages.tsx'
import { ConsoleTopics } from './page-console.tsx'

/**
 * Pick the screen the panel renders: inbox, one topic, the search, the composer, the
 * console, a profile, the favourites, or the feed.
 * 选择面板渲染的那一屏：收件箱、一条话题、搜索、发布、运营台、资料、收藏，或首页流。
 * @param live - the panel's live data and callbacks.
 * @param t - the bound translator.
 * @returns the branch element.
 */
export function panelScreen(live: ForumPanelLive, t: (key: ForumKey) => string) {
  if (live.data.kind === 'inbox') return <InboxBranch live={live} t={t} />
  if (live.data.kind === 'topic' && live.data.topic !== undefined) return <TopicBranch live={live} t={t} />
  if (live.data.kind === 'search') return <SearchBranch live={live} t={t} />
  if (live.data.kind === 'compose') return <ComposeBranch live={live} t={t} />
  if (live.data.kind === 'console') return <ConsoleBranch live={live} t={t} />
  if (live.data.kind === 'profile') return <ProfileBranch live={live} t={t} />
  if (live.data.kind === 'favorites') return <FavoritesBranch live={live} t={t} />
  return <FeedBranch live={live} t={t} />
}
/**
 * Render the feed screen.
 * 渲染流那一屏。
 * @param props - the panel's live data and the translator.
 * @returns the element tree.
 */
function FeedBranch(props: { readonly live: ForumPanelLive, readonly t: (key: ForumKey) => string }) {
  const live = props.live
  return (
    <FeedPage
      t={props.t}
      title={live.data.title === '' ? props.t('site') : live.data.title}
      topics={live.data.topics}
      loading={live.data.loading}
      hasMore={live.data.hasMore}
      {...(live.data.errorText === undefined ? {} : { errorText: live.data.errorText })}
      onLoadMore={live.onLoadMore}
      onOpenInbox={live.onOpenInbox}
      onCompose={live.onCompose}
      onSearch={live.onSearch}
      onConsole={live.onConsole}
      onFavorites={live.onFavorites}
      onOpen={live.onOpenTopic}
      onRetry={live.onRetry}
      categories={live.categories}
      sort={live.sort}
      categoryId={live.categoryId}
      onSort={live.onSort}
      onCategory={live.onCategory}
      onClearFilters={live.onClearFilters}
    />
  )
}

/**
 * Render one topic's page, which is a straight projection of the loaded detail.
 * 渲染一条话题的页面，它是对已载入详情的直接投影。
 * @param props - the panel's live data and the translator.
 * @returns the element tree.
 */
function TopicBranch(props: { readonly live: ForumPanelLive, readonly t: (key: ForumKey) => string }) {
  const live = props.live
  const topic = live.data.topic
  if (topic === undefined) return null
  return (
    <TopicPage
      t={props.t}
      title={topic.title}
      author={topic.author}
      body={topic.body}
      tags={topic.tags}
      viewCount={topic.viewCount}
      likeCount={topic.likeCount}
      kind={topic.kind}
      categoryName={live.categoryNameOf(topic.categoryId)}
      createdAt={topic.createdAt}
      qaStatus={topic.qaStatus}
      bounty={topic.bounty}
      replies={topic.replies}
      loading={live.data.loading}
      canReply={live.canReply}
      submitting={false}
      {...(live.data.errorText === undefined ? {} : { errorText: live.data.errorText })}
      onBack={live.onBack}
      onAccept={acceptAnswerAction(globalThis.fetch.bind(globalThis), live.data.topicId ?? '', live.data)}
      onReact={live.onReact}
      onOpenAuthor={live.onProfile}
      onSubmitReply={live.onSubmitReply}
      onRetry={live.onRetry}
    />
  )
}

/**
 * Render the member's inbox.
 * 渲染成员的收件箱。
 * @param props - the panel's live data and the translator.
 * @returns the element tree.
 */
function InboxBranch(props: { readonly live: ForumPanelLive, readonly t: (key: ForumKey) => string }) {
  const live = props.live
  return (
    <InboxPage
      t={props.t}
      unread={live.data.inbox.unread}
      messages={live.data.inbox.messages}
      onMarkAllRead={live.onMarkAllRead}
      onBack={live.onBack}
    />
  )
}

/**
 * Render the search screen: the field, then the hits.
 * 渲染搜索屏：输入框，然后是命中。
 * @param props - the panel's live data and the translator.
 * @returns the element tree.
 */
function SearchBranch(props: { readonly live: ForumPanelLive, readonly t: (key: ForumKey) => string }) {
  const live = props.live
  return (
    <SearchPage
      t={props.t}
      hits={live.data.hits ?? []}
      busy={false}
      searched={true}
      onSubmit={(keyword: string) => { void live.onSearchRun(keyword) }}
      onOpen={(hit: { readonly kind: 'topic' | 'article' | 'member', readonly id: string }) => live.onOpenHit(hit)}
      onBack={live.onBack}
    />
  )
}

/**
 * Render the compose screen: one form over the board tree.
 * 渲染发布屏：板块树上的一张表单。
 * @param props - the panel's live data and the translator.
 * @returns the element tree.
 */
function ComposeBranch(props: { readonly live: ForumPanelLive, readonly t: (key: ForumKey) => string }) {
  const live = props.live
  return (
    <ComposePage
      t={props.t}
      categories={live.categories}
      busy={false}
      problems={[]}
      onSubmit={(draft: { readonly kind: 'topic' | 'tweet' | 'qa', readonly categoryId: string, readonly title: string, readonly content: string, readonly tags: string, readonly attachments: readonly { readonly fileName: string, readonly contentType: string, readonly base64: string, readonly attachmentId?: string }[] }) => { void live.onPublish({
        kind: draft.kind,
        categoryId: draft.categoryId,
        title: draft.title,
        content: draft.content,
        tags: draft.tags.split(/[,，\s]+/u).map((tag: string) => tag.trim()).filter((tag: string) => tag !== ''),
        attachments: draft.attachments,
      }) }}
      onCancel={live.onBack}
    />
  )
}

/**
 * Render the console screen: the topic table over its page.
 * 渲染运营台屏：分页上的话题表格。
 * @param props - the panel's live data and the translator.
 * @returns the element tree.
 */
function ConsoleBranch(props: { readonly live: ForumPanelLive, readonly t: (key: ForumKey) => string }) {
  const live = props.live
  const page = live.data.consolePage
  return (
    <ConsoleTopics
      t={props.t}
      page={page === undefined ? undefined : { rows: page.rows, total: page.total, page: page.page, limit: page.limit }}
      loading={live.data.loading}
      failure={live.data.errorText === undefined ? undefined : 'noPermission'}
      onPage={live.onConsolePage}
      onRefresh={() => live.onConsolePage(page?.page ?? 1)}
      onAction={(action, row) => live.onConsoleAction(action, row)}
      onBack={live.onBack}
      onOpen={row => live.onOpenTopic(row.id)}
    />
  )
}

/**
 * Render one member's profile screen.
 * 渲染一位成员的资料屏。
 * @param props - the panel's live data and the translator.
 * @returns the element tree.
 */
function ProfileBranch(props: { readonly live: ForumPanelLive, readonly t: (key: ForumKey) => string }) {
  const live = props.live
  return (
    <ProfilePage
      t={props.t}
      profile={live.data.profile}
      failure={live.data.errorText === undefined ? undefined : 'unexpected'}
      onBack={live.onBack}
    />
  )
}

/**
 * Render the favourites screen.
 * 渲染收藏屏。
 * @param props - the panel's live data and the translator.
 * @returns the element tree.
 */
function FavoritesBranch(props: { readonly live: ForumPanelLive, readonly t: (key: ForumKey) => string }) {
  const live = props.live
  return (
    <FavoritesPage
      t={props.t}
      items={live.data.favoriteItems}
      failure={live.data.errorText === undefined ? undefined : 'unexpected'}
      onOpen={item => { if (item.kind === 'topic') live.onOpenTopic(item.id) }}
      onBack={live.onBack}
    />
  )
}

/**
 * The accept-answer action for one question.
 *
 * Only a question has an accept action, so the callback is offered only when the loaded topic is
 * one — offering it on a discussion would put an "采纳" button under a reply to an ordinary topic.
 * 一条问题的采纳动作。只有问答才有采纳动作，因此仅当载入的话题是问答时才提供回调。
 * @param fetchImpl - the fetch implementation.
 * @param topicId - the topic id.
 * @param data - the loaded topic.
 * @returns the callback, or `undefined` when this topic cannot accept.
 */
function acceptAnswerAction(
  fetchImpl: typeof fetch,
  topicId: string,
  data: ForumPanelData,
): ((commentId: string) => Promise<void>) | undefined {
  if (data.kind !== 'topic' || data.topic?.qaStatus !== 'unsolved' || topicId === '') return undefined
  return async (commentId: string): Promise<void> => {
    // 采纳走站点自己的路由；失败时抛出，让面板的失败态显示原因而不是静默。
    // Accepting goes through the site's own route; a failure throws so the failure state shows it.
    const response = await fetchImpl(`/forum/api/topic/accept_answer/${encodeURIComponent(topicId)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ commentId }),
    })
    if (!response.ok) throw new Error('采纳失败')
  }
}

