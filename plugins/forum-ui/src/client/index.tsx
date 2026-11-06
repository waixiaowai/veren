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
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
// 类型-only 导入：只为拉取 ui-sidebar 的 SlotMap 合并（`sidebar.panellist` 的唯一合法位置定义在那里）。
// Type-only import: pulls ui-sidebar's SlotMap merge, where `sidebar.panellist` is declared.
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
// 只拉 declaration merge：本文件读 `ctx.locale` 与 `ctx.slots`，而这两个成员由下面两个包的声明提供。
// 纯类型导入在运行时是空的，它的全部作用就是让那两个 `interface Context` 合并进来。
// Type-only, for the declaration merge alone: this file reads `ctx.locale` and `ctx.slots`, and those
// two members come from the declarations below. A type-only import emits nothing at runtime; its
// entire effect is merging those two `interface Context`s in.
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import { en, NS, zh, type ForumKey } from './locales.ts'
import { FeedPage, InboxPage, TopicPage } from './pages.tsx'
import { installStyles } from './styles.ts'
import { useLiveFeed } from './live.ts'
import type { ReplyItem } from './business.tsx'
import type { TopicListItem } from './composite.tsx'
import type { ApiCategory } from './api.ts'
import type { FeedSort } from './toolbar.tsx'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Forum page copy. 论坛页面文案。 */
    forum: ForumKey
  }
}

/** Sidebar and main-panel identity of the page. 页面的侧栏与主面板身份。 */
const PANEL_ID = 'forum' as MainPanelId

/** What the panel renders at any moment: one of the design's page shapes. 面板此刻渲染的形状：设计中的一种页面形状。 */
export interface ForumPanelData {
  readonly kind: 'feed' | 'topic' | 'inbox' | 'console'
  readonly title: string
  /** The topic currently open, so an action can name it. 当前打开的话题，使动作能指名它。 */
  readonly topicId?: string
  readonly topics: readonly TopicListItem[]
  readonly topic?: {
    readonly title: string
    readonly author: string
    readonly body: string
    readonly tags: readonly string[]
    readonly viewCount: number
    readonly likeCount: number
    readonly kind: 'topic' | 'tweet' | 'qa'
    readonly categoryId: string
    readonly createdAt: number
    readonly qaStatus: 'unsolved' | 'solved'
    readonly bounty: number
    readonly replies: readonly ReplyItem[]
  } | undefined
  readonly inbox: {
    readonly unread: number
    readonly messages: readonly {
      readonly id: string
      readonly title: string
      readonly status: 'unread' | 'read'
    }[]
  }
  readonly loading: boolean
  readonly hasMore: boolean
  readonly errorText?: string
}

/** The inject face the slot render fibre receives: plain data and callbacks only. 槽位渲染 fiber 收到的注入面：只有普通数据与回调。 */
/**
 * What the panel's registration hands the component.
 *
 * Only a plain value: the hook that owns the panel's state is called *inside* the component, where
 * it has a render context. A factory that called the hook instead would reset that state on every
 * render, because the component re-renders and the factory runs again.
 * 注册交给组件的东西。
 *
 * 只有一个普通值：拥有面板状态的 hook 在**组件内部**调用，那里它才有渲染上下文。若由工厂调用 hook，每次渲染
 * 组件重绘、工厂再跑一次，那份状态就会被重置。
 */
export interface ForumPanelInjected {
  /** The fetch implementation, bound once outside the render. 在渲染之外绑定一次的 fetch 实现。 */
  readonly fetchImpl: typeof fetch
}

/** What the panel hook answers: the data one screen renders plus the callbacks it needs. 面板 hook 答的东西：一屏的数据与它需要的回调。 */
export interface ForumPanelLive {
  readonly data: ForumPanelData
  readonly canReply: boolean
  readonly onSubmitReply: (body: string) => Promise<void>
  readonly onMarkAllRead: () => Promise<void>
  readonly onLoadMore: () => void
  readonly onOpenTopic: (id: string) => void
  /** Open the member's inbox, which the feed links to. 打开成员收件箱，流页给出了入口。 */
  readonly onOpenInbox: () => void
  /** Return to the feed from a topic. 从话题回到流。 */
  readonly onBack: () => void
  readonly onRetry: () => void
  /** The board tree the toolbar filters by. 工具栏用来筛选的板块树。 */
  readonly categories: readonly ApiCategory[]
  /** Resolve one board id to its name, or `''` when unknown. 把一个板块 id 解析成名字，未知时答 `''`。 */
  readonly categoryNameOf: (categoryId: string) => string
  /** The active sort of the feed. 流当前的排序。 */
  readonly sort: FeedSort
  /** The active board filter, or `''` for all boards. 当前板块筛选，`''` 表示全部。 */
  readonly categoryId: string
  readonly onSort: (sort: FeedSort) => void
  readonly onCategory: (categoryId: string) => void
  /** Reset both filters, used by the filtered-empty state. 重置两个筛选，供「筛选无结果」空态使用。 */
  readonly onClearFilters: () => void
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
  // 注入面只负责递 `fetchImpl` 这个普通值。
  // The hook must be called inside the component: written in the `inject` factory it has no render
  // context of its own, so a `useState` update re-renders the component, `inject` runs again, and
  // the state is reset to its initial value — the data arrives and never shows. The injected face
  // carries `fetchImpl`, a plain value, and nothing else.
  const live = useLiveFeed(props.fetchImpl)
  const t = props.t
  // `t` 穿到每一个会显示文字的页面：组件里的硬编码中文在切换语言时不会变，而 SYS-19 要求的「文案完整」正是
  // 「切换之后每一句话都跟着变」。
  // `t` reaches every page that shows text: a hard-coded Chinese label does not change when the
  // language does, and SYS-19's "complete copy" means every sentence follows the switch.
  if (live.data.kind === 'inbox') {
    return <InboxPage t={t} unread={live.data.inbox.unread} messages={live.data.inbox.messages} onMarkAllRead={live.onMarkAllRead} onBack={live.onBack} />
  }
  if (live.data.kind === 'topic' && live.data.topic !== undefined) {
    return (
      <TopicBranch
        t={t}
        data={live.data}
        topic={live.data.topic}
        canReply={live.canReply}
        categories={live.categories}
        categoryName={live.categoryNameOf(live.data.topic.categoryId)}
        onBack={live.onBack}
        onSubmitReply={live.onSubmitReply}
        onRetry={live.onRetry}
      />
    )
  }
  return (
    <FeedPage
      t={t}
      title={live.data.title === '' ? t('site') : live.data.title}
      topics={live.data.topics}
      loading={live.data.loading}
      hasMore={live.data.hasMore}
      {...live.data.errorText === undefined ? {} : { errorText: live.data.errorText }}
      onLoadMore={live.onLoadMore}
      onOpenInbox={live.onOpenInbox}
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
 * @param props - the loaded data and the callbacks the page needs.
 * @returns the element tree.
 */
function TopicBranch(props: {
  /** 翻译函数。 / The translator. */
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly data: ForumPanelData
  readonly topic: NonNullable<ForumPanelData['topic']>
  readonly canReply: boolean
  readonly categories: readonly ApiCategory[]
  readonly categoryName: string
  readonly onBack: () => void
  readonly onSubmitReply: (body: string) => Promise<void>
  readonly onRetry: () => void
}) {
  const topic = props.topic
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
      categoryName={props.categoryName}
      createdAt={topic.createdAt}
      qaStatus={topic.qaStatus}
      bounty={topic.bounty}
      replies={topic.replies}
      loading={props.data.loading}
      canReply={props.canReply}
      submitting={false}
      {...props.data.errorText === undefined ? {} : { errorText: props.data.errorText }}
      onBack={props.onBack}
      onAccept={acceptAnswerAction(globalThis.fetch.bind(globalThis), props.data.topicId ?? '', props.data)}
      onSubmitReply={props.onSubmitReply}
      onRetry={props.onRetry}
    />
  )
}

/**
 * The accept-answer action for one question.
 *
 * Only a question has an accept action, so the callback is offered only when the loaded topic is
 * one — offering it on a discussion would put an "采纳" button under a reply to an ordinary topic.
 * 一条问题的采纳动作。
 *
 * 只有问答才有采纳动作，因此仅当载入的话题是问答时才提供回调——给讨论话题提供它，会在普通话题的回复下面放一个
 * 「采纳」按钮。
 * @param fetchImpl - the fetch implementation.
 * @param data - the loaded topic.
 * @returns the callback, or `undefined` when this topic cannot accept.
 */
function acceptAnswerAction(
  fetchImpl: typeof fetch,
  topicId: string,
  data: ForumPanelData,
): ((commentId: string) => Promise<void>) | undefined {
  // 只有未解决的问答才有采纳动作。
  // Only an unsolved question has an accept action.
  if (data.kind !== 'topic' || data.topic?.qaStatus !== 'unsolved' || topicId === '') return undefined
  return async (commentId: string): Promise<void> => {
    // 采纳走站点自己的路由；失败时抛出，让面板的失败态显示原因而不是静默。
    // Accepting goes through the site's own route; a failure throws so the panel's failure state
    // shows the reason instead of swallowing it.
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

/**
 * The services this plugin injects: the slot and locale faces.
 * 本插件注入的服务：槽位与语言面。
 */
export const inject = ['slots', 'locale']

/**
 * Apply the plugin.
 *
 * Styles first (a page that flashes unstyled is worse than one that waits), then the
 * dictionaries, then the two registrations. Everything is held by `ctx.effect`, so
 * a disposed plugin leaves no stylesheet and no sidebar entry behind.
 * 先装样式（闪一下无样式的页面比等一会儿更糟），再装字典，然后是这两个注册。一切由 `ctx.effect` 持有，因此被销毁的
 * 插件不会留下样式表或侧栏入口。
 * @param ctx - browser services these contributions read.
 */
export function apply(ctx: Context): void {
  installStyles(ctx)
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'forum-ui:dictionaries')
  const t = ctx.locale.bind(NS)
  // 只绑定一次：`fetch.bind(fetch)` 每次调用都产生新函数，而 `inject` 在每次渲染时被调用，于是 hook 里的
  // `useCallback([fetchImpl])` 与 `useEffect([load])` 每轮都换新，effect 反复触发、数据反复重写，
  // 面板永远停在初始的加载态。把绑定提到渲染之外，依赖才稳定。
  // Bind once: `fetch.bind(fetch)` produces a new function on every call, and `inject` runs on
  // every render — so the hook's `useCallback([fetchImpl])` and `useEffect([load])` changed every
  // round, the effect refired, the data was rewritten, and the panel stayed on its initial
  // loading state. Hoisting the binding out of the render is what makes the dependencies stable.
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
