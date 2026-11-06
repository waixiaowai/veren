/**
 * 订阅配额（billing.md，SY14）：套餐决定可连接渠道数；判定只读，不写账单。
 * 免费档是最小可用集，渠道数有上限——超限以 `QUOTA_EXCEEDED`(402) 拒绝并
 * 指明是哪一个分区。
 * The subscription quota (billing.md, SY14): the plan decides how many channels
 * may be connected; the judgement is read-only and never touches billing. The
 * free tier is the smallest usable set with a channel cap — exceeding it is
 * refused with `QUOTA_EXCEEDED` (402) naming the partition.
 * @module @veren/postiz/billing/quota
 */
import { DomainError } from '../domain/errors.ts'
import type { PublishingStorage } from '../store/store.ts'

/** 套餐档位（data.md §6.3 的子集）/ the plan tiers (a subset of data.md §6.3) */
export type PlanTier = 'FREE' | 'STANDARD' | 'TEAM' | 'PRO' | 'ULTIMATE'

/** 每档的渠道配额 / each tier's channel quota */
export const CHANNEL_QUOTA: Readonly<Record<PlanTier, number>> = {
  FREE: 1,
  STANDARD: 3,
  TEAM: 10,
  PRO: 30,
  ULTIMATE: 100,
}

/** 配额判定面 / the quota judgement faces */
export interface QuotaFaces {
  readonly store: PublishingStorage
  /** 组织的套餐（单组织部署缺省 FREE）/ the organization's plan (FREE on a single-tenant deployment) */
  readonly planOf: (organizationId: string) => PlanTier
}

/**
 * 判定"能否再连接一条渠道"：重新授权既有渠道不占额度（channel.md 规则 1）。
 * Whether one more channel may be connected: re-authorizing an existing
 * channel never consumes quota (channel.md rule 1).
 */
export function assertChannelQuota(faces: QuotaFaces, organizationId: string, reauthorizing: boolean): void {
  if (reauthorizing) return
  const plan = faces.planOf(organizationId)
  const limit = CHANNEL_QUOTA[plan]
  const connected = faces.store.integrations().filter(
    (row) => row.organizationId === organizationId && row.deletedAt === undefined,
  ).length
  if (connected < limit) return
  throw new DomainError('QUOTA_EXCEEDED', {
    message: `当前套餐（${plan}）最多连接 ${limit} 条渠道，已达到上限；升级套餐后可继续添加`,
  })
}

/** 只读快照（页面与工具展示用）/ the read-only snapshot (for pages and tools) */
export function quotaSnapshot(faces: QuotaFaces, organizationId: string): { readonly plan: PlanTier, readonly limit: number, readonly used: number } {
  const plan = faces.planOf(organizationId)
  const used = faces.store.integrations().filter(
    (row) => row.organizationId === organizationId && row.deletedAt === undefined,
  ).length
  return { plan, limit: CHANNEL_QUOTA[plan], used }
}
