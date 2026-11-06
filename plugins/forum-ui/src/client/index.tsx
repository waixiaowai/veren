/**
 * The forum's browser half: one sidebar entry and one site page.
 *
 * The page is a full site shell rendered inside the host's main panel. It reads from
 * the site's own plain JSON API — never from a database, never from a service object
 * it does not have — and it renders in the host's locale, theme and slot system, so it
 * looks like the application it lives in rather than like a site bolted onto it.
 *
 * 论坛的浏览器半边：一个侧栏入口与一个站点页面。
 *
 * 页面是渲染在宿主主面板里的完整站点外壳。它从站点自己的纯 JSON API 读取——从不直接访问数据库，也从不访问它并不拥有的
 * 服务对象——并且渲染在宿主的语言、主题与槽位体系里，因此它看起来像它所处的那个应用，而不是一个被硬接上去的站点。
 *
 * @module @veren/forum-ui/client
 */

import type { Context } from '@deepseek-ai/cordis'
// 类型-only 导入：只为拉取 ui-sidebar 的 SlotMap 合并（`sidebar.panellist` 的唯一合法位置定义在那里）。
// Type-only import: pulls ui-sidebar's SlotMap merge, where `sidebar.panellist` is declared.
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
// 只拉 declaration merge：本文件读 `ctx.locale` 与 `ctx.slots`。
// Type-only, for the declaration merge alone.
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import { en, NS, zh, type ForumKey } from './locales.ts'
import { FeedPage, FavoritesPage, InboxPage, ProfilePage, TopicPage } from './pages.tsx'
import { ComposePage, SearchPage } from './pages.tsx'
import { ConsoleTopics } from './page-console.tsx'
import { installStyles } from './styles.ts'
import { useLiveFeed } from './live.ts'
import { PANEL_ID, type ForumPanelData, type ForumPanelInjected, type ForumPanelLive } from './panel-types.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Forum page copy. 论坛页面文案。 */
    forum: ForumKey
  }
}

/**
 * The panel component: it renders, it never fetches.
 *
 * The inject face's fields arrive at the top level of the props, not under an
 * `injected` key — the slot system spreads them — so this signature names the ones it
 * reads and lets the rest pass through.
 * 面板组件：它只渲染，从不去取数。注入面的字段位于 props 顶层而不是 `injected` 键下——槽位系统会把它们摊平——因此本
 * 签名点明它读取的那几个，其余原样通过。
 * @param props - the inject face plus the bound translator.
 * @returns the page.
 */
export function ForumPanel(props: ForumPanelInjected & { readonly t: (key: ForumKey) => string; readonly fetchImpl: typeof fetch }) {
  // hook 必须在组件内调用：写在 `inject` 工厂里时，它没有自己的渲染上下文，`useState` 更新后组件重新渲染、
  // `inject` 再被调用一次，状态于是被重置回初始值——数据取到了却永远显示不出来。
  // The hook must be called inside the component: written in the `inject` factory it has no render
  // context of its own, so a `useState` update re-renders the component, `inject` runs again, and
  // the state is reset to its initial value — the data arrives and never shows.
  const live = useLiveFeed(props.fetchImpl)
  // 面板是唯一的滚动容器：宿主把中间列裁掉溢出，没有它长页面既不能滚也看不到滚动条。
  // The panel is the only scroll container: the host clips the centre column's overflow, so
  // without it a long page neither scrolls nor shows a scrollbar.
  return (
    <div className="forum-panel">
      {panelScreen(live, props.t)}
    </div>
  )
}

/**
 * Pick the screen the panel renders: inbox, one topic, or the feed.
 * 选择面板渲染的那一屏：收件箱、一条话题，或首页流。
 * @param live - the panel's live data and callbacks.
 * @param t - the bound translator.
 * @returns the branch element.
 */
function panelScreen(live: ForumPanelLive, t: (key: ForumKey) => string) {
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
      onSubmit={(draft: { readonly kind: 'topic' | 'tweet' | 'qa', readonly categoryId: string, readonly title: string, readonly content: string, readonly tags: string }) => { void live.onPublish({
        kind: draft.kind,
        categoryId: draft.categoryId,
        title: draft.title,
        content: draft.content,
        tags: draft.tags.split(/[,，\s]+/u).map((tag: string) => tag.trim()).filter((tag: string) => tag !== ''),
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

/** The sidebar icon: a speech bubble drawn with `currentColor`, so it follows the theme. 侧栏图标：用 `currentColor` 画的对话气泡，因此跟随主题。 */
function ForumIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M2.5 3.5h11v8h-6l-3 2.5v-2.5h-2z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M5 6.5h6M5 9h4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  )
}

/** The services this plugin injects: the slot and locale faces. 本插件注入的服务：槽位与语言面。 */
export const inject = ['slots', 'locale']

/**
 * Apply the plugin.
 *
 * Styles first (a page that flashes unstyled is worse than one that waits), then the
 * dictionaries, then the two registrations. Everything is held by `ctx.effect`, so
 * a disposed plugin leaves no stylesheet and no sidebar entry behind.
 * 先装样式，再装字典，然后是这两个注册。一切由 `ctx.effect` 持有，因此被销毁的插件不会留下样式表或侧栏入口。
 * @param ctx - browser services these contributions read.
 */
export function apply(ctx: Context): void {
  installStyles(ctx)
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'forum-ui:dictionaries')
  const t = ctx.locale.bind(NS)
  // 只绑定一次：`fetch.bind(fetch)` 每次调用都产生新函数，而 `inject` 在每次渲染时被调用，于是 hook 里的
  // `useCallback([fetchImpl])` 与 `useEffect([load])` 每轮都换新，effect 反复触发、数据反复重写。
  // Bind once: a per-call bind changes the hook's dependencies on every render.
  const fetchImpl = globalThis.fetch.bind(globalThis)
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: PANEL_ID,
    locale: NS,
    inject: () => ({ fetchImpl }),
  }, ForumPanel))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: PANEL_ID,
    order: 20,
    locale: NS,
    label: () => t('site'),
  }, ForumIcon))
}
