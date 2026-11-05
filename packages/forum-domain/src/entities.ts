/**
 * The entity shapes every module exchanges, transcribed from data.md.
 *
 * These are records, not rows: a field is called what the design calls it, and
 * the numeric codes of enum-ish fields sit next to their named unions so the
 * mapping is never guessed at a call site.
 *
 * 各模块交换的实体形状，按 data.md 誊写。
 *
 * 这些是记录而非数据库行：字段沿用设计的叫法，枚举类字段的数字码与具名联合相邻，映射关系
 * 因此永远不需要在调用处猜测。
 *
 * @module @veren/forum-domain/entities
 */

import type {
  ArticleId, AttachmentId, CategoryId, CommentId, MemberId, MessageId, ReportId, RoleId, TaskId,
  TopicId, VoteId, BadgeId,
} from './ids.ts'
import type { ContentStatus, QaStatus, ReportStatus } from './states.ts'

/** Epoch milliseconds; `0` is the design's "unset" for every timestamp. 毫秒时间戳；`0` 是设计里所有时间戳的「未设置」。 */
export type Timestamp = number

/** A member's gender, as data.md §2.1 spells it. 成员性别，按 data.md §2.1 的写法。 */
export const GENDERS = ['Male', 'Female'] as const

/** One gender value. 一种性别取值。 */
export type Gender = (typeof GENDERS)[number]

/** Account status: `0` normal, `1` disabled (data.md §2.1). 账号状态：0 正常、1 禁用。 */
export const ACCOUNT_STATUSES = ['active', 'disabled'] as const

/** One account status. 一种账号状态。 */
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number]

/** One registered member. 一个注册成员。 */
export interface MemberRecord {
  readonly id: MemberId
  /** Login name; unique when present. 登录名，存在时唯一。 */
  readonly username?: string | undefined
  /** Mailbox for notifications and recovery; visible to nobody but the member and admins. 用于通知与找回的邮箱，仅本人与管理员可见。 */
  readonly email?: string | undefined
  /** Mobile number, which doubles as a login name. 手机号，同时是登录名。 */
  readonly phone?: string | undefined
  readonly emailVerified: boolean
  readonly nickname: string
  readonly avatar?: string | undefined
  readonly gender?: Gender | undefined
  readonly birthday?: Timestamp | undefined
  readonly backgroundImage?: string | undefined
  /** Irreversible password digest; absent for third-party sign-ups. 不可逆密码摘要，第三方注册时缺失。 */
  readonly passwordHash?: string | undefined
  readonly homePage?: string | undefined
  readonly description?: string | undefined
  /** Spendable points, never below zero. 可消费积分，永不为负。 */
  readonly score: number
  /** Monotonic experience driving the level. 只增不减、驱动等级的经验。 */
  readonly exp: number
  /** Derived from `exp`; never incremented on its own. 由经验推导，从不自行累加。 */
  readonly level: number
  readonly status: AccountStatus
  readonly topicCount: number
  readonly commentCount: number
  readonly followCount: number
  readonly fansCount: number
  /** Role codes, snapshotted for reads. 角色编码快照，供读取。 */
  readonly roles: readonly string[]
  /** Mute deadline; `0` means not muted. 禁言截止时间，`0` 表示未被禁言。 */
  readonly forbiddenUntil: Timestamp
  /** Registration instant, from which the observation window is derived. 注册时刻，观察期由它推导。 */
  readonly createTime: Timestamp
}

/** One issued session token (data.md §2.2). 一个已签发的会话令牌。 */
export interface TokenRecord {
  readonly token: string
  readonly memberId: MemberId
  readonly expiredAt: Timestamp
  /** Revoked tokens stop resolving immediately. 已撤销的令牌立即停止解析。 */
  readonly revoked: boolean
}

/** Third-party identity binding (data.md §2.3). 第三方身份绑定。 */
export interface ThirdIdentityRecord {
  readonly provider: 'weixin' | 'google' | 'github'
  readonly openId: string
  readonly memberId: MemberId
  /** Provider claims we keep; never its access token. 保留的提供方声明，绝不含其访问令牌。 */
  readonly extraData?: string | undefined
}

/** OIDC identity binding: issuer plus subject is the stable identity. OIDC 身份绑定：发行方加主体即稳定身份。 */
export interface OidcIdentityRecord {
  readonly providerKey: string
  readonly issuer: string
  readonly subject: string
  readonly memberId: MemberId
}

/** One role (data.md §2.4). 一个角色。 */
export interface RoleRecord {
  readonly id: RoleId
  /** Unique code; `owner` is the system role that short-circuits permission checks. 唯一编码；`owner` 是短路权限判定的系统角色。 */
  readonly code: string
  readonly system: boolean
  readonly status: 'active' | 'disabled'
  readonly name: string
}

/** One permission definition; the code must start with `dashboard.`. 一个权限定义，码必须以 `dashboard.` 开头。 */
export interface PermissionRecord {
  readonly code: string
  readonly group: 'workspace' | 'content' | 'community' | 'growth' | 'system' | 'logs'
  readonly nameZh: string
  readonly nameEn: string
  readonly sortNo: number
}

/** One category (node), at most two levels deep. 一个节点，最多两级。 */
export interface CategoryRecord {
  readonly id: CategoryId
  /** `null` for a first-level node. 一级节点为 `null`。 */
  readonly parentId: CategoryId | null
  /** `normal` accepts discussions and tweets; `qa` accepts questions only. `normal` 承接讨论与动态；`qa` 只承接问答。 */
  readonly type: 'normal' | 'qa'
  readonly name: string
  readonly logo?: string | undefined
  readonly description?: string | undefined
  readonly sortNo: number
  readonly status: 'active' | 'disabled'
}

/** One topic, tweet or question. 一个话题、动态或问答。 */
export interface TopicRecord {
  readonly id: TopicId
  readonly kind: 'topic' | 'tweet' | 'qa'
  readonly categoryId: CategoryId
  readonly qaStatus: QaStatus
  /** `null` until an answer is accepted. 采纳前为 `null`。 */
  readonly acceptedCommentId: CommentId | null
  readonly solvedAt: Timestamp
  /** Points escrowed at publish time; only a question may carry one. 发布时托管的积分，仅问答可有。 */
  readonly bountyScore: number
  readonly authorId: MemberId
  /** Required for topics and questions, absent for tweets. 讨论与问答必填，动态缺失。 */
  readonly title?: string | undefined
  readonly contentType: 'markdown' | 'html' | 'text'
  readonly content: string
  readonly imageList: readonly string[]
  /** Reply-to-unlock body, discussions only. 仅讨论帖的回复可见正文。 */
  readonly hideContent?: string | undefined
  readonly voteId: VoteId | null
  readonly recommend: boolean
  readonly recommendTime: Timestamp
  readonly sticky: boolean
  readonly stickyTime: Timestamp
  readonly viewCount: number
  readonly commentCount: number
  readonly likeCount: number
  readonly status: ContentStatus
  readonly lastCommentTime: Timestamp
  readonly lastCommentUserId: MemberId | null
  readonly ip?: string | undefined
  readonly ipLocation?: string | undefined
  readonly userAgent?: string | undefined
  readonly createTime: Timestamp
  readonly updateTime: Timestamp
}

/** One long-form article. 一篇长文。 */
export interface ArticleRecord {
  readonly id: ArticleId
  readonly authorId: MemberId
  readonly title: string
  /** Empty means "derive from the body". 为空表示由正文截取。 */
  readonly summary: string
  readonly content: string
  readonly contentType: 'markdown' | 'html'
  readonly cover?: string | undefined
  readonly status: ContentStatus
  readonly sourceUrl?: string | undefined
  readonly viewCount: number
  readonly commentCount: number
  readonly likeCount: number
  readonly createTime: Timestamp
  readonly updateTime: Timestamp
}

/** One comment, at any depth, on any target. 任意层级、任意目标上的一条评论。 */
export interface CommentRecord {
  readonly id: CommentId
  readonly authorId: MemberId
  readonly entityKind: 'topic' | 'article' | 'comment'
  /** The target's id; for a reply this is the parent comment. 目标编号；回复时是父评论。 */
  readonly entityId: string
  readonly content: string
  readonly imageList: readonly string[]
  readonly contentType: 'text'
  /** Quoted comment, or `null`. 被引用的评论，或 `null`。 */
  readonly quoteId: CommentId | null
  readonly likeCount: number
  /** Direct replies, for a top-level comment. 一级评论的直接回复数。 */
  readonly replyCount: number
  readonly status: 'active' | 'deleted'
  readonly ip?: string | undefined
  readonly ipLocation?: string | undefined
  readonly createTime: Timestamp
}

/** One discussion vote. 一个讨论投票。 */
export interface VoteRecord {
  readonly id: VoteId
  readonly kind: 'single' | 'multiple'
  readonly title: string
  /** Voting closes at this instant; expiry is derived, never stored. 此即时起截止；过期是派生的，不存储。 */
  readonly expiredAt: Timestamp
  /** How many options one member may pick. 一名成员可选几项。 */
  readonly voteNum: number
  readonly optionCount: number
  readonly voteCount: number
}

/** One option of a vote. 投票的一个选项。 */
export interface VoteOptionRecord {
  readonly id: string
  readonly voteId: VoteId
  readonly content: string
  readonly sortNo: number
  readonly voteCount: number
}

/** One attachment bound to a topic. 绑定到话题的一个附件。 */
export interface AttachmentRecord {
  readonly id: AttachmentId
  /** `0` (null) until bound to a topic. 未绑定话题时为 `null`。 */
  readonly topicId: TopicId | null
  readonly uploaderId: MemberId
  readonly fileName: string
  readonly fileUrl: string
  readonly fileType: string
  readonly fileSize: number
  /** Points charged to download; zero means free. 下载所需积分，0 表示免费。 */
  readonly downloadScore: number
  readonly downloadCount: number
  readonly status: 'active' | 'deleted'
  readonly createTime: Timestamp
}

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
