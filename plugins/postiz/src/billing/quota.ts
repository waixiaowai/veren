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

/** 每档每月可创建的内容组数（billing.md P2）/ each tier's monthly content-group cap (billing.md P2) */
export const CONTENT_QUOTA: Readonly<Record<PlanTier, number>> = {
  FREE: 10,
  STANDARD: 100,
  TEAM: 1_000,
  PRO: 3_000,
  ULTIMATE: 100_000,
}

/** 计费模式：auto/selfhost（无支付方密钥）时全部放行并按最高档呈现，configured 按档位判定（billing.md P4）/ the billing mode: auto/selfhost (no payment credentials) allows everything and reports the highest tier; configured judges by tier (billing.md P4) */
export type BillingMode = 'auto' | 'configured' | 'selfhost'

/** 自建模式下的呈现档位 / the tier reported in self-hosted mode */
export const SELFHOST_PLAN: PlanTier = 'ULTIMATE'

/** 该模式实际生效的套餐（auto 在本仓=没有支付方密钥=自建）/ the plan that actually applies in this mode (auto means "no payment credentials" here, i.e. self-hosted) */
export function effectivePlan(mode: BillingMode, configured: PlanTier): PlanTier {
  return mode === 'configured' ? configured : SELFHOST_PLAN
}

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

/**
 * 判定"本月还能否再创建一个内容组"（P2）：同月同组的行只算一个组；
 * 超限以 `QUOTA_EXCEEDED` 拒绝并说明上限，已排队内容不受影响（判定只读）。
 * Whether one more content group may be created this month (P2): rows of the same
 * group in the same month count once; exceeding the cap is refused with
 * `QUOTA_EXCEEDED` naming the cap, and already-queued content is untouched (the
 * judgement is read-only).
 */
export function assertContentQuota(faces: QuotaFaces & { readonly nowUtc: () => string }, organizationId: string): void {
  const plan = faces.planOf(organizationId)
  const limit = CONTENT_QUOTA[plan]
  const month = faces.nowUtc().slice(0, 7)
  const groups = new Set(
    faces.store.posts()
      .filter((row) => row.organizationId === organizationId && row.createdAt.slice(0, 7) === month)
      .map((row) => row.groupId),
  )
  if (groups.size < limit) return
  throw new DomainError('QUOTA_EXCEEDED', {
    message: `当前套餐（${plan}）每月最多创建 ${limit} 组内容，本月已达上限；已排队内容不受影响，升级套餐后可继续创建`,
  })
}

/** 只读快照（页面与工具展示用）/ the read-only snapshot (for pages and tools) */
export function quotaSnapshot(faces: QuotaFaces, organizationId: string): { readonly plan: PlanTier, readonly limit: number, readonly used: number, readonly contentLimit: number } {
  const plan = faces.planOf(organizationId)
  const used = faces.store.integrations().filter(
    (row) => row.organizationId === organizationId && row.deletedAt === undefined,
  ).length
  return { plan, limit: CHANNEL_QUOTA[plan], used, contentLimit: CONTENT_QUOTA[plan] }
}
