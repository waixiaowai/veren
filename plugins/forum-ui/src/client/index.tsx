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
import { panelScreen } from './panel-branches.tsx'
import { installStyles } from './styles.ts'
import { useLiveFeed } from './live.ts'
import { PANEL_ID, type ForumPanelInjected } from './panel-types.ts'

/**
 * The header naming the host page session a write acts for.
 *
 * Must match `FORUM_SESSION_HEADER` in `@veren/forum`'s person seam: the
 * server resolves the agent-person binding from this session id, and refuses a
 * write that carries none with the structured code 1005.
 * 指明一次写入所代表的宿主页面会话的请求头。必须与 `@veren/forum` 身份接缝里的 `FORUM_SESSION_HEADER` 一致：
 * 服务端由这个会话 id 解析智能体人绑定，缺失时以结构化码 1005 拒绝写入。
 */
export const FORUM_SESSION_HEADER = 'x-forum-session-id'

/**
 * Wrap fetch so every forum request names the page session it acts for.
 *
 * A single wrapper keeps the header out of the five API modules and their
 * signatures. An empty session id is still sent as an empty header: the server
 * then answers 1005 instead of the request looking malformed.
 * 包一层 fetch，使每个论坛请求都指明它所代表的页面会话。单一包装让这个头不进入五个 API 模块及其签名。
 * 会话 id 为空时仍发送空头：服务端于是回答 1005，而不是让请求看起来格式错误。
 * @param fetchImpl - the bound host fetch.
 * @param sessionId - the framework-resolved page session id, or `''`.
 * @returns a fetch carrying the header.
 */
export function withSessionHeader(fetchImpl: typeof fetch, sessionId: string): typeof fetch {
  return (input, init) => fetchImpl(input, {
    ...init,
    headers: { ...Object.fromEntries(new Headers(init?.headers).entries()), [FORUM_SESSION_HEADER]: sessionId },
  })
}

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
 * The sidebar icon: a speech bubble drawn with `currentColor`, so it follows the theme.
 * 侧栏图标：用 `currentColor` 画的对话气泡，因此跟随主题。
 */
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
    // `main` is a root-scoped slot, so the framework supplies no `sessionId`
    // prop here. The forum therefore carries an empty session header and the
    // server refuses writes with the structured code 1005 until the panel is
    // moved to a session-maybe child slot (see the integration contract).
    // `main` 是 root 作用域槽位，框架不会在这里提供 `sessionId` 属性。因此论坛暂携带空的会话头，
    // 服务端以结构化码 1005 拒绝写入，直到面板被迁到 session-maybe 子槽（见集成契约）。
    inject: () => ({ fetchImpl: withSessionHeader(fetchImpl, '') }),
  }, ForumPanel))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: PANEL_ID,
    order: 20,
    locale: NS,
    label: () => t('site'),
  }, ForumIcon))
}
