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

import { useEffect, useState } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
// 类型-only 导入：只为拉取 ui-sidebar 的 SlotMap 合并（`sidebar.panellist` 的唯一合法位置定义在那里）。
// Type-only import: pulls ui-sidebar's SlotMap merge, where `sidebar.panellist` is declared.
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { en, NS, zh, type ForumKey } from './locales.ts'
import { FeedPage, InboxPage, TopicPage } from './pages.tsx'
import { installStyles } from './styles.ts'
import { fetchFeed, type ApiTopicRow } from './api.ts'
import type { ReplyItem } from './business.tsx'
import type { TopicListItem } from './composite.tsx'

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
  readonly topics: readonly TopicListItem[]
  readonly topic?: {
    readonly title: string
    readonly author: string
    readonly body: string
    readonly tags: readonly string[]
    readonly viewCount: number
    readonly qaStatus: 'unsolved' | 'solved'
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
export interface ForumPanelInjected {
  readonly data: ForumPanelData
  readonly canReply: boolean
  readonly onSubmitReply: (body: string) => Promise<void>
  readonly onMarkAllRead: () => Promise<void>
  readonly onLoadMore: () => void
  readonly onOpenTopic: (id: string) => void
  readonly onRetry: () => void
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
export function ForumPanel({ data, canReply, onSubmitReply, onMarkAllRead, onLoadMore, onOpenTopic, onRetry, t }: ForumPanelInjected & { readonly t: (key: ForumKey) => string }) {
  if (data.kind === 'inbox') {
    return <InboxPage unread={data.inbox.unread} messages={data.inbox.messages} onMarkAllRead={onMarkAllRead} />
  }
  if (data.kind === 'topic' && data.topic !== undefined) {
    const topic = data.topic
    return (
      <TopicPage
        title={topic.title}
        author={topic.author}
        body={topic.body}
        tags={topic.tags}
        viewCount={topic.viewCount}
        qaStatus={topic.qaStatus}
        replies={topic.replies}
        loading={data.loading}
        canReply={canReply}
        submitting={false}
        onSubmitReply={onSubmitReply}
        onRetry={onRetry}
      />
    )
  }
  return (
    <FeedPage
      title={data.title === '' ? t('site') : data.title}
      topics={data.topics}
      loading={data.loading}
      hasMore={data.hasMore}
      onLoadMore={onLoadMore}
      onOpen={onOpenTopic}
      onRetry={onRetry}
    />
  )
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
 * The live face: a feed read from the site's own API.
 *
 * A hook rather than a plain factory, because the read is stateful across renders:
 * `useState` holds "not loaded yet" (undefined) apart from "loaded and empty" ([]),
 * which is exactly the difference between a spinner and an honest empty state.
 * 活动面：从站点自己的 API 读到的首页流。
 *
 * 是 hook 而不是普通工厂，因为读取在多次渲染间有状态：`useState` 把「还没加载」（undefined）与「已加载但为空」（[]）
 * 分开，而这正是转圈与诚实空态之间的差别。
 * @param fetchImpl - the fetch implementation (injected so tests need no network).
 * @returns the inject face the panel renders.
 */
function useLiveFeed(fetchImpl: typeof fetch): ForumPanelInjected {
  const [rows, setRows] = useState<readonly TopicListItem[] | undefined>(undefined)
  useEffect(() => {
    const controller = new AbortController()
    void fetchFeed({ fetchImpl, signal: controller.signal }).then(items => {
      if (!controller.signal.aborted) setRows(items.map(toListItem))
    })
    return () => { controller.abort() }
  }, [fetchImpl])
  return {
    data: {
      kind: 'feed',
      title: '',
      topics: rows ?? [],
      inbox: { unread: 0, messages: [] },
      loading: rows === undefined,
      hasMore: false,
    },
    canReply: false,
    onSubmitReply: async () => undefined,
    onMarkAllRead: async () => undefined,
    onLoadMore: () => undefined,
    onOpenTopic: () => undefined,
    onRetry: () => undefined,
  }
}

/**
 * Project one API row onto the component's list item.
 *
 * Only the fields the component declares: the API carries more (kind, qaStatus,
 * bounty, timestamps) and the list does not render them, so passing them through would
 * be a prop the component never reads.
 * 把一条 API 行投影成组件的列表项。只给组件声明过的字段：API 带得更多（kind、qaStatus、bounty、时间戳），而列表
 * 并不渲染它们，透传只会得到一个组件从不读取的属性。
 * @param row - the API row.
 * @returns the list item.
 */
export function toListItem(row: ApiTopicRow): TopicListItem {
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    replyCount: row.replyCount,
    viewCount: row.viewCount,
    tags: row.tags,
    pinned: row.pinned,
  }
}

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
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: PANEL_ID,
    locale: NS,
    inject: () => useLiveFeed(globalThis.fetch.bind(globalThis)),
  }, ForumPanel))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: PANEL_ID,
    order: 20,
    locale: NS,
    label: () => t('site'),
  }, ForumIcon))
}
