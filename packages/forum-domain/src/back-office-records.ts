/**
 * Records for everything after content: messages, reports, growth and site configuration.
 *
 * Split from `entities.ts` because these describe the back office and the notification
 * machinery rather than what a reader sees on a page.
 *
 * 内容之后的记录：站内信、举报、成长与站点配置。
 *
 * 从 `entities.ts` 拆出，因为这些描述的是后台与通知机制，而不是读者在页面上看到的东西。
 *
 * @module @veren/forum-domain/back-office-records
 */

import type { BadgeId, MemberId, MessageId, ReportId, TaskId } from './ids.ts'
import type { Timestamp } from './entities.ts'
import type { ReportStatus } from './states.ts'
/** One in-site message. 一条站内信。 */
export interface MessageRecord {
  readonly id: MessageId
  /** `null` for system notices. 系统通知为 `null`。 */
  readonly fromId: MemberId | null
  readonly recipientId: MemberId
  readonly type: MessageType
  readonly title: string
  readonly content: string
  readonly quoteContent: string
  readonly status: 'unread' | 'read'
  readonly createTime: Timestamp
}

/** The message types notify.md §2 enumerates. notify.md §2 列举的消息类型。 */
export const MESSAGE_TYPES = [
  'topic.comment', 'comment.reply', 'topic.like', 'topic.favorite', 'topic.recommend',
  'topic.delete', 'article.comment', 'level.up', 'badge.grant', 'qa.answer.accepted',
] as const

/** One notification type. 一种通知类型。 */
export type MessageType = (typeof MESSAGE_TYPES)[number]

/** One report filed against content. 一条针对内容的举报。 */
export interface ReportRecord {
  readonly id: ReportId
  readonly targetKind: 'topic' | 'article' | 'comment'
  readonly targetId: string
  readonly reporterId: MemberId
  readonly reason: string
  readonly auditStatus: ReportStatus
  readonly auditTime: Timestamp
  readonly auditUserId: MemberId | null
  readonly createTime: Timestamp
}

/** One task configuration. 一条任务配置。 */
export interface TaskRecord {
  readonly id: TaskId
  readonly groupName: 'newbie' | 'daily' | 'achievement'
  /** The behaviour event that advances it. 推进它的事件类型。 */
  readonly eventType: string
  readonly title: string
  readonly description: string
  readonly score: number
  readonly exp: number
  /** `null` means the task grants no badge. `null` 表示不授予徽章。 */
  readonly badgeId: BadgeId | null
  readonly period: 'lifetime' | 'daily' | 'weekly' | 'monthly' | 'yearly'
  /** Events needed per completion. 完成一次所需事件次数。 */
  readonly eventCount: number
  /** Completions allowed per period. 每个周期允许完成几次。 */
  readonly maxFinishCount: number
  readonly startTime: Timestamp
  readonly endTime: Timestamp
  readonly status: 'active' | 'disabled'
  readonly actionUrl?: string | undefined
}

/** One badge definition. 一个徽章定义。 */
export interface BadgeRecord {
  readonly id: BadgeId
  /** Stable identifier, unique across the site. 稳定标识，全站唯一。 */
  readonly name: string
  readonly title: string
  readonly description: string
  readonly icon: string
  readonly sortNo: number
  readonly status: 'active' | 'disabled'
}

/** One level threshold. 一个等级门槛。 */
export interface LevelRecord {
  readonly level: number
  /** Cumulative experience needed to reach it; strictly increasing. 达到该等级所需的累计经验，严格递增。 */
  readonly needExp: number
  readonly title: string
  readonly status: 'active' | 'disabled'
}

/** One points ledger entry. 一条积分流水。 */
export interface ScoreLogRecord {
  readonly memberId: MemberId
  /** What caused it, for idempotency and audit. 起因，用于幂等与审计。 */
  readonly sourceType: string
  readonly sourceId: string
  /** Positive or negative; the sign carries the direction. 可正可负，符号即方向。 */
  readonly score: number
  readonly createTime: Timestamp
}

/** One experience ledger entry; deduplicated by `sourceType` + `sourceId`. 一条经验流水，按来源类型加来源编号去重。 */
export interface ExpLogRecord {
  readonly memberId: MemberId
  readonly sourceType: string
  readonly sourceId: string
  readonly exp: number
  readonly createTime: Timestamp
}

/** One audit entry; append-only, never modified (data.md §6). 一条审计记录，只追加、不修改。 */
export interface OperateLogRecord {
  readonly operatorId: MemberId
  readonly opType: string
  readonly dataType: string
  readonly dataId: string
  readonly description: string
  readonly ip?: string | undefined
  readonly userAgent?: string | undefined
  readonly referer?: string | undefined
  readonly createTime: Timestamp
}

/** One e-mail delivery attempt. 一次邮件投递尝试。 */
export interface EmailLogRecord {
  readonly toEmail: string
  readonly subject: string
  readonly bizType: MessageType | 'verify.email' | 'reset.password'
  readonly status: 'sent' | 'failed'
  readonly errorMessage?: string | undefined
  readonly createTime: Timestamp
}

/** One piece of site configuration; the value is a JSON string or a scalar. 一条站点配置，值是可存储的 JSON 或标量。 */
export interface SysConfigRecord {
  readonly key: string
  readonly value: string
  readonly name: string
  readonly description: string
}
