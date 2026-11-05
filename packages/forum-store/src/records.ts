/**
 * Engagement, growth, notification and governance tables.
 *
 * Each one carries the unique constraint that gives the design its idempotency
 * (architecture key decision 4): likes, favorites and follows are one row per
 * pair; task progress is unique per member-period-task; completion records are
 * unique per member-period-task-ordinal; download records are one per
 * member-attachment. Those constraints — not application-level "check then
 * write" — are what makes a retried request safe.
 *
 * 互动、成长、通知与治理表。
 *
 * 每张表都带着为设计提供幂等性的唯一约束（架构关键决策 4）：点赞、收藏、关注每对一行；任务进度按
 * 成员-周期-任务唯一；完成记录按成员-周期-任务-顺位唯一；下载记录按成员-附件一行。正是这些约束
 * ——而不是应用层「先查再写」——让重试的请求变得安全。
 *
 * @module @veren/forum-store/records
 */

import { EntitySchema } from '@veren/orm'
import { createdColumn, flag, longText, stateColumn, text, unique } from './columns.ts'

/** One member's attitude toward one subject. 一名成员对一个对象的态度。 */
export interface LikeEntity {
  id: string
  member_id: string
  entity_type: string
  entity_id: string
  create_time: number
}

/** The `likes` table; one like per member per subject. `likes` 表；一人一对象一赞。 */
export const LikeSchema = new EntitySchema<LikeEntity>({
  name: 'Like',
  tableName: 'likes',
  columns: {
    id: { type: 'varchar', length: 96, primary: true },
    member_id: { type: 'varchar', length: 64 },
    entity_type: { type: 'varchar', length: 32 },
    entity_id: { type: 'varchar', length: 64 },
    create_time: createdColumn(),
  },
  indices: [unique('forum_likes_uq', ['member_id', 'entity_type', 'entity_id'])],
})

/** One member's private bookmark. 一名成员的私人收藏。 */
export interface FavoriteEntity {
  id: string
  member_id: string
  entity_type: string
  entity_id: string
  create_time: number
}

/** The `favorites` table; one bookmark per member per subject. `favorites` 表；一人一对象一收藏。 */
export const FavoriteSchema = new EntitySchema<FavoriteEntity>({
  name: 'Favorite',
  tableName: 'favorites',
  columns: {
    id: { type: 'varchar', length: 96, primary: true },
    member_id: { type: 'varchar', length: 64 },
    entity_type: { type: 'varchar', length: 32 },
    entity_id: { type: 'varchar', length: 64 },
    create_time: createdColumn(),
  },
  indices: [unique('forum_favorites_uq', ['member_id', 'entity_type', 'entity_id'])],
})

/** A follow relationship, one direction per row. 关注关系，每行一个方向。 */
export interface FollowEntity {
  id: string
  follower_id: string
  target_id: string
  /** `0` none, `1` single direction, `2` mutual. `0` 无 / `1` 单向 / `2` 互关。 */
  status: number
  create_time: number
}

/** The `follows` table; one direction per pair. `follows` 表；每对一行。 */
export const FollowSchema = new EntitySchema<FollowEntity>({
  name: 'Follow',
  tableName: 'follows',
  columns: {
    id: { type: 'varchar', length: 96, primary: true },
    follower_id: { type: 'varchar', length: 64 },
    target_id: { type: 'varchar', length: 64 },
    status: stateColumn('0 无 / 1 单向 / 2 互关'),
    create_time: createdColumn(),
  },
  indices: [unique('forum_follows_uq', ['follower_id', 'target_id'])],
})

/** One entry of a follower's feed; a projection, rebuildable from topics. 关注者信息流的一条；投影，可由话题重建。 */
export interface FeedEntity {
  id: string
  member_id: string
  data_id: string
  data_type: string
  author_id: string
  create_time: number
}

/** The `feeds` table; one entry per member per item. `feeds` 表；每成员每项一条。 */
export const FeedSchema = new EntitySchema<FeedEntity>({
  name: 'Feed',
  tableName: 'feeds',
  columns: {
    id: { type: 'varchar', length: 96, primary: true },
    member_id: { type: 'varchar', length: 64 },
    data_id: { type: 'varchar', length: 64 },
    data_type: { type: 'varchar', length: 32 },
    author_id: { type: 'varchar', length: 64 },
    create_time: createdColumn(),
  },
  indices: [unique('forum_feeds_uq', ['member_id', 'data_id', 'data_type'])],
})

/** One member's check-in record, of which there is only ever one. 成员的签到记录，每人恒为一条。 */
export interface CheckInEntity {
  id: string
  member_id: string
  /** `yyyyMMdd`. yyyyMMdd。 */
  latest_day_name: string
  consecutive_days: number
  update_time: number
}

/** The `check_ins` table; one row per member. `check_ins` 表；每人一行。 */
export const CheckInSchema = new EntitySchema<CheckInEntity>({
  name: 'CheckIn',
  tableName: 'check_ins',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    member_id: { type: 'varchar', length: 64 },
    latest_day_name: { type: 'varchar', length: 8, default: '' },
    consecutive_days: { type: 'integer', default: 0 },
    update_time: createdColumn(),
  },
  indices: [unique('forum_check_ins_uq', ['member_id'])],
})

/** One task configuration. 一条任务配置。 */
export interface TaskEntity {
  id: string
  group_name: string
  event_type: string
  title: string
  description: string
  score: number
  exp: number
  /** `''` when the task grants no badge. 不授予徽章时为 `''`。 */
  badge_id: string
  period: string
  event_count: number
  max_finish_count: number
  start_time: number
  end_time: number
  status: number
  action_url?: string | null
}

/** The `tasks` table. `tasks` 表。 */
export const TaskSchema = new EntitySchema<TaskEntity>({
  name: 'Task',
  tableName: 'tasks',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    group_name: { type: 'varchar', length: 32 },
    event_type: { type: 'varchar', length: 64 },
    title: { type: 'varchar', length: 128 },
    description: { type: 'text', default: '' },
    score: { type: 'integer', default: 0 },
    exp: { type: 'integer', default: 0 },
    badge_id: { type: 'varchar', length: 64, default: '' },
    period: { type: 'varchar', length: 16, default: 'lifetime' },
    event_count: { type: 'integer', default: 1 },
    max_finish_count: { type: 'integer', default: 1 },
    start_time: createdColumn(),
    end_time: createdColumn(),
    status: stateColumn('0 启用 / 1 停用'),
    action_url: text(512),
  },
  indices: [{ name: 'forum_tasks_event', columns: ['event_type'] }],
})

/** One member's progress on one task in one period. 成员在一个周期内对一项任务的进度。 */
export interface TaskProgressEntity {
  id: string
  member_id: string
  /** `0` for lifetime; otherwise `yyyyMMdd`, `yyyyWW`, `yyyyMM` or `yyyy`. 一次性为 `0`，其余为日期/周/月/年键。 */
  period_key: string
  task_id: string
  event_count: number
  finish_count: number
  update_time: number
}

/** The `task_progress` table; unique per member, period and task. `task_progress` 表；按成员、周期、任务唯一。 */
export const TaskProgressSchema = new EntitySchema<TaskProgressEntity>({
  name: 'TaskProgress',
  tableName: 'task_progress',
  columns: {
    id: { type: 'varchar', length: 120, primary: true },
    member_id: { type: 'varchar', length: 64 },
    period_key: { type: 'varchar', length: 16, default: '0' },
    task_id: { type: 'varchar', length: 64 },
    event_count: { type: 'integer', default: 0 },
    finish_count: { type: 'integer', default: 0 },
    update_time: createdColumn(),
  },
  indices: [unique('forum_task_progress_uq', ['member_id', 'period_key', 'task_id'])],
})

/** One completion record; the sole proof a reward may be granted against. 一条完成记录；发放奖励的唯一凭据。 */
export interface TaskLogEntity {
  id: string
  member_id: string
  period_key: string
  task_id: string
  /** Ordinal within the period, starting at 1. 周期内的顺位，从 1 开始。 */
  finish_no: number
  score: number
  exp: number
  badge_id: string
  create_time: number
}

/** The `task_logs` table; unique per member, period, task and ordinal. `task_logs` 表；按成员、周期、任务、顺位唯一。 */
export const TaskLogSchema = new EntitySchema<TaskLogEntity>({
  name: 'TaskLog',
  tableName: 'task_logs',
  columns: {
    id: { type: 'varchar', length: 128, primary: true },
    member_id: { type: 'varchar', length: 64 },
    period_key: { type: 'varchar', length: 16, default: '0' },
    task_id: { type: 'varchar', length: 64 },
    finish_no: { type: 'integer', default: 1 },
    score: { type: 'integer', default: 0 },
    exp: { type: 'integer', default: 0 },
    badge_id: { type: 'varchar', length: 64, default: '' },
    create_time: createdColumn(),
  },
  indices: [unique('forum_task_logs_uq', ['member_id', 'period_key', 'task_id', 'finish_no'])],
})

/** One badge definition. 一个徽章定义。 */
export interface BadgeEntity {
  id: string
  name: string
  title: string
  description: string
  icon: string
  sort_no: number
  status: number
}

/** The `badges` table. `badges` 表。 */
export const BadgeSchema = new EntitySchema<BadgeEntity>({
  name: 'Badge',
  tableName: 'badges',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    name: { type: 'varchar', length: 64 },
    title: { type: 'varchar', length: 64 },
    description: { type: 'text', default: '' },
    icon: { type: 'varchar', length: 512, default: '' },
    sort_no: { type: 'integer', default: 0 },
    status: stateColumn('0 启用 / 1 停用'),
  },
  indices: [unique('forum_badges_name_uq', ['name'])],
})

/** One badge granted to one member. 授予某成员的一个徽章。 */
export interface MemberBadgeEntity {
  id: string
  member_id: string
  badge_id: string
  source_type: string
  source_id: string
  is_worn: boolean
  create_time: number
}

/** The `member_badges` table; a member receives a badge at most once. `member_badges` 表；成员对同一徽章最多获授一次。 */
export const MemberBadgeSchema = new EntitySchema<MemberBadgeEntity>({
  name: 'MemberBadge',
  tableName: 'member_badges',
  columns: {
    id: { type: 'varchar', length: 96, primary: true },
    member_id: { type: 'varchar', length: 64 },
    badge_id: { type: 'varchar', length: 64 },
    source_type: { type: 'varchar', length: 32, default: 'task' },
    source_id: { type: 'varchar', length: 64, default: '' },
    is_worn: flag(),
    create_time: createdColumn(),
  },
  indices: [unique('forum_member_badges_uq', ['member_id', 'badge_id'])],
})

/** One level threshold. 一个等级门槛。 */
export interface LevelEntity {
  level: number
  need_exp: number
  title: string
  status: number
}

/** The `levels` table. `levels` 表。 */
export const LevelSchema = new EntitySchema<LevelEntity>({
  name: 'Level',
  tableName: 'levels',
  columns: {
    level: { type: 'integer', primary: true },
    need_exp: { type: 'bigint', default: 0 },
    title: { type: 'varchar', length: 64, default: '' },
    status: stateColumn('0 启用 / 1 停用'),
  },
})

/** One points ledger entry. 一条积分流水。 */
export interface ScoreLogEntity {
  id: string
  member_id: string
  source_type: string
  source_id: string
  /** Signed; the sign carries the direction. 带符号；符号即方向。 */
  score: number
  create_time: number
}

/** The `score_logs` table. `score_logs` 表。 */
export const ScoreLogSchema = new EntitySchema<ScoreLogEntity>({
  name: 'ScoreLog',
  tableName: 'score_logs',
  columns: {
    id: { type: 'varchar', length: 128, primary: true },
    member_id: { type: 'varchar', length: 64 },
    source_type: { type: 'varchar', length: 32 },
    source_id: { type: 'varchar', length: 64 },
    score: { type: 'integer', default: 0 },
    create_time: createdColumn(),
  },
  indices: [
    unique('forum_score_logs_uq', ['member_id', 'source_type', 'source_id', 'score']),
    { name: 'forum_score_logs_member', columns: ['member_id'] },
  ],
})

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
