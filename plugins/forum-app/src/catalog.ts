/**
 * The forum's page catalogue: what the design lists, translated into this host's
 * application framework.
 *
 * product.md enumerates three product ends and roughly forty pages. That list was
 * written for a site with its own router and its own shell; this host has neither —
 * it has applications and page sessions. The mapping is therefore explicit: an
 * application per product end, and one page per *task* a page is actually good for,
 * with the surfaces that only make sense on a server (session cookies, per-page URL
 * state, the console's table chrome) left to the Web client.
 *
 * 论坛的页面目录：设计的清单，翻译成本宿主应用框架下的形状。
 *
 * product.md 列了三个产品端与大约四十个页面。那张清单是为拥有自己路由与外壳的站点写的；而本宿主两者都没有——它有应用
 * 与会话页面。因此映射是显式的：每个产品端一个应用，每个页面按它**真正擅长做的事**对应，而只在服务端才有意义的面
 * （会话 Cookie、按页的 URL 状态、运营台的表格外观）留给 Web 客户端。
 *
 * @module @veren/forum-app/catalog
 */

import type { AppId, ApplicationDefinition, PageKey } from '@veren/app-registry'

/** One page the forum application registers (api.md routes, one page each). 论坛应用登记的一个页面（对应 api.md 的一条路由）。 */
export interface ForumPage {  /** The page key inside the application; also the last URL segment. 应用内的页面键；也是最后一段 URL。 */
  readonly key: string
  /** The path after `/apps/forum`, with `:param` segments. `/apps/forum` 之后的路径，可含 `:param` 段。 */
  readonly path: string
  readonly title: string
  /** The design chapter this page implements, for traceability. 本页实现的设计章节，用于追溯。 */
  readonly chapter: string
  /** Whether the page is the application's entry. 该页是否是应用入口。 */
  readonly entry: boolean
}

/** The application id; the URL prefix `/apps/forum` and the tool prefix follow it. 应用 id；`/apps/forum` 前缀与工具前缀随之。 */
export const FORUM_APP_ID = 'forum'

/** The application's entry page key. 应用入口页键。 */
export const FORUM_ENTRY_KEY = 'home'

/**
 * Every page the forum application registers.
 *
 * Ordered as a reader meets them: the home feed, then the content pages, then the
 * member's own pages, then the console. The installer is deliberately absent — it
 * runs before there is a session, so it cannot be a page session.
 * 论坛应用登记的每一个页面。顺序就是读者遇到的顺序：首页流、内容页、成员自己的页、最后运营台。安装引导刻意不在其中——
 * 它运行在任何会话存在之前，因此它不可能是页面会话。
 */
export const FORUM_PAGES: readonly ForumPage[] = [
  { key: 'home', path: '/', title: '首页', chapter: 'product §2 首页', entry: true },
  { key: 'topics', path: '/topics', title: '话题列表', chapter: 'product §2 话题列表', entry: false },
  { key: 'topic', path: '/topic/:id', title: '话题详情', chapter: 'product §2 话题详情', entry: false },
  { key: 'compose', path: '/topic/create', title: '发布话题', chapter: 'product §2 发布话题', entry: false },
  { key: 'articles', path: '/articles', title: '文章列表', chapter: 'product §2 文章列表', entry: false },
  { key: 'article', path: '/article/:id', title: '文章详情', chapter: 'product §2 文章详情', entry: false },
  { key: 'search', path: '/search', title: '搜索', chapter: 'product §2 搜索', entry: false },
  { key: 'tasks', path: '/tasks', title: '任务中心', chapter: 'product §2 任务中心', entry: false },
  { key: 'messages', path: '/user/messages', title: '我的消息', chapter: 'product §3 我的消息', entry: false },
  { key: 'favorites', path: '/user/favorites', title: '我的收藏', chapter: 'product §3 我的收藏', entry: false },
  { key: 'dashboard', path: '/dashboard', title: '运营概览', chapter: 'product §4 概览', entry: false },
  { key: 'dashboard-topics', path: '/dashboard/topics', title: '话题管理', chapter: 'product §4 话题管理', entry: false },
  { key: 'dashboard-users', path: '/dashboard/users', title: '成员管理', chapter: 'product §4 成员管理', entry: false },
  { key: 'dashboard-reports', path: '/dashboard/user-reports', title: '举报处理', chapter: 'product §4 举报处理', entry: false },
  { key: 'dashboard-settings', path: '/dashboard/settings', title: '站点设置', chapter: 'product §4 站点设置', entry: false },
]

/**
 * The application definition the app catalog renders.
 *
 * The `instructions` line is the PAGE block's app-level note; every capability it
 * names is a page this package really registers, because a note that promises a
 * page which does not exist is worse than no note at all.
 * 应用目录渲染的应用定义。`instructions` 那行是 PAGE 块的应用级说明；它点名的每一项能力都是本包真正登记的页面，因为
 * 一条承诺了不存在的页面的说明比没有说明更糟。
 */
export const FORUM_APP_DEFINITION: ApplicationDefinition = {
  id: FORUM_APP_ID as AppId,
  name: '论坛',
  description: '一个可自托管的社区站点：话题、文章、问答、回复与采纳、点赞收藏关注签到、任务成长、站内信，'
    + '以及一个可审计的运营台。',
  // 字面量与常量并列：审计按静态分析读这一行，而注册按常量取值，用例守住两者一致。
  // The literal sits beside the constant: the audit reads this line by static analysis, the
  // registration reads the constant, and a test keeps the two equal.
  entry: 'home' as PageKey,
  instructions: '论坛站点的页面与会话一一对应：首页与列表页负责浏览与发布，话题详情页负责阅读、回复、采纳与投票，'
    + '运营台的页面负责治理与配置。所有写入以当前会话的主体名义进行，主体只来自会话，永不来自页面参数。',
  toolPrefix: FORUM_APP_ID,
}

/**
 * Find one page by its key.
 * @param key - the page key.
 * @returns the page, or `undefined`.
 */
export function pageOf(key: string): ForumPage | undefined {
  return FORUM_PAGES.find(page => page.key === key)
}

/**
 * Build the absolute URL prefix of one page inside the application.
 * @param key - the page key.
 * @returns the URL prefix, or `undefined` when the key is unknown.
 */
export function urlPrefixOf(key: string): string | undefined {
  const page = pageOf(key)
  if (page === undefined) return undefined
  return `/apps/${FORUM_APP_ID}${page.path}`
}
