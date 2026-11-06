/**
 * The view shapes the Web panel and the application pages consume.
 *
 * A projection, not a row: a list row carries counters the storage row deliberately
 * does not keep, so the two never have to be kept in step. These are the shapes
 * api.md §4 promises, with the design's field names.
 *
 * Web 面板与应用页面消费的视图形状。
 *
 * 这是投影而不是行：列表行带有存储行刻意不保存的计数，因此两者无需保持同步。它们是 api.md §4 承诺的形状，沿用设计的
 * 字段名。
 *
 * @module @veren/forum/views
 */

/** One topic as a list row renders it. 列表行渲染的一个话题。 */
export interface TopicSummaryView {
  readonly id: string
  readonly title: string
  /** A plain-text excerpt of the body, for list cards. 正文的纯文本摘要，供列表卡片使用。 */
  readonly snippet: string
  readonly kind: 'topic' | 'tweet' | 'qa'
  readonly author: string
  readonly categoryId: string
  readonly tags: readonly string[]
  readonly pinned: boolean
  readonly recommended: boolean
  readonly replyCount: number
  readonly viewCount: number
  readonly likeCount: number
  readonly qaStatus: 'unsolved' | 'solved'
  /** Points escrowed on a question, `0` otherwise. 问答托管的积分，其余为 `0`。 */
  readonly bounty: number
  readonly createdAt: number
}

/** One reply as the tree renders it. 树渲染的一条回复。 */
export interface CommentView {
  readonly id: string
  /** `1` answers the post; a reply is one level deeper than the comment it answers, up to the forum's cap. `1` 回答帖子；回复比它回答的评论深一层，直到论坛的上限。 */
  readonly depth: number
  readonly author: string
  readonly body: string
  readonly createdAt: number
  readonly likeCount: number
  /** Direct children, oldest first; empty on a leaf. 直接子回复，最早在前；叶子为空。 */
  readonly replies: readonly CommentView[]
}

/** One topic with its whole reply tree. 一个话题及其完整回复树。 */
export interface TopicDetailView {
  readonly topic: TopicSummaryView
  readonly body: string
  /** Reply-to-unlock body, discussions only. 仅讨论帖的回复可见正文。 */
  readonly hideContent: string
  readonly comments: readonly CommentView[]
}

/** One article as a row renders it. 行渲染的一篇文章。 */
export interface ArticleSummaryView {
  readonly id: string
  readonly title: string
  readonly summary: string
  readonly author: string
  readonly viewCount: number
  readonly replyCount: number
  readonly createdAt: number
}

/** One search hit. 一条检索命中。 */
export interface SearchHit {
  readonly kind: 'topic' | 'article' | 'member'
  readonly id: string
  readonly title: string
  readonly snippet: string
}

/** The arguments one catalog read takes. 一次目录读取的参数。 */
export interface CatalogQuery {
  readonly boardId?: string | undefined
  readonly keyword?: string | undefined
  readonly tag?: string | undefined
  readonly sort?: 'heat' | 'new' | 'views' | undefined
  readonly cursor?: string | undefined
}

/** The sorts the catalog offers, in display order. 目录提供的排序，按展示顺序。 */
export const CATALOG_SORTS = ['heat', 'new', 'views'] as const

/** One catalog ordering. 一种目录排序。 */
export type CatalogSort = (typeof CATALOG_SORTS)[number]
