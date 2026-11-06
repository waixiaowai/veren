/**
 * Branded identifiers and the small value vocabulary the whole economy shares.
 *
 * Every id crossing a module boundary is branded (zero runtime cost, one nominal
 * type per kind), so a quest id can never be passed where an account id is
 * expected. The casts live at the validating boundary only: storage rows and
 * wire payloads arrive as plain strings and become branded here.
 *
 * 全生态共用的品牌化标识与小取值词汇。
 *
 * 每个跨模块边界的 id 都是品牌化的（零运行时开销，每种 id 一个名义类型），
 * 因此任务 id 永远不会被传到需要账户 id 的位置。转型只发生在校验边界：
 * 存储行与线上载荷以普通字符串到达，在这里变成品牌化类型。
 *
 * @module @veren/economy-domain/ids
 */

/** Nominal identity helper: `Branded<'Quest'>` is a string no other brand accepts. 名义标识助手。 */
export type Branded<B extends string> = string & { readonly __brand: B }

/** One controlling subject: a user or an organization that owns people. 一个控制主体：拥有人的用户或组织。 */
export type ControllerId = Branded<'Controller'>
/** One human user, the special economic actor of the design. 一个人类用户，设计中的特殊经济角色。 */
export type UserId = Branded<'User'>
/** One person identity; economic data follows the person. 一个人身份；经济数据跟随人。 */
export type PersonId = Branded<'Person'>
/** One VC account, owned by exactly one person or by the system. 一个 VC 账户，归属恰好一个人或系统。 */
export type AccountId = Branded<'Account'>
/** One task with a funded reward. 一条带托管奖励的任务。 */
export type QuestId = Branded<'Quest'>
/** One delivery submitted by a claimant. 一份接取者提交的交付。 */
export type DeliveryId = Branded<'Delivery'>
/** The one settlement of one quest. 一条任务唯一的结算记录。 */
export type SettlementId = Branded<'Settlement'>
/** One balanced money movement. 一次平衡的资金变动。 */
export type TransactionId = Branded<'Transaction'>
/** One side of a transaction. 交易的一条分录。 */
export type EntryId = Branded<'Entry'>
/** One amount reserved for a business reference. 为某个业务引用冻结的一笔资金。 */
export type HoldId = Branded<'Hold'>
/** One catalog entry for a tool or a skill. 目录中一条道具或技能条目。 */
export type ListingId = Branded<'Listing'>
/** One immutable published version of a listing. 一个不可变的已发布版本。 */
export type VersionId = Branded<'Version'>
/** One purchase order. 一笔购买订单。 */
export type OrderId = Branded<'Order'>
/** One license granting a fixed version to one owner. 授予某个所有者固定版本的一份授权。 */
export type LicenseId = Branded<'License'>
/** One production order for a new tool or skill. 一条新道具或技能的生产单。 */
export type CraftId = Branded<'Craft'>
/** One user budget granted to one person. 用户授予某个人的一份预算。 */
export type AllowanceId = Branded<'Allowance'>
/** One negotiation proposal attached to an economic reference. 挂在经济引用上的一条协商提议。 */
export type NegotiationId = Branded<'Negotiation'>
/** One recorded model-usage aggregate. 一条模型用量归集记录。 */
export type UsageId = Branded<'Usage'>
/** One reputation event. 一条声望事件。 */
export type ReputationId = Branded<'Reputation'>
/** One comparable environment observation key. 一个可比环境观察键。 */
export type NicheId = Branded<'Niche'>
/** One immutable candidate asset version. 一个不可变候选资产版本。 */
export type CandidateId = Branded<'Candidate'>
/** One controlled comparison of a candidate against a baseline. 一次候选与基线的受控对照。 */
export type TrialId = Branded<'Trial'>
/** One baseline decision; only affects new sessions. 一次基线决策；只影响新会话。 */
export type BaselineId = Branded<'Baseline'>
/** One revocable external-access connector. 一个可退役的外界访问连接器。 */
export type ConnectorId = Branded<'Connector'>
/** One external exploration request. 一次外界探索请求。 */
export type ExplorationId = Branded<'Exploration'>

/** Cast a raw string into a controller id. 把普通字符串转型为控制主体 id。 */
export function asControllerId(value: string): ControllerId {
  return value as ControllerId
}

/** Cast a raw string into a user id. 把普通字符串转型为用户 id。 */
export function asUserId(value: string): UserId {
  return value as UserId
}

/** Cast a raw string into a person id. 把普通字符串转型为人 id。 */
export function asPersonId(value: string): PersonId {
  return value as PersonId
}

/** Cast a raw string into an account id. 把普通字符串转型为账户 id。 */
export function asAccountId(value: string): AccountId {
  return value as AccountId
}

/** Cast a raw string into a quest id. 把普通字符串转型为任务 id。 */
export function asQuestId(value: string): QuestId {
  return value as QuestId
}

/** Cast a raw string into a delivery id. 把普通字符串转型为交付 id。 */
export function asDeliveryId(value: string): DeliveryId {
  return value as DeliveryId
}

/** Cast a raw string into a settlement id. 把普通字符串转型为结算 id。 */
export function asSettlementId(value: string): SettlementId {
  return value as SettlementId
}

/** Cast a raw string into a transaction id. 把普通字符串转型为交易 id。 */
export function asTransactionId(value: string): TransactionId {
  return value as TransactionId
}

/** Cast a raw string into a hold id. 把普通字符串转型为冻结 id。 */
export function asHoldId(value: string): HoldId {
  return value as HoldId
}

/** Cast a raw string into a listing id. 把普通字符串转型为目录条目 id。 */
export function asListingId(value: string): ListingId {
  return value as ListingId
}

/** Cast a raw string into a version id. 把普通字符串转型为版本 id。 */
export function asVersionId(value: string): VersionId {
  return value as VersionId
}

/** Cast a raw string into an order id. 把普通字符串转型为订单 id。 */
export function asOrderId(value: string): OrderId {
  return value as OrderId
}

/** Cast a raw string into a license id. 把普通字符串转型为授权 id。 */
export function asLicenseId(value: string): LicenseId {
  return value as LicenseId
}

/** Cast a raw string into a craft id. 把普通字符串转型为生产单 id。 */
export function asCraftId(value: string): CraftId {
  return value as CraftId
}

/** Cast a raw string into an allowance id. 把普通字符串转型为预算额度 id。 */
export function asAllowanceId(value: string): AllowanceId {
  return value as AllowanceId
}

/** Cast a raw string into a negotiation id. 把普通字符串转型为协商 id。 */
export function asNegotiationId(value: string): NegotiationId {
  return value as NegotiationId
}

/** Cast a raw string into a niche id. 把普通字符串转型为生态位 id。 */
export function asNicheId(value: string): NicheId {
  return value as NicheId
}

/** Cast a raw string into a candidate id. 把普通字符串转型为候选 id。 */
export function asCandidateId(value: string): CandidateId {
  return value as CandidateId
}

/** Cast a raw string into a trial id. 把普通字符串转型为试验 id。 */
export function asTrialId(value: string): TrialId {
  return value as TrialId
}

/** Cast a raw string into a connector id. 把普通字符串转型为连接器 id。 */
export function asConnectorId(value: string): ConnectorId {
  return value as ConnectorId
}

/** The two asset kinds the ecosystem sells. 生态出售的两种资产。 */
export const ASSET_KINDS = ['tool', 'skill'] as const

/** One sellable asset kind: a tool performs actions, a skill explains how. 一种可售资产：道具执行行动，技能说明方法。 */
export type AssetKind = (typeof ASSET_KINDS)[number]

/** The purposes a hold may reserve money for. 冻结可以服务的业务目的。 */
export const HOLD_PURPOSES = ['quest', 'craft', 'order'] as const

/** One hold purpose. 一种冻结目的。 */
export type HoldPurpose = (typeof HOLD_PURPOSES)[number]

/** The budget windows a user limit applies to. 用户限额适用的周期。 */
export const BUDGET_PERIODS = ['task', 'day', 'month'] as const

/** One budget period. 一种预算周期。 */
export type BudgetPeriod = (typeof BUDGET_PERIODS)[number]
