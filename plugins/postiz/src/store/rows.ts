/**
 * 发布库的行形状（数据字典 data.md 的发布链子集），zod 逐表校验。
 * 域版本保持 1：新增字段全部可选，缺失表读作空表，旧文件不丢记录。
 * The publishing store's row shapes (the delivery-chain subset of data.md),
 * validated per table with zod. The domain version stays 1: every added field
 * is optional and a missing table reads as empty, so an older file keeps its
 * records.
 * @module @veren/postiz/store/rows
 */
import { z } from 'zod'

/** 内容行的执行时类型 / the post row's runtime type */
export type PostRow = z.infer<typeof postRowSchema>
/** 渠道行的执行时类型 / the integration row's runtime type */
export type IntegrationRow = z.infer<typeof integrationRowSchema>
/** 错误账行的执行时类型 / the error-ledger row's runtime type */
export type PostErrorRow = z.infer<typeof postErrorRowSchema>
/** OAuth 状态行的执行时类型 / the OAuth state row's runtime type */
export type OauthStateRow = z.infer<typeof oauthStateRowSchema>
/** 尝试账行的执行时类型 / the attempt row's runtime type */
export type AttemptRow = z.infer<typeof attemptRowSchema>

/** 生成用量行 / the AI usage row */
export type AiUsageRow = z.infer<typeof aiUsageRowSchema>

/** 成员关系行 / the membership row */
export type MembershipRow = z.infer<typeof membershipRowSchema>
/** 评论行 / the comment row */
export type CommentRow = z.infer<typeof commentRowSchema>

/** 自动发布规则行 / the auto-publish rule row */
export type AutopostRuleRow = z.infer<typeof autopostRuleRowSchema>
/** 已发布条目行 / the published-entry row */
export type AutopostSeenRow = z.infer<typeof autopostSeenRowSchema>

/** 媒体素材行的执行时类型 / the media asset row's runtime type */
export type MediaRow = z.infer<typeof mediaRowSchema>

/** 接口密钥行的执行时类型 / the API key row's runtime type */
export type ApiKeyRow = z.infer<typeof apiKeyRowSchema>

/** Webhook 端点行的执行时类型 / the webhook endpoint row's runtime type */
export type WebhookRow = z.infer<typeof webhookRowSchema>
/** Webhook 投递记录的执行时类型 / the webhook delivery record's runtime type */
export type WebhookDeliveryRow = z.infer<typeof webhookDeliveryRowSchema>
/** 邮件偏好行的执行时类型 / the mail preference row's runtime type */
export type MailPreferenceRow = z.infer<typeof mailPreferenceRowSchema>
/** 发件箱行的执行时类型 / the outbox row's runtime type */
export type MailOutboxRow = z.infer<typeof mailOutboxRowSchema>

/** 一条媒体引用 / one media reference */
export const mediaRefSchema = z.object({
  path: z.string().min(1),
  thumbnail: z.string().min(1).optional(),
  alt: z.string().max(200).optional(),
})

/** 渠道设置（判别字段 __type）/ the channel settings (the `__type` discriminator) */
export const settingsSchema = z.record(z.string(), z.unknown()).superRefine((value, ctx) => {
  if (typeof value.__type !== 'string' || value.__type.length === 0) {
    ctx.addIssue({ code: 'custom', message: 'channel settings need a __type' })
  }
})

/** 内容行（data.md §5.1 子集 + 转发链必需字段）/ the post row (data.md §5.1 subset) */
export const postRowSchema = z.object({
  id: z.string().min(1),
  organizationId: z.string().min(1),
  state: z.enum(['DRAFT', 'QUEUE', 'PUBLISHED', 'ERROR']),
  publishAtUtc: z.string().min(1),
  integrationId: z.string().min(1),
  providerIdentifier: z.string().min(1),
  groupId: z.string().min(1),
  parentPostId: z.string().min(1).optional(),
  content: z.string(),
  delayMinutes: z.number().int().min(0),
  media: z.array(mediaRefSchema),
  tags: z.array(z.string().min(1)),
  intervalInDays: z.number().int().min(1).optional(),
  settings: settingsSchema.optional(),
  releaseId: z.string().min(1).optional(),
  releaseUrl: z.string().url().optional(),
  error: z.string().max(500).optional(),
  creationMethod: z.enum(['UNKNOWN', 'WEB', 'MCP', 'API', 'AUTOPOST', 'CLI']),
  approval: z.enum(['NO', 'WAITING_CONFIRMATION', 'YES']),
  createdAt: z.string().min(1),
  publishedAt: z.string().min(1).optional(),
  /** 重复链锚点=首份内容组的排期时刻（scheduling.md 规则 3，改期不可改写）/
   * the repeat-chain anchor = the first group's schedule moment (scheduling.md rule 3; a reschedule never rewrites it) */
  anchorPublishAt: z.string().min(1).optional(),
  /** 重复链已完成的发生次数（每次成功发布 +1，重复链推进用）/
   * the repeat chain's completed occurrence count (+1 per successful publish; the chain advances with it) */
  repeatCount: z.number().int().min(0).optional(),
  deletedAt: z.string().min(1).optional(),
})

/** 渠道行（data.md §4.1 子集，令牌只存不吐）/ the integration row (data.md §4.1 subset; tokens are stored, never returned) */
export const integrationRowSchema = z.object({
  id: z.string().min(1),
  organizationId: z.string().min(1),
  internalId: z.string().min(1),
  providerIdentifier: z.string().min(1),
  name: z.string().min(1),
  customName: z.string().max(80).optional(),
  token: z.string().min(1),
  refreshToken: z.string().min(1).optional(),
  tokenExpiration: z.string().min(1).optional(),
  state: z.enum(['ACTIVE', 'REFRESH_NEEDED', 'DISABLED', 'IN_BETWEEN_STEPS', 'DELETED']),
  postingTimes: z.array(z.number().int().min(0).max(1439)),
  /** 自建实例地址（channel.md C7；缺省=平台官方实例）/ the custom instance url (channel.md C7; absent = the platform's own instance) */
  instanceUrl: z.string().url().optional(),
  createdAt: z.string().min(1),
  deletedAt: z.string().min(1).optional(),
})

/** 追加失败的错误行（data.md §5.4，平台原文只进这里）/ the failure-ledger error row (data.md §5.4; the raw platform body only lands here) */
export const postErrorRowSchema = z.object({
  id: z.string().min(1),
  organizationId: z.string().min(1),
  postId: z.string().min(1),
  platform: z.string().min(1),
  /** 面向用户的失败分类 / the user-facing failure class */
  classification: z.enum(['retry', 'stop', 'rejected', 'unknown', 'never_started']),
  code: z.string().min(1),
  message: z.string().max(500),
  body: z.string(),
  createdAt: z.string().min(1),
})

/** OAuth 一次性状态行 / one OAuth one-time state row */
export const oauthStateRowSchema = z.object({
  state: z.string().min(1),
  organizationId: z.string().min(1),
  providerIdentifier: z.string().min(1),
  expiresAt: z.string().min(1),
  /** 发起授权时记下的自建实例地址，换取凭据时要用同一个实例 / the instance url remembered at begin time; the exchange must hit the same one */
  instanceUrl: z.string().url().optional(),
})

/** 一个组织接口密钥（只存哈希，明文只在创建时返回一次）/ an org API key (only the hash is stored; the plaintext is returned once at creation) */
export const apiKeyRowSchema = z.object({
  id: z.string().min(1),
  organizationId: z.string().min(1),
  /** 明文前缀提示（`pos_ab12…`），便于人辨认是哪把钥匙 / the plaintext's hint (`pos_ab12…`), so a human can tell which key it is */
  hint: z.string().min(4),
  /** SHA-256(明文)；绝不存明文 / SHA-256 of the plaintext; the plaintext is never stored */
  keyHash: z.string().length(64),
  label: z.string().max(80),
  /** 每分钟调用上限（缺省 90，与设计稿一致）/ the per-minute call cap (90 by default, as in the design) */
  limitPerMinute: z.number().int().min(1),
  enabled: z.boolean(),
  createdAt: z.string().min(1),
  lastUsedAt: z.string().min(1).optional(),
  revokedAt: z.string().min(1).optional(),
})

/** 生成用量的计费周期行（assistant.md 额度）/ one billing-period usage row for generation (assistant.md quota) */
export const aiUsageRowSchema = z.object({
  organizationId: z.string().min(1),
  /** 计费周期（YYYY-MM）/ the billing period (YYYY-MM) */
  period: z.string().length(7),
  /** 本周期已生成的候选数 / the candidates generated in this period */
  used: z.number().int().min(0),
  updatedAt: z.string().min(1),
})

/** 组织成员关系（workspace.md §3）/ one organization membership */
export const membershipRowSchema = z.object({
  membershipId: z.string().min(1),
  organizationId: z.string().min(1),
  /** 用户标识（受邀时可能只有邮箱）/ the user id (an invitation may only know the email) */
  userId: z.string().min(1),
  email: z.string().min(3),
  role: z.enum(['SUPERADMIN', 'ADMIN', 'USER']),
  state: z.enum(['ACTIVE', 'DISABLED', 'INVITED']),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1).optional(),
})

/** 评论锚点（引用正文片段）/ a comment anchor (a slice of the body) */
export const commentAnchorSchema = z.object({
  start: z.number().int().min(0),
  end: z.number().int().min(0),
  quote: z.string(),
})

/** 内容内评论（workspace.md W4）/ one in-content comment (workspace.md W4) */
export const commentRowSchema = z.object({
  id: z.string().min(1),
  organizationId: z.string().min(1),
  postId: z.string().min(1),
  authorUserId: z.string().min(1),
  body: z.string().min(1).max(4000),
  anchor: commentAnchorSchema.optional(),
  resolved: z.boolean(),
  createdAt: z.string().min(1),
  resolvedAt: z.string().min(1).optional(),
})

/** 订阅源自动发布规则（automation.md §3）/ one feed auto-publish rule */
export const autopostRuleRowSchema = z.object({
  id: z.string().min(1),
  organizationId: z.string().min(1),
  feedUrl: z.string().url(),
  title: z.string().min(1).max(120),
  /** 目标渠道集合（空=规则无效，运行时不产出）/ the target channels (empty = the rule produces nothing) */
  channelIds: z.array(z.string().min(1)),
  /** 是否占用推荐时隙（否则用当前时刻）/ whether the next suggested slot is used (otherwise "now") */
  useNextSlot: z.boolean(),
  /** 是否只在新增条目时发布（规则 2 的幂等键优先）/ whether only new entries publish (rule 2's idempotency key wins) */
  onlyNew: z.boolean(),
  addPicture: z.boolean(),
  rewriteWithModel: z.boolean(),
  active: z.boolean(),
  createdAt: z.string().min(1),
  lastRunAt: z.string().min(1).optional(),
  lastError: z.string().max(300).optional(),
})

/** 已发布过的订阅源条目（幂等键 = 规则 + 条目标识）/ a feed entry already published (the key is rule + entry id) */
export const autopostSeenRowSchema = z.object({
  ruleId: z.string().min(1),
  entryId: z.string().min(1),
  organizationId: z.string().min(1),
  groupId: z.string().min(1),
  createdAt: z.string().min(1),
})

/** 媒体素材（media.md §3）：登记在对象，转码只影响可用性 / one media asset (media.md §3): the record exists first; processing only affects usability */
export const mediaRowSchema = z.object({
  id: z.string().min(1),
  organizationId: z.string().min(1),
  name: z.string().min(1),
  /** 存储内的相对路径（登记时可能还没有）/ the in-storage relative path (may be absent at registration time) */
  path: z.string().min(1).optional(),
  thumbnail: z.string().min(1).optional(),
  type: z.enum(['image', 'video']),
  fileSize: z.number().int().min(0),
  alt: z.string().max(200).optional(),
  status: z.enum(['processing', 'ready', 'error']),
  /** 处理失败原因（M3：不阻塞草稿，但阻止投递）/ the processing failure reason (M3: drafts stay saveable, delivery is refused) */
  processingError: z.string().max(300).optional(),
  /** 来源指纹（URL 复用去重）/ the source fingerprint (URL reuse dedupe) */
  fingerprint: z.string().min(1).optional(),
  createdAt: z.string().min(1),
  /** 软删（M4：平台侧内容不受影响）/ soft deletion (M4: the platform copy is unaffected) */
  deletedAt: z.string().min(1).optional(),
})

/** 可订阅的 Webhook 事件（闭集）/ the subscribable webhook events (a closed set) */
export const WEBHOOK_EVENTS = ['published', 'failed', 'reconnect_required'] as const
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number]

/** 一条 Webhook 端点 / one webhook endpoint */
export const webhookRowSchema = z.object({
  id: z.string().min(1),
  organizationId: z.string().min(1),
  url: z.string().url(),
  /** 签名密钥（HMAC-SHA256；只读用，回显永远只给前 4 位）/ the signing secret (HMAC-SHA256; an echo only ever shows the first 4 chars) */
  secret: z.string().min(16),
  events: z.array(z.enum(WEBHOOK_EVENTS)),
  enabled: z.boolean(),
  /** 连续失败次数（熔断依据）/ consecutive failures (the circuit's basis) */
  failureCount: z.number().int().min(0),
  lastFailureAt: z.string().min(1).optional(),
  /** 熔断时刻（非空=已停用，需人工重置）/ the circuit trip moment (present = disabled until reset) */
  disabledAt: z.string().min(1).optional(),
  createdAt: z.string().min(1),
})

/** 一次 Webhook 投递记录（端点不可达也要留痕）/ one webhook delivery record (an unreachable endpoint still leaves a trace) */
export const webhookDeliveryRowSchema = z.object({
  id: z.string().min(1),
  webhookId: z.string().min(1),
  event: z.enum(WEBHOOK_EVENTS),
  status: z.enum(['pending', 'delivered', 'failed']),
  attempts: z.number().int().min(0),
  lastError: z.string().max(300).optional(),
  /** 事件正文（小 JSON；不含令牌）/ the event body (small JSON; no tokens) */
  payload: z.string().max(4000),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
})

/** 一个用户的邮件偏好（关闭=只发站内）/ one user's mail preference (off = in-site only) */
export const mailPreferenceRowSchema = z.object({
  userId: z.string().min(1),
  published: z.boolean(),
  failed: z.boolean(),
  reconnectRequired: z.boolean(),
  streak: z.boolean(),
  updatedAt: z.string().min(1),
})

/** 发件箱的一行（失败可重发，且不回滚业务）/ one outbox row (a failure is resendable and never rolls the business back) */
export const mailOutboxRowSchema = z.object({
  id: z.string().min(1),
  userId: z.string().min(1),
  organizationId: z.string().min(1),
  kind: z.enum(['published', 'failed', 'reconnect_required', 'digest', 'streak']),
  subject: z.string().max(200),
  body: z.string().max(4000),
  status: z.enum(['queued', 'sent', 'failed']),
  attempts: z.number().int().min(0),
  lastError: z.string().max(300).optional(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
})

/** 投递尝试账行：崩溃恢复的"活动从未开始"依据 / the attempt ledger row: the "never started" evidence for crash recovery */
export const attemptRowSchema = z.object({
  attemptId: z.string().min(1),
  postId: z.string().min(1),
  attemptNo: z.number().int().min(1),
  startedAtUtc: z.string().min(1),
  outcome: z.enum(['running', 'published', 'unconfirmed', 'failed']),
  /** published 时回填的平台标识与链接 / the platform id and url filled back when outcome=published */
  platformPostId: z.string().min(1).optional(),
  releaseUrl: z.string().url().optional(),
})
