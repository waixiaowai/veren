/**
 * The panel's data contracts: what one screen shows, what the hook answers, and what
 * the registration injects.
 *
 * Types live apart from the component so the hook, the mapping and the pages can import
 * them without importing the registration ceremony (styles, slots, dictionaries), and so
 * the component file stays a render function rather than a type catalogue.
 *
 * 面板的数据契约：一屏显示什么、hook 答什么、注册注入什么。
 *
 * 类型与组件分开放，使 hook、映射与页面无需引入注册仪式（样式、槽位、字典）即可引用它们，也让组件文件保持为渲染函数而不是
 * 类型目录。
 *
 * @module @veren/forum-ui/client/panel-types
 */

import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { ApiCategory } from './api.ts'
import type { ReplyItem } from './reply-tree.ts'
import type { TopicListItem } from './composite.tsx'
import type { FeedSort } from './toolbar.tsx'

/** Sidebar and main-panel identity of the page. 页面的侧栏与主面板身份。 */
export const PANEL_ID = 'forum' as MainPanelId

/** What the panel renders at any moment: one of the design's page shapes. 面板此刻渲染的形状：设计中的一种页面形状。 */
export interface ForumPanelData {
  readonly kind: 'feed' | 'topic' | 'inbox' | 'console' | 'search' | 'compose' | 'profile' | 'favorites'
  readonly title: string
  /** The topic currently open, so an action can name it. 当前打开的话题，使动作能指名它。 */
  readonly topicId?: string
  readonly topics: readonly TopicListItem[]
  /** The search hits, on the search screen only. 搜索命中，仅搜索屏使用。 */
  readonly hits?: readonly { readonly kind: 'topic' | 'article' | 'member', readonly id: string, readonly title: string, readonly snippet: string }[]
  /** The console's page of rows and pager facts, on the console screen only. 运营台的一页行与分页事实，仅运营台屏使用。 */
  readonly consolePage?: {
    readonly rows: readonly { readonly id: string, readonly title: string, readonly author: string, readonly kind: 'topic' | 'tweet' | 'qa', readonly status: 'published' | 'pending' | 'deleted', readonly replyCount: number, readonly viewCount: number, readonly createdAt: number }[]
    readonly total: number
    readonly page: number
    readonly limit: number
  }
  /** The profile on the profile screen only. 仅资料屏使用的资料。 */
  readonly profile?: {
    readonly id: string
    readonly username: string
    readonly nickname: string
    readonly score: number
    readonly level: number
    readonly topicCount: number
    readonly commentCount: number
    readonly createTime: number
  }
  /** The favourites on the favourites screen only. 仅收藏屏使用的收藏。 */
  readonly favoriteItems?: readonly { readonly id: string, readonly kind: 'topic' | 'article', readonly title: string, readonly savedAt: number, readonly available: boolean }[]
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

/** What the panel's registration hands the component. 注册交给组件的东西。 */
export interface ForumPanelInjected {
  /** The fetch implementation, bound once outside the render. 在渲染之外绑定一次的 fetch 实现。 */
  readonly fetchImpl: typeof fetch
}

/** What the panel hook answers: the data one screen renders plus the callbacks it needs. 面板 hook 答的东西：一屏的数据与它需要的回调。 */
export interface ForumPanelLive {
  readonly data: ForumPanelData
  readonly canReply: boolean
  readonly onSubmitReply: (body: string, parentId?: string) => Promise<boolean>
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
  /** Open the compose screen. 打开发布屏。 */
  readonly onCompose: () => void
  /** Publish the composed draft; answers whether the site took it. 发布草稿；答出站点是否收下。 */
  readonly onPublish: (draft: { readonly kind: 'topic' | 'tweet' | 'qa', readonly categoryId: string, readonly title: string, readonly content: string, readonly tags: readonly string[], readonly attachments?: readonly { readonly fileName: string, readonly contentType: string, readonly base64: string, readonly attachmentId?: string }[] }) => Promise<boolean>
  /** React to the open topic: like or favorite, with its reverse. 对打开的话题表态：点赞或收藏，含取消。 */
  readonly onReact: (action: 'like' | 'unlike' | 'favorite' | 'unfavorite') => Promise<boolean>
  /** Open the search screen. 打开搜索屏。 */
  readonly onSearch: () => void
  /** Run one search; answers whether it produced hits. 执行一次搜索；答出是否有命中。 */
  readonly onSearchRun: (keyword: string) => Promise<boolean>
  /** Open one search hit. 打开一条搜索命中。 */
  readonly onOpenHit: (hit: { readonly kind: 'topic' | 'article' | 'member', readonly id: string }) => void
  /** Open the console and read its first page. 打开运营台并读它的第一页。 */
  readonly onConsole: () => void
  /** Move the console to another page. 把运营台移到另一页。 */
  readonly onConsolePage: (page: number) => void
  /** Run one moderation action on one row, then re-read the page. 对一行执行一次运营动作，然后重读本页。 */
  readonly onConsoleAction: (action: 'recommend' | 'sticky' | 'solve' | 'delete' | 'restore', row: { readonly id: string }) => Promise<boolean>
  /** Open one member's profile. 打开一位成员的资料页。 */
  readonly onProfile: (memberId: string) => void
  /** Open the caller's favourites. 打开调用方的收藏。 */
  readonly onFavorites: () => void
}
