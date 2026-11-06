/**
 * The read side: real rows projected into the shapes the pages consume.
 *
 * Every function here is `rows → view`. That is the whole job, and keeping it that
 * narrow is what lets the read paths be tested against fixtures instead of a database,
 * and lets the service stay a thin binding of settings to these calls.
 *
 * The status filters are the design's, not a convenience: published content is status
 * `0`, and a soft-deleted (`1`) or pending-review (`2`) row must never appear in a
 * catalog a guest reads.
 *
 * 读侧：真实行投影成页面消费的形状。
 *
 * 这里每个函数都是 `rows → view`。这就是全部职责，而保持它这么窄，正是读路径可以用夹具而不是数据库测试、并且服务能
 * 保持为「设置到这些调用」的薄绑定的原因。
 *
 * 状态过滤是设计规定的，不是便利：已发布内容是状态 `0`，软删除（`1`）或待审核（`2`）的行绝不能出现在访客读取的目录里。
 *
 * @module @veren/forum/read-models
 */

import type {
  ArticleSummaryView, CommentView, SearchHit, TopicDetailView, TopicSummaryView,
} from './views.ts'

/** The published status code. 已发布状态码。 */
const PUBLISHED = 0

/** One stored topic row, as the ORM returns it. 一条存储的话题行，按 ORM 返回的形状。 */
export interface TopicRow {
  readonly id: string
  readonly title: string
  readonly kind: string
  readonly author_id: string
  readonly category_id: string
  readonly content: string
  readonly hide_content: string
  readonly sticky: boolean
  readonly recommend: boolean
  readonly comment_count: number
  readonly view_count: number
  readonly like_count: number
  readonly qa_status: string
  readonly bounty_score: number
  readonly status: number
  readonly create_time: number
}

/** One stored comment row. 一条存储的评论行。 */
export interface CommentRow {
  readonly id: string
  /** The entity kind the comment hangs off; comments are polymorphic per data.md. 评论挂靠的实体类型；按 data.md 评论是多态的。 */
  readonly entity_type: string
  /** The entity the comment hangs off (a topic or an article id). 评论挂靠的实体编号（话题或文章）。 */
  readonly entity_id: string
  readonly parent_id: string
  readonly depth: number
  readonly author_id: string
  readonly content: string
  readonly like_count: number
  readonly status: number
  readonly create_time: number
}

/** One stored article row. 一条存储的文章行。 */
export interface ArticleRow {
  readonly id: string
  readonly title: string
  readonly summary: string
  readonly author_id: string
  readonly view_count: number
  readonly comment_count: number
  readonly status: number
  readonly create_time: number
}

/**
 * Whether a row is visible to a catalog reader.
 * @param row - any row carrying a status.
 * @returns true for published rows only.
 */
export function isPublished(row: { readonly status?: unknown }): boolean {
  return Number(row.status ?? PUBLISHED) === PUBLISHED
}

/**
 * Project one topic row into a list row.
 *
 * Tags are absent from the row on purpose: the design keeps them in their own join
 * table, so a caller that needs them passes them in rather than this function
 * pretending to know them.
 * 把一条话题行投影成列表行。行里刻意没有标签：设计把它们放在自己的关联表里，因此需要它们的调用方自己传入，而不是让本函数
 * 假装知道。
 * @param row - the stored topic row.
 * @param tags - the topic's tag names.
 * @returns the list row.
 */
export function topicSummaryOf(row: TopicRow, tags: readonly string[] = []): TopicSummaryView {
  return {
    id: String(row.id),
    title: String(row.title),
    // 列表卡片需要一段能读的摘录；正文可能带标记，因此先剥离再截断，长度与搜索片段一致。
    // The list card needs a readable excerpt; bodies may carry markup, so strip it before
    // truncating, at the same length as the search snippet.
    snippet: snippetOf(String(row.content ?? '')),
    kind: asKind(row.kind),
    author: String(row.author_id),
    categoryId: String(row.category_id),
    tags,
    pinned: Boolean(row.sticky),
    recommended: Boolean(row.recommend),
    replyCount: Number(row.comment_count ?? 0),
    viewCount: Number(row.view_count ?? 0),
    likeCount: Number(row.like_count ?? 0),
    qaStatus: row.qa_status === 'solved' ? 'solved' : 'unsolved',
    bounty: Number(row.bounty_score ?? 0),
    createdAt: Number(row.create_time ?? 0),
  }
}

/**
 * Narrow a stored kind to the three the design publishes.
 * @param kind - the stored value.
 * @returns the narrowed kind, defaulting to a discussion.
 */
function asKind(kind: string): TopicSummaryView['kind'] {
  return kind === 'tweet' || kind === 'qa' ? kind : 'topic'
}

/**
 * Build a reply tree from flat comment rows.
 *
 * Two passes: index every node, then attach children. A single pass would need the
 * parent to exist already, and comment ordering is not guaranteed by the query.
 * 从扁平的评论行构建回复树。两遍：先索引每个节点，再挂接子节点。单遍需要父节点已存在，而查询并不保证评论顺序。
 * @param rows - the stored comment rows, already filtered to published.
 * @returns the top-level replies, oldest first, each with its own tree.
 */
export function commentTreeOf(rows: readonly CommentRow[]): readonly CommentView[] {
  const nodes = new Map<string, { view: CommentView, children: CommentView[] }>()
  for (const row of rows) nodes.set(String(row.id), { view: commentViewOf(row), children: [] })
  const roots = attachChildren(rows, nodes)
  for (const node of nodes.values()) {
    ;(node.view as { replies: readonly CommentView[] }).replies = [...node.children]
      .sort((left, right) => left.createdAt - right.createdAt)
  }
  return roots.sort((left, right) => left.createdAt - right.createdAt)
}

/**
 * Project one stored comment row onto the view.
 * @param row - the stored row.
 * @returns the view, with an empty reply list.
 */
function commentViewOf(row: CommentRow): CommentView {
  return {
    id: String(row.id),
    depth: row.depth === 2 ? 2 : 1,
    author: String(row.author_id),
    body: String(row.content),
    createdAt: Number(row.create_time ?? 0),
    likeCount: Number(row.like_count ?? 0),
    replies: [],
  }
}

/**
 * Attach each node to the parent it names, answering the top-level ones.
 *
 * A reply whose parent is missing is kept as a root rather than dropped: a reply that exists
 * but is unreachable is a defect an operator should see, not one to hide.
 * 把每个节点挂到它指名的父节点上，并给出顶层那些。父节点缺失的回复保留为根而不是丢弃：一条存在却无法到达的回复是
 * 运营者应当看见的缺陷，而不是该被藏起来的东西。
 * @param rows - the stored rows, for their parent ids.
 * @param nodes - the indexed nodes.
 * @returns the top-level replies.
 */
function attachChildren(
  rows: readonly CommentRow[],
  nodes: Map<string, { view: CommentView, children: CommentView[] }>,
): CommentView[] {
  const roots: CommentView[] = []
  for (const row of rows) {
    const node = nodes.get(String(row.id))
    if (node === undefined) continue
    const parent = nodes.get(String(row.parent_id))
    if (parent === undefined) {
      roots.push(node.view)
      continue
    }
    parent.children.push(node.view)
  }
  return roots
}

/**
 * Project one topic row and its replies into the detail view.
 * @param row - the stored topic row.
 * @param comments - the topic's published comment rows.
 * @param tags - the topic's tag names.
 * @returns the detail view.
 */
export function topicDetailOf(
  row: TopicRow,
  comments: readonly CommentRow[],
  tags: readonly string[] = [],
): TopicDetailView {
  return {
    topic: topicSummaryOf(row, tags),
    body: String(row.content ?? ''),
    hideContent: String(row.hide_content ?? ''),
    comments: commentTreeOf(comments),
  }
}

/**
 * Project one article row into a list row.
 * @param row - the stored article row.
 * @returns the article row.
 */
export function articleSummaryOf(row: ArticleRow): ArticleSummaryView {
  return {
    id: String(row.id),
    title: String(row.title),
    summary: String(row.summary ?? ''),
    author: String(row.author_id),
    viewCount: Number(row.view_count ?? 0),
    replyCount: Number(row.comment_count ?? 0),
    createdAt: Number(row.create_time ?? 0),
  }
}

/**
 * Project rows into search hits, keeping the order the caller asked for.
 * @param rows - the rows already ordered by relevance.
 * @param kind - what kind of record these are.
 * @param snippetOf - renders the body excerpt.
 * @returns the hits.
 */
export function searchHitsOf(
  rows: readonly { readonly id: string, readonly title: string, readonly content?: string }[],
  kind: SearchHit['kind'],
  snippetOfContent: (content: string) => string = snippetOf,
): readonly SearchHit[] {
  return rows.map(row => ({
    kind,
    id: String(row.id),
    title: String(row.title),
    snippet: snippetOfContent(String(row.content ?? '')),
  }))
}

/**
 * Render a short plain-text excerpt, stripping the markup a body may carry.
 *
 * Shared by search hits and list cards so both read at the same length and neither
 * leaks Markdown syntax into a card.
 * 把正文渲染成短的纯文本摘录，剥离正文可能携带的标记。
 *
 * 搜索命中与列表卡片共用它，使两者长度一致，也不会把 Markdown 语法漏进卡片。
 * @param content - the body.
 * @returns at most 120 characters of plain text.
 */
export function snippetOf(content: string): string {
  const plain = content
    .replace(/```[\s\S]*?```/gu, ' ')
    .replace(/[#>*_`[\]()]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
  return plain.length <= 120 ? plain : `${plain.slice(0, 119)}…`
}

/**
 * Sort a catalog in place, matching the sort names the API accepts.
 *
 * Pinned topics stay first regardless of sort: that is what pinning means, and a sort
 * that quietly demotes them makes the feature a lie.
 * 按 API 接受的排序名排序目录。置顶话题始终在最前，与排序无关：这正是置顶的含义，而一个悄悄把他们降下去的排序会让这个功能
 * 变成谎言。
 * @param rows - the projected rows.
 * @param sort - the requested ordering.
 * @returns the ordered rows.
 */
export function sortCatalog(
  rows: readonly TopicSummaryView[],
  sort: 'heat' | 'new' | 'views' | undefined,
): readonly TopicSummaryView[] {
  const ordered = [...rows].sort((left, right) => {
    const pinned = Number(right.pinned) - Number(left.pinned)
    if (pinned !== 0) return pinned
    if (sort === 'heat') return (right.replyCount + right.likeCount) - (left.replyCount + left.likeCount)
    if (sort === 'views') return right.viewCount - left.viewCount
    return right.createdAt - left.createdAt
  })
  return ordered
}
