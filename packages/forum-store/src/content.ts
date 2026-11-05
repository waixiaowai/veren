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

/** One discussion vote. 一个讨论投票。 */
export interface VoteEntity {
  id: string
  /** `single` / `multiple`. single / multiple。 */
  kind: string
  title: string
  expired_at: number
  vote_num: number
  option_count: number
  vote_count: number
}

/** The `votes` table. `votes` 表。 */
export const VoteSchema = new EntitySchema<VoteEntity>({
  name: 'Vote',
  tableName: 'votes',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    kind: { type: 'varchar', length: 16, default: 'single', comment: 'single / multiple' },
    title: { type: 'varchar', length: 128 },
    expired_at: createdColumn(),
    vote_num: { type: 'integer', default: 1 },
    option_count: { type: 'integer', default: 0 },
    vote_count: counter(),
  },
})

/** One option of a vote. 投票的一个选项。 */
export interface VoteOptionEntity {
  id: string
  vote_id: string
  content: string
  sort_no: number
  vote_count: number
}

/** The `vote_options` table. `vote_options` 表。 */
export const VoteOptionSchema = new EntitySchema<VoteOptionEntity>({
  name: 'VoteOption',
  tableName: 'vote_options',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    vote_id: { type: 'varchar', length: 64 },
    content: { type: 'varchar', length: 256 },
    sort_no: { type: 'integer', default: 0 },
    vote_count: counter(),
  },
  indices: [{ name: 'forum_vote_options_vote', columns: ['vote_id'] }],
})

/** One member's ballot in one vote. 一名成员在一次投票中的选票。 */
export interface VoteRecordEntity {
  id: string
  vote_id: string
  member_id: string
  /** Comma-separated option ids. 逗号分隔的选项编号。 */
  option_ids: string
  create_time: number
}

/** The `vote_records` table; one ballot per member per vote. `vote_records` 表；每人每投票一张。 */
export const VoteRecordSchema = new EntitySchema<VoteRecordEntity>({
  name: 'VoteRecord',
  tableName: 'vote_records',
  columns: {
    id: { type: 'varchar', length: 96, primary: true },
    vote_id: { type: 'varchar', length: 64 },
    member_id: { type: 'varchar', length: 64 },
    option_ids: { type: 'varchar', length: 512, default: '' },
    create_time: createdColumn(),
  },
  indices: [unique('forum_vote_records_uq', ['vote_id', 'member_id'])],
})

/** One attachment bound to a topic. 绑定到话题的一个附件。 */
export interface AttachmentEntity {
  id: string
  /** `''` until bound to a topic. 未绑定话题时为 `''`。 */
  topic_id: string
  uploader_id: string
  file_name: string
  file_url: string
  file_type: string
  file_size: number
  download_score: number
  download_count: number
  /** `0` active, `1` deleted. `0` 正常，`1` 已删除。 */
  status: number
  create_time: number
}

/** The `attachments` table. `attachments` 表。 */
export const AttachmentSchema = new EntitySchema<AttachmentEntity>({
  name: 'Attachment',
  tableName: 'attachments',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    topic_id: { type: 'varchar', length: 64, default: '' },
    uploader_id: { type: 'varchar', length: 64 },
    file_name: { type: 'varchar', length: 255 },
    file_url: { type: 'text' },
    file_type: { type: 'varchar', length: 32 },
    file_size: { type: 'bigint', default: 0 },
    download_score: { type: 'integer', default: 0 },
    download_count: counter(),
    status: stateColumn('0 正常 / 1 已删除'),
    create_time: createdColumn(),
  },
  indices: [{ name: 'forum_attachments_topic', columns: ['topic_id'] }],
})

/** One download record, which is also the proof of purchase. 一条下载记录，同时也是购买凭据。 */
export interface AttachmentDownloadEntity {
  id: string
  member_id: string
  attachment_id: string
  create_time: number
}

/** The `attachment_downloads` table; a member buys an attachment at most once. `attachment_downloads` 表；同一成员对同一附件最多购买一次。 */
export const AttachmentDownloadSchema = new EntitySchema<AttachmentDownloadEntity>({
  name: 'AttachmentDownload',
  tableName: 'attachment_downloads',
  columns: {
    id: { type: 'varchar', length: 96, primary: true },
    member_id: { type: 'varchar', length: 64 },
    attachment_id: { type: 'varchar', length: 64 },
    create_time: createdColumn(),
  },
  indices: [unique('forum_attachment_downloads_uq', ['member_id', 'attachment_id'])],
})
