/**
 * The panel's wire-facing row types: exactly the fields it renders, so a new
 * field on the server does not silently become a new column on screen.
 *
 * 面板的线上行类型：只含它真正渲染的字段，因此服务端新增字段不会悄悄变成屏幕上的新列。
 *
 * @module @veren/economy-ui/client/types
 */

import type { Subject } from './api.ts'

/** One screen the panel can show. 面板可显示的屏幕。 */
export type Tab = 'home' | 'quests' | 'market' | 'craft' | 'wallet' | 'policy' | 'god'

/** One account line in the founder view. 创始人视图里的一行账户。 */
export interface GodAccountRow {
  readonly ownerKind: string
  readonly ownerId: string
  readonly controllerId: string
  readonly available: number
  readonly held: number
}

/** One person's aggregated usage in the founder view. 创始人视图里按人聚合的用量。 */
export interface GodUsageRow {
  readonly personId: string
  readonly sessions: number
  readonly outputTokens: number
  readonly reported: boolean
}

/** The whole-economy read model the founder view renders. 创始人视图渲染的全生态读取模型。 */
export interface GodView {
  readonly asOf: number
  readonly supply: number
  readonly recycle: number
  readonly accounts: readonly GodAccountRow[]
  readonly quests: Readonly<Record<string, number>>
  readonly settlements: {
    readonly paid: number
    readonly refunded: number
    readonly disputed: number
    readonly total: number
  }
  readonly listings: number
  readonly orders: number
  readonly licenses: number
  readonly consumptions: number
  readonly usage: { readonly reportedRows: number; readonly unreportedRows: number; readonly byPerson: readonly GodUsageRow[] }
  readonly auditRows: number
}

/** One quest row. 一条任务行。 */
export interface QuestRow {
  readonly id: string
  readonly title: string
  readonly status: string
  readonly reward: number
  readonly acceptance: readonly string[]
  readonly publisher_id: string
  readonly claimant_id: string | null
}

/** One delivery row. 一条交付行。 */
export interface DeliveryRow {
  readonly summary: string
  readonly evidence: readonly string[]
}

/** One settlement row. 一条结算行。 */
export interface SettlementRow {
  readonly status: string
  readonly verdict: string
  readonly reason: string
}

/** One quest detail. 一条任务详情。 */
export interface QuestDetail {
  readonly quest: QuestRow
  readonly settlement: SettlementRow | undefined
  readonly delivery: DeliveryRow | undefined
}

/** One market listing row. 一条市场目录行。 */
export interface ListingRow {
  readonly id: string
  readonly kind: string
  readonly title: string
  readonly price: number
  readonly license_mode: string
  readonly dependencies: readonly string[]
}

/** One quote. 一份报价。 */
export interface QuoteRow {
  readonly listingId: string
  readonly versionId: string
  readonly price: number
  readonly fee: number
  readonly total: number
  readonly expiresAt: number
  readonly related: boolean
}

/** One license row. 一条授权行。 */
export interface LicenseRow {
  readonly id: string
  readonly version_id: string
  readonly mode: string
  readonly status: string
  readonly remaining_uses: number | null
}

/** One budget view. 一份预算视图。 */
export interface BudgetRow {
  readonly personId: string
  readonly account: string
  readonly allowance: {
    readonly vcLimit: number
    readonly modelTokenLimit: number
    readonly requiresApprovalAbove: number
    readonly period: string
    readonly expiresAt: number | null
  } | null
  readonly usage: {
    readonly reported: boolean
    readonly usage: {
      readonly uncachedInputTokens: number
      readonly outputTokens: number
      readonly cacheReadTokens: number
      readonly cacheWriteTokens: number
    }
  }
}

/** One production order row. 一条生产单行。 */
export interface CraftRow {
  readonly id: string
  readonly title: string
  readonly kind: string
  readonly status: string
  readonly price: number
  readonly review_fee: number
}

/** The published parameters and the aggregate health. 已发布参数与聚合健康。 */
export interface PolicyRow {
  readonly parameters: {
    readonly version: number
    readonly market_fee_bps: number
    readonly craft_review_fee: number
    readonly starter_budget: number
  }
  readonly health: {
    readonly supply: number
    readonly recycleBalance: number
    readonly ordersGranted: number
    readonly disputes: number
    readonly modelTokens: number
  }
}

/** One overview payload. 一份首页载荷。 */
export interface OverviewRow {
  readonly budget: BudgetRow
  readonly quests: readonly QuestRow[]
  readonly licenses: readonly LicenseRow[]
}

/** The panel's one snapshot. 面板唯一快照。 */
export interface PanelSnapshot {
  readonly tab: Tab
  readonly status: 'loading' | 'ready' | 'error'
  /** The stable refusal code, empty when ready. 稳定拒绝码；正常时为空。 */
  readonly errorCode: string
  readonly subject: Subject | undefined
  readonly overview: OverviewRow | undefined
  readonly quests: readonly QuestRow[] | undefined
  readonly detail: QuestDetail | undefined
  readonly market: readonly ListingRow[] | undefined
  readonly crafts: readonly CraftRow[] | undefined
  readonly licenses: readonly LicenseRow[] | undefined
  readonly wallet: BudgetRow | undefined
  readonly policy: PolicyRow | undefined
  /** The last action's outcome, for the inline message. 上一个动作的结果，用于行内提示。 */
  readonly notice: { readonly ok: boolean; readonly code: string } | undefined
}

/** The empty snapshot a first render binds. 首屏绑定的空快照。 */
export const EMPTY_SNAPSHOT: PanelSnapshot = {
  tab: 'home', status: 'ready', errorCode: '', subject: undefined,
  overview: undefined, quests: undefined, detail: undefined, market: undefined, crafts: undefined,
  licenses: undefined, wallet: undefined, policy: undefined, notice: undefined,
}
