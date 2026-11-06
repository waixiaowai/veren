/**
 * 经济应用的共享类型（只放类型）：服务门面的窄面、页面作用域与工具结果形状。
 *
 * 服务面一律取自 `@veren/economy` 真实导出的 API 接口（`Pick` 只收本应用用到的
 * 方法，绝不重写一份影子类型）；实体行类型由真实方法签名反推
 * （`Awaited<ReturnType<...>>`），因此后端加字段时这里自动跟随。
 *
 * Shared types of the economy application (types only): the narrow service
 * face, the page scope and the tool-result shape.
 *
 * The service face is `Pick`ed from the API interfaces `@veren/economy` really
 * exports (only the methods this app uses, never a hand-copied shadow type);
 * entity row types are derived from the real method signatures
 * (`Awaited<ReturnType<...>>`), so a backend field addition propagates by
 * construction.
 * @module @veren/economy-app/types
 */
import type {
  Actor, BudgetView, CraftApi, EconomyHealth, LedgerApi, MarketApi, PatronApi, PolicyApi, QuestsApi,
  Receipt, RightsApi, SettlementView, SocialApi,
} from '@veren/economy'
import type { OpenPageResult } from '@veren/page-registry'

/** 一条任务行（来自服务面，不手抄字段）/ one quest row (from the service face, no hand-copied fields) */
export type QuestRow = Awaited<ReturnType<QuestsApi['read']>>
/** 一条交付行 / one delivery row */
export type DeliveryRow = NonNullable<Awaited<ReturnType<QuestsApi['deliveryOf']>>>
/** 一条目录行 / one listing row */
export type ListingRow = Awaited<ReturnType<MarketApi['search']>>[number]
/** 一条授权行 / one license row */
export type LicenseRow = Awaited<ReturnType<RightsApi['list']>>[number]
/** 一条生产单行 / one production-order row */
export type CraftRow = Awaited<ReturnType<CraftApi['list']>>[number]
/** 一份报价 / one quote */
export type QuoteRow = Awaited<ReturnType<MarketApi['quote']>>
/** 一笔订单 / one order */
export type OrderRow = Awaited<ReturnType<MarketApi['buy']>>
/** 一份预算视图 / one budget view */
export type BudgetRow = Awaited<ReturnType<PatronApi['budget']>>
/** 一份额度行 / one allowance row */
export type AllowanceRow = Awaited<ReturnType<PatronApi['setAllowance']>>
/** 一条内容量行 / one usage row */
export type UsageRow = Awaited<ReturnType<PatronApi['recordUsage']>>
/** 一份转账收据 / one transfer receipt */
export type ReceiptRow = Receipt
/** 一套已发布参数 / one published parameter set */
export type ParametersRow = Awaited<ReturnType<PolicyApi['parameters']>>
/** 一条提议 / one proposal */
export type ProposalRow = Awaited<ReturnType<SocialApi['propose']>>
/** 一次结算视图 / one settlement view */
export type SettlementRow = SettlementView
/** 一份聚合健康快照 / one aggregate health snapshot */
export type HealthRow = EconomyHealth
/** 一份余额 / one balance */
export type BalanceRow = Awaited<ReturnType<LedgerApi['balance']>>
/** 一份价格参考 / one price reference */
export type PriceReferenceRow = Awaited<ReturnType<MarketApi['priceReference']>>
/** 一份预算（服务面原始形状） / a budget as the service reports it */
export type BudgetViewRow = BudgetView

/**
 * 本应用使用的服务门面：八个能力组，每组只收用到的方法。
 * `apply` 从 `ctx.economy` 显式构造它并作为参数下发——页面与工具都不探测 ctx。
 * The service face this app uses: eight capability groups, each narrowed to the
 * methods it calls. `apply` builds it explicitly from `ctx.economy` and passes it
 * down as a parameter; pages and tools never probe ctx.
 */
export interface EconomyFace {
  readonly ledger: Pick<LedgerApi, 'account' | 'balance'>
  readonly quests: Pick<
    QuestsApi, 'list' | 'read' | 'deliveryOf' | 'publish' | 'claim' | 'submit' | 'settle' | 'settlement' | 'cancel'
  >
  readonly market: Pick<MarketApi, 'search' | 'quote' | 'buy' | 'priceReference'>
  readonly rights: Pick<RightsApi, 'list' | 'consume'>
  readonly crafts: Pick<CraftApi, 'list' | 'create' | 'fund' | 'advance' | 'review'>
  readonly patron: Pick<PatronApi, 'budget' | 'setAllowance' | 'fund' | 'recordUsage'>
  readonly policy: Pick<PolicyApi, 'health' | 'parameters'>
  readonly social: Pick<SocialApi, 'propose' | 'decide' | 'apply'>
}

/**
 * 装配期绑定、页面与工具共享的运行时依赖（纯参数，不含 ctx）。
 * The runtime dependencies bound at assembly time and shared by pages and tools
 * (pure parameters, no ctx).
 */
export interface AppRuntime {
  /** 经济服务门面 / the economy service face */
  readonly economy: EconomyFace
  /** 首屏列表读取上限 / the first-screen list read cap */
  readonly readLimit: number
  /** 页面导航正门（page-registry.openUrl）/ the navigation front door (page-registry.openUrl) */
  readonly openUrl: (url: string) => Promise<OpenPageResult>
  /** 把本页会话绑定到它的执行主体（模型用量归属）/ bind this page session to its actor (model-usage attribution) */
  readonly bindSession: (input: { readonly sessionId: string; readonly personId: string; readonly controllerId: string }) => Promise<void>
  /** 时钟（预算周期起点用）/ the clock (for the budget period start) */
  readonly now: () => number
}

/** 页面作用域：本页会话的主体与路径参数 / the page scope: this session's actor and path params */
export interface PageScope {
  /** 页面会话提供的行为主体；缺省 = 本页不可执行写动作 / the actor the page session supplied; absent = no write action */
  readonly actor: Actor | undefined
  /** 详情页的路径参数 / the detail page's path params */
  readonly focus: FocusRef
}

/** 详情页路径参数（列表页为空）/ detail-page path params (empty on list pages) */
export interface FocusRef {
  readonly questId?: string | undefined
  readonly assetId?: string | undefined
}

/** 工具端口：定义体只读这里 / the tool ports: definitions read only this */
export interface ToolPorts {
  readonly runtime: AppRuntime
  readonly scope: PageScope
}

/** 成功结果：ok=true + 模型可读文本 / a success: ok=true plus model-readable text */
export type ToolSuccess = { readonly ok: true; readonly text: string }

/** 拒绝结果：ok=false + 稳定错误码（结构化 EconomyError 时就是它的 code） */
export type ToolRefusal = {
  readonly ok: false
  readonly code: string
  readonly message: string
  readonly retryable: boolean
}

/** 工具结果 / a tool outcome */
export type ToolOutcome = ToolSuccess | ToolRefusal
