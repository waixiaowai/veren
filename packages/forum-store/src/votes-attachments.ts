/**
 * Polls and attachments: the two things that hang off a piece of content.
 *
 * Split from `content.ts` because a poll is a sub-entity with its own options and ballots,
 * and an attachment is a file record with its own download ledger — neither is a column on
 * the topic it belongs to.
 *
 * 投票与附件：挂在内容上的两样东西。
 *
 * 从 `content.ts` 拆出，因为投票是带自己的选项与选票的子实体，附件是带自己的下载记录的文件记录——两者都不是所属话题上的
 * 一列。
 *
 * @module @veren/forum-store/votes-attachments
 */

import { EntitySchema } from '@veren/orm'
import { counter, createdColumn, stateColumn, unique } from './columns.ts'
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
