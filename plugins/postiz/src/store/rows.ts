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
