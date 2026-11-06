/**
 * Content tables: categories, topics, articles, comments, votes, attachments and
 * their join rows.
 *
 * Every state column keeps the numeric code data.md fixes (`status`: `0`
 * published / `1` deleted / `2` pending review), because those numbers are what
 * the design's state machines read and what existing operator queries expect.
 * Comments answer their parent through `entity_type` + `entity_id`, which is the
 * one polymorphism data.md allows — a second near-identical comment table would
 * be two sources of truth.
 *
 * 内容表：节点、话题、文章、评论、投票、附件及其关联行。
 *
 * 每个状态列都保留 data.md 固定的数字码（`status`：`0` 已发布 / `1` 已删除 / `2` 待审核），因为那些
 * 数字正是设计的状态机读取的值，也是运营查询所期望的值。评论通过 `entity_type` + `entity_id` 回答父级，
 * 这是 data.md 允许的唯一种多态——再建一张几乎相同的评论表就是两个事实来源。
 *
 * @module @veren/forum-store/content
 */

import { EntitySchema } from '@veren/orm'
import { auditColumns, counter, createdColumn, flag, longText, stateColumn, text, unique } from './columns.ts'

/** One category (node), at most two levels. 一个节点，最多两级。 */
export interface CategoryEntity {
  id: string
  /** `0` for a first-level node, otherwise the parent's id. 一级节点为 `0`，否则为父节点编号。 */
  parent_id: string
  /** `normal` accepts discussions and tweets; `qa` accepts questions only. `normal` 承接讨论与动态；`qa` 只承接问答。 */
  type: string
  name: string
  logo?: string | null
  description?: string | null
  sort_no: number
  /** `0` active, `1` disabled. `0` 启用，`1` 停用。 */
  status: number
}

/** The `categories` table. `categories` 表。 */
export const CategorySchema = new EntitySchema<CategoryEntity>({
  name: 'Category',
  tableName: 'categories',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    parent_id: { type: 'varchar', length: 64, default: '0' },
    type: { type: 'varchar', length: 16, default: 'normal', comment: 'normal / qa' },
    name: { type: 'varchar', length: 32 },
    logo: text(1024),
    description: text(512),
    sort_no: { type: 'integer', default: 0 },
    status: stateColumn('0 启用 / 1 停用'),
  },
})

/** One topic, tweet or question. 一个话题、动态或问答。 */
export interface TopicEntity {
  id: string
  /** `topic` / `tweet` / `qa`. topic / tweet / qa。 */
  kind: string
  category_id: string
  /** `unsolved` / `solved`. unsolved / solved。 */
  qa_status: string
  /** `''` until an answer is accepted. 采纳前为 `''`。 */
  accepted_comment_id: string
  solved_at: number
  bounty_score: number
  author_id: string
  title?: string | null
  content_type: string
  content: string
  /** JSON array of image URLs. 图片地址的 JSON 数组。 */
  image_list: string
  hide_content?: string | null
  vote_id: string
  recommend: boolean
  recommend_time: number
  sticky: boolean
  sticky_time: number
  view_count: number
  comment_count: number
  like_count: number
  /** `0` published / `1` deleted / `2` pending review. `0` 已发布 / `1` 已删除 / `2` 待审核。 */
  status: number
  last_comment_time: number
  last_comment_user_id: string
  ip?: string | null
  ip_location?: string | null
  user_agent?: string | null
  create_time: number
  update_time: number
}

/** The `topics` table. `topics` 表。 */
export const TopicSchema = new EntitySchema<TopicEntity>({
  name: 'Topic',
  tableName: 'topics',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    kind: { type: 'varchar', length: 16, default: 'topic', comment: 'topic / tweet / qa' },
    category_id: { type: 'varchar', length: 64 },
    qa_status: { type: 'varchar', length: 16, default: 'unsolved' },
    accepted_comment_id: { type: 'varchar', length: 64, default: '' },
    solved_at: createdColumn(),
    bounty_score: counter(),
    author_id: { type: 'varchar', length: 64 },
    title: text(128),
    content_type: { type: 'varchar', length: 32, default: 'markdown' },
    content: { type: 'text' },
    image_list: { type: 'text', default: '[]' },
    hide_content: longText(),
    vote_id: { type: 'varchar', length: 64, default: '' },
    recommend: flag(),
    recommend_time: createdColumn(),
    sticky: flag(),
    sticky_time: createdColumn(),
    view_count: counter(),
    comment_count: counter(),
    like_count: counter(),
    status: stateColumn('0 已发布 / 1 已删除 / 2 待审核'),
    last_comment_time: createdColumn(),
    last_comment_user_id: { type: 'varchar', length: 64, default: '' },
    ip: text(64),
    ip_location: text(64),
    user_agent: text(512),
    ...auditColumns(),
  },
  indices: [
    { name: 'forum_topics_board', columns: ['category_id', 'status'] },
    { name: 'forum_topics_author', columns: ['author_id'] },
  ],
})

/** One long-form article. 一篇长文。 */
export interface ArticleEntity {
  id: string
  author_id: string
  title: string
  summary: string
  content: string
  content_type: string
  cover?: string | null
  /** `0` published / `1` deleted / `2` pending review. `0` 已发布 / `1` 已删除 / `2` 待审核。 */
  status: number
  source_url?: string | null
  view_count: number
  comment_count: number
  like_count: number
  create_time: number
  update_time: number
}

/** The `articles` table. `articles` 表。 */
export const ArticleSchema = new EntitySchema<ArticleEntity>({
  name: 'Article',
  tableName: 'articles',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    author_id: { type: 'varchar', length: 64 },
    title: { type: 'varchar', length: 128 },
    summary: { type: 'text', default: '' },
    content: { type: 'text' },
    content_type: { type: 'varchar', length: 32, default: 'markdown' },
    cover: text(1024),
    status: stateColumn('0 已发布 / 1 已删除 / 2 待审核'),
    source_url: text(1024),
    view_count: counter(),
    comment_count: counter(),
    like_count: counter(),
    ...auditColumns(),
  },
  indices: [{ name: 'forum_articles_author', columns: ['author_id'] }],
})

/** One comment, at any depth, on any target. 任意层级、任意目标上的一条评论。 */
export interface CommentEntity {
  id: string
  author_id: string
  /** `topic` / `article` / `comment`. topic / article / comment。 */
  entity_type: string
  entity_id: string
  content: string
  image_list: string
  content_type: string
  /** `''` when not quoting another comment. 未引用其他评论时为 `''`。 */
  quote_id: string
  like_count: number
  reply_count: number
  /** `0` active, `1` deleted. `0` 正常，`1` 已删除。 */
  status: number
  ip?: string | null
  ip_location?: string | null
  create_time: number
}

/** The `comments` table. `comments` 表。 */
export const CommentSchema = new EntitySchema<CommentEntity>({
  name: 'Comment',
  tableName: 'comments',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    author_id: { type: 'varchar', length: 64 },
    entity_type: { type: 'varchar', length: 32, comment: 'topic / article / comment' },
    entity_id: { type: 'varchar', length: 64 },
    content: { type: 'text' },
    image_list: { type: 'text', default: '[]' },
    content_type: { type: 'varchar', length: 16, default: 'text' },
    quote_id: { type: 'varchar', length: 64, default: '' },
    like_count: counter(),
    reply_count: counter(),
    status: stateColumn('0 正常 / 1 已删除'),
    ip: text(64),
    ip_location: text(64),
    create_time: createdColumn(),
  },
  indices: [
    { name: 'forum_comments_target', columns: ['entity_type', 'entity_id'] },
    { name: 'forum_comments_author', columns: ['author_id'] },
  ],
})


/**
 * The `tags` table: one row per name, created on first use (data.md §3.3).
 *
 * A tag is its name — the design says "take by name or create" — so the unique index is
 * the lookup path and the id exists only to be referenced.
 * `tags` 表：每个名字一行，首次使用时创建（data.md §3.3）。标签就是它的名字——设计说「按名称取或建」——因此唯一索引
 * 就是查找路径，id 只是为了被引用。
 */
export interface TagEntity {
  id: string
  name: string
}

/** The `tags` table. `tags` 表。 */
export const TagSchema = new EntitySchema<TagEntity>({
  name: 'Tag',
  tableName: 'tags',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    name: { type: 'varchar', length: 32 },
  },
  indices: [unique('forum_tags_name_uq', ['name'])],
})

/** A topic's membership in one tag (data.md §3.3). 一个话题在一个标签上的归属。 */
export interface TopicTagEntity {
  id: string
  topic_id: string
  tag_id: string
  status: number
}

/**
 * The `topic_tags` table: which tags a topic carries (data.md §3.3).
 *
 * The design keeps this as a join with a soft-delete state rather than a column on the
 * topic, which is what lets a tag be renamed once and stay renamed everywhere.
 * `topic_tags` 表：一个话题带哪些标签（data.md §3.3）。设计把它做成带软删除状态的关联表而不是话题上的一列，这正是
 * 标签改名一次、处处生效的原因。
 */
export const TopicTagSchema = new EntitySchema<TopicTagEntity>({
  name: 'TopicTag',
  tableName: 'topic_tags',
  columns: {
    id: { type: 'varchar', length: 96, primary: true },
    topic_id: { type: 'varchar', length: 64 },
    tag_id: { type: 'varchar', length: 64 },
    status: stateColumn('0 正常 / 1 已删除'),
  },
  indices: [unique('forum_topic_tags_uq', ['topic_id', 'tag_id'])],
})
