/**
 * The audit and messaging tables: ledgers, messages, reports and operator records.
 *
 * Split from `records.ts` because these are the rows an operator reads rather than the rows
 * a member acts on — the console's tables live together.
 *
 * 审计与消息表：流水、站内信、举报与运营记录。
 *
 * 从 `records.ts` 拆出，因为这些是运营者读的行，而不是成员操作的行——运营台的几张表住在一起。
 *
 * @module @veren/forum-store/audit-records
 */

import { EntitySchema } from '@veren/orm'
import { createdColumn, longText, stateColumn, text, unique } from './columns.ts'

/** One experience ledger entry, deduplicated by source. 一条经验流水，按来源去重。 */
export interface ExpLogEntity {
  id: string
  member_id: string
  source_type: string
  source_id: string
  exp: number
  create_time: number
}

/** The `exp_logs` table; one entry per member per source. `exp_logs` 表；每成员每来源一条。 */
export const ExpLogSchema = new EntitySchema<ExpLogEntity>({
  name: 'ExpLog',
  tableName: 'exp_logs',
  columns: {
    id: { type: 'varchar', length: 128, primary: true },
    member_id: { type: 'varchar', length: 64 },
    source_type: { type: 'varchar', length: 32 },
    source_id: { type: 'varchar', length: 64 },
    exp: { type: 'integer', default: 0 },
    create_time: createdColumn(),
  },
  indices: [unique('forum_exp_logs_uq', ['member_id', 'source_type', 'source_id'])],
})

/** One in-site message. 一条站内信。 */
export interface MessageEntity {
  id: string
  /** `''` for system notices. 系统通知为 `''`。 */
  from_id: string
  recipient_id: string
  type: string
  title: string
  content: string
  quote_content: string
  /** `0` unread, `1` read. `0` 未读，`1` 已读。 */
  status: number
  create_time: number
}

/** The `messages` table. `messages` 表。 */
export const MessageSchema = new EntitySchema<MessageEntity>({
  name: 'Message',
  tableName: 'messages',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    from_id: { type: 'varchar', length: 64, default: '' },
    recipient_id: { type: 'varchar', length: 64 },
    type: { type: 'varchar', length: 32 },
    title: { type: 'varchar', length: 128 },
    content: { type: 'text', default: '' },
    quote_content: { type: 'text', default: '' },
    status: stateColumn('0 未读 / 1 已读'),
    create_time: createdColumn(),
  },
  indices: [{ name: 'forum_messages_recipient', columns: ['recipient_id', 'status'] }],
})

/** One report filed against content. 一条针对内容的举报。 */
export interface ReportEntity {
  id: string
  data_type: string
  data_id: string
  reporter_id: string
  reason: string
  /** `0` pending / `1` confirmed / `2` rejected. `0` 待处理 / `1` 已受理 / `2` 已驳回。 */
  audit_status: number
  audit_time: number
  audit_user_id: string
  create_time: number
}

/** The `reports` table. `reports` 表。 */
export const ReportSchema = new EntitySchema<ReportEntity>({
  name: 'Report',
  tableName: 'reports',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    data_type: { type: 'varchar', length: 32 },
    data_id: { type: 'varchar', length: 64 },
    reporter_id: { type: 'varchar', length: 64 },
    reason: { type: 'varchar', length: 512 },
    audit_status: stateColumn('0 待处理 / 1 已受理 / 2 已驳回'),
    audit_time: createdColumn(),
    audit_user_id: { type: 'varchar', length: 64, default: '' },
    create_time: createdColumn(),
  },
  indices: [{ name: 'forum_reports_status', columns: ['audit_status'] }],
})

/** One forbidden word or pattern. 一条违禁词或模式。 */
export interface ForbiddenWordEntity {
  id: string
  /** `word` compares substrings; `regex` evaluates the pattern. `word` 做子串比较；`regex` 求值模式。 */
  type: string
  word: string
}

/** The `forbidden_words` table. `forbidden_words` 表。 */
export const ForbiddenWordSchema = new EntitySchema<ForbiddenWordEntity>({
  name: 'ForbiddenWord',
  tableName: 'forbidden_words',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    type: { type: 'varchar', length: 16, default: 'word', comment: 'word / regex' },
    word: { type: 'varchar', length: 256 },
  },
})

/** One audit entry; append-only. 一条审计记录，只追加。 */
export interface OperateLogEntity {
  id: string
  user_id: string
  op_type: string
  data_type: string
  data_id: string
  description: string
  ip?: string | null
  user_agent?: string | null
  referer?: string | null
  create_time: number
}

/** The `operate_logs` table. `operate_logs` 表。 */
export const OperateLogSchema = new EntitySchema<OperateLogEntity>({
  name: 'OperateLog',
  tableName: 'operate_logs',
  columns: {
    id: { type: 'varchar', length: 96, primary: true },
    user_id: { type: 'varchar', length: 64 },
    op_type: { type: 'varchar', length: 64 },
    data_type: { type: 'varchar', length: 32 },
    data_id: { type: 'varchar', length: 64, default: '' },
    description: { type: 'text', default: '' },
    ip: text(64),
    user_agent: text(512),
    referer: text(512),
    create_time: createdColumn(),
  },
  indices: [{ name: 'forum_operate_logs_time', columns: ['create_time'] }],
})

/** One e-mail delivery attempt. 一次邮件投递尝试。 */
export interface EmailLogEntity {
  id: string
  to_email: string
  subject: string
  biz_type: string
  /** `0` sent, `1` failed. `0` 成功，`1` 失败。 */
  status: number
  error_msg?: string | null
  create_time: number
}

/** The `email_logs` table. `email_logs` 表。 */
export const EmailLogSchema = new EntitySchema<EmailLogEntity>({
  name: 'EmailLog',
  tableName: 'email_logs',
  columns: {
    id: { type: 'varchar', length: 96, primary: true },
    to_email: { type: 'varchar', length: 128 },
    subject: { type: 'varchar', length: 255 },
    biz_type: { type: 'varchar', length: 32 },
    status: stateColumn('0 成功 / 1 失败'),
    error_msg: longText(),
    create_time: createdColumn(),
  },
  indices: [{ name: 'forum_email_logs_time', columns: ['create_time'] }],
})
