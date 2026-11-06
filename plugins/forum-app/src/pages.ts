/** @jsxRuntime automatic @jsxImportSource @veren/prompt-core */
/**
 * The pages module: the page bodies and their metadata, grouped by product end.
 *
 * product.md separates the community end from the operator end, and the split shows
 * up here as two files: one for browsing, one for the member's own pages and the
 * console. Both take their metadata from the same catalogue, so a page cannot exist
 * in one place and be missing in the other.
 *
 * Two catalogue entries are deliberately unregistered, and the rule is stated once
 * here rather than left to be rediscovered: `compose` is a create form the client
 * renders (a Markdown body cannot host an editor), and `tasks` is the growth
 * module's task board, which the panel renders from its own data. Registering a
 * placeholder page for either would put a dead end in the session list.
 *
 * 页面模块：页面正文与元数据，按产品端分组。
 *
 * product.md 把社区端与运营端分开，这个分界在这里表现为两个文件：一个负责浏览，一个负责成员自己的页面与运营台。两者都
 * 从同一份目录取元数据，因此一个页面不可能只存在于一处而在另一处缺失。
 *
 * 有两个目录条目刻意不登记，这条规则写在这里而不是留给别人重新发现：`compose` 是由客户端渲染的创建表单（Markdown 正文
 * 承载不了编辑器），`tasks` 是成长模块的任务面板，由面板用自己的数据渲染。为它们登记占位页只会在会话列表里留下死胡同。
 *
 * @module @veren/forum-app/pages
 */

import type { ComponentPageMeta, PageFC } from '@veren/prompt-page'
import { FORUM_APP_ID, FORUM_PAGES, type ForumPage } from './catalog.ts'
import {
  ArticleDetailPage, ArticleListPage, HomePage, SearchPage, TopicDetailPage, TopicListPage,
} from './pages-browse.tsx'
import { TasksPage } from './pages-extended.tsx'
import {
  DashboardReportsPage, DashboardSettingsPage, DashboardTopicsPage, DashboardUsersPage,
  FavoritesPage, MessagesPage, OverviewPage,
} from './pages-member.tsx'

/** One page registered with its body: the pairing the registrar consumes. 一个已登记页面的正文配对：登记器消费的形状。 */
export interface PagePair {
  readonly body: PageFC<Record<string, string>>
  readonly meta: ComponentPageMeta<Record<string, string>>
}

/**
 * Build one page's metadata from its catalogue entry.
 *
 * Derived rather than written out, because a hand-written `url` that drifts from the
 * catalogue is a page that 404s with no compile error.
 * 由目录条目派生一页的元数据。派生而不是手写，因为手写且与目录漂移的 `url` 是一条 404 却没有编译错误的页面。
 * @param key - the page key in the catalogue.
 * @param instructions - what this page offers the model.
 * @param writes - whether the page can change the site.
 * @returns the metadata the registrar takes.
 */
function metaOf(key: string, instructions: string, writes: boolean): ComponentPageMeta<Record<string, string>> {
  const page = entryOf(key)
  return {
    name: page.key,
    url: `/apps/${FORUM_APP_ID}${page.path}`,
    description: `${page.title}（${page.chapter}）`,
    instructions,
    writes,
  }
}

/**
 * Look up one catalogue entry, failing loudly when it is missing.
 * @param key - the page key.
 * @returns the entry.
 */
function entryOf(key: string): ForumPage {
  const page = FORUM_PAGES.find(candidate => candidate.key === key)
  if (page === undefined) throw new Error(`[forum-app] page ${key} is not in the catalogue`)
  return page
}

/** The browsing pages, each paired with its body. 浏览类页面，各与正文配对。 */
export const BROWSE_PAGES: readonly PagePair[] = [
  { body: HomePage, meta: metaOf('home', '首页：站点的最新话题流。每行带话题编号，可用于打开详情或回复。', false) },
  { body: TopicListPage, meta: metaOf('topics', '话题列表：按热度与发布时间列出话题。', false) },
  { body: TopicDetailPage, meta: metaOf('topic', '话题详情：正文、标签、问答状态与多级回复树。每行带编号，采纳与回复都以编号为目标。', false) },
  { body: ArticleListPage, meta: metaOf('articles', '文章列表：站点的长文。', false) },
  { body: ArticleDetailPage, meta: metaOf('article', '文章详情：标题、作者与正文。', false) },
  { body: SearchPage, meta: metaOf('search', '搜索：在 URL 上带 `?q=关键词` 检索话题、文章与成员。', false) },
  { body: TasksPage, meta: metaOf('tasks', '任务中心：站点的积分任务、周期与奖励。', false) },
]

/** The member and console pages, each paired with its body. 成员与运营台页面，各与正文配对。 */
export const MEMBER_PAGES: readonly PagePair[] = [
  { body: MessagesPage, meta: metaOf('messages', '我的消息：发给当前会话主体的站内信与未读数。', false) },
  { body: FavoritesPage, meta: metaOf('favorites', '我的收藏：当前会话主体收藏的内容。', false) },
  { body: OverviewPage, meta: metaOf('dashboard', '运营概览：指标、待办与最近内容。需要 `dashboard.view`。', false) },
  { body: DashboardTopicsPage, meta: metaOf('dashboard-topics', '话题管理：分页的话题列表，只读；审核与删除的接口尚未实现。需要 `dashboard.topic.view`。', false) },
  { body: DashboardUsersPage, meta: metaOf('dashboard-users', '成员管理：分页的成员列表，只读；禁言与改密的接口尚未实现。需要 `dashboard.user.view`。', false) },
  { body: DashboardReportsPage, meta: metaOf('dashboard-reports', '举报处理：待处理与已处理的举报列表，只读；裁决接口尚未实现。需要 `dashboard.userReport.view`。', false) },
  { body: DashboardSettingsPage, meta: metaOf('dashboard-settings', '站点设置：读取公开配置（标题、描述、内容模块开关），只读；其余分区与写入接口尚未实现。需要 `dashboard.setting.view`。', false) },
]

/** Pages the catalogue names but this application deliberately does not register. 目录点名但本应用刻意不登记的页面。 */
export const UNREGISTERED_EXPLICITLY: readonly string[] = ['compose']

/** Every page the application registers, in catalogue order. 应用登记的每个页面，按目录顺序。 */
export const ALL_PAGES: readonly PagePair[] = [...BROWSE_PAGES, ...MEMBER_PAGES]
