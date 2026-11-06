/**
 * The economy's persistence layer: every table the design names, declared once
 * as `@veren/orm` entities.
 *
 * The entities are handed to a `DataSource` the caller already owns — typically
 * the one registered as `ctx.verenOrm` — so the economy never opens a second
 * connection and shares one database with the rest of the host. Identity tables
 * are **not** here: `@veren/agent-person` owns persons and `@veren/auth-core`
 * owns user credentials, and this package only references their ids.
 *
 * 经济的持久化层：设计点名的每张表，只在这里声明一次，作为 `@veren/orm` 实体。
 *
 * 实体交给调用方已经拥有的 `DataSource`——通常是注册为 `ctx.verenOrm` 的那一个——因此经济
 * 系统从不另开连接，与宿主其余部分共用一个数据库。身份表**不在这里**：`@veren/agent-person`
 * 拥有人员，`@veren/auth-core` 拥有用户凭据，本包只引用它们的 id。
 *
 * @module @veren/economy-store
 */

export * from './columns.ts'
export * from './accounts.ts'
export * from './quests.ts'
export * from './market.ts'
export * from './craft.ts'
export * from './patron.ts'
export * from './evolution.ts'
export * from './session.ts'
export * from './operator.ts'

import { AccountSchema, EntrySchema, HoldSchema, TransactionSchema } from './accounts.ts'
import { DeliverySchema, QuestSchema, SettlementSchema } from './quests.ts'
import { ConsumptionSchema, LicenseSchema, ListingSchema, OrderSchema, VersionSchema } from './market.ts'
import { CraftSchema, NegotiationSchema, ReputationSchema } from './craft.ts'
import { AllowanceSchema, ApprovalSchema, ParametersSchema, UsageSchema } from './patron.ts'
import { SessionBindingSchema } from './session.ts'
import { OperatorReadSchema } from './operator.ts'
import {
  BaselineSchema, CandidateSchema, ConnectorSchema, EVOLUTION_ENTITIES, ExplorationSchema, NicheSchema,
  TrialSchema,
} from './evolution.ts'

/**
 * Every economy entity, ordered the way money moves: accounts and their ledger,
 * tasks and settlements, the market and its licenses, production, then patron
 * budgets and published parameters.
 *
 * 全部经济实体，按资金流动顺序排列：账户与其账本、任务与结算、市场与其授权、生产、
 * 最后是用户预算与已发布参数。
 */
export const ECONOMY_ENTITIES = [
  // 账户与账本 / Accounts and ledger
  AccountSchema, TransactionSchema, EntrySchema, HoldSchema,
  // 任务与结算 / Quests and settlement
  QuestSchema, DeliverySchema, SettlementSchema,
  // 市场与授权 / Market and licenses
  ListingSchema, VersionSchema, OrderSchema, LicenseSchema, ConsumptionSchema,
  // 生产与声誉 / Production and reputation
  CraftSchema, ReputationSchema, NegotiationSchema,
  // 用户预算、用量与参数 / Patron budgets, usage and parameters
  AllowanceSchema, ApprovalSchema, UsageSchema, ParametersSchema, SessionBindingSchema,
  // 运营者读取审计 / Operator read audit
  OperatorReadSchema,
  // 进化、谱系与受控外界 / Evolution, lineage and controlled external access
  ...EVOLUTION_ENTITIES,
] as const

/** The evolution entities, re-exported for callers that register only that slice. 进化实体，供只注册该切片的调用方使用。 */
export { EVOLUTION_ENTITIES, BaselineSchema, CandidateSchema, ConnectorSchema, ExplorationSchema, NicheSchema, TrialSchema }

/** The physical table names the economy owns, for diagnostics and migrations. 经济拥有的物理表名，供诊断与迁移使用。 */
export const ECONOMY_TABLES: readonly string[] = ECONOMY_ENTITIES
  .map(schema => schema.tableName ?? schema.name)
  .sort()
