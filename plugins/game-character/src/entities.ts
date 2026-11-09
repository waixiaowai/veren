/**
 * The character tables, kept as one import surface: the domain schema modules hold
 * the definitions, this barrel re-exports them unchanged and keeps the ordered table
 * list `CHARACTER_ENTITIES` that activation synchronises.
 *
 * 角色表，保持为单一导入面：定义在各领域 schema 模块中，本 barrel 原样重导出，并保留激活时同步用的有序表清单
 * `CHARACTER_ENTITIES`。
 *
 * The order of `CHARACTER_ENTITIES` is part of the contract: changing it changes the
 * order synchronisation creates the tables in, so keep it as it is.
 * `CHARACTER_ENTITIES` 的顺序是契约的一部分：改动它会改变同步建表的顺序，因此保持原样。
 *
 * Retired tables (equipment, inventory, market listings, studio assets, capability assets,
 * the old `game_skills` and craft cooldowns) are deliberately absent: they stay in existing
 * databases as read-only history, but nothing synchronises, reads or writes them.
 * 已退役的表（装备、库存、市场挂单、工作室资产、能力资产、旧 `game_skills` 与制作冷却）刻意不在清单里：它们作为
 * 只读历史留在既有数据库中，但不再被同步、读取或写入。
 *
 * @module @veren/game-character/entities
 */

import { CharacterSchema, CreditEventSchema, ProficiencySchema } from './entities/character.ts'
import { JournalSchema } from './entities/journal.ts'
import {
  AuthorClaimSchema, PluginObservationSchema, PluginOfferSchema, PluginSkillSchema, PluginVersionSchema,
} from './entities/plugin-catalog.ts'
import {
  PluginFeedbackSchema, PluginLicenseSchema, PluginOrderSchema, PluginTestCaseSchema, PluginTrialSchema,
} from './entities/plugin-commerce.ts'
import { PluginSnapshotSchema } from './entities/plugin-snapshot.ts'
import { QuestSchema, QuestStateSchema } from './entities/quest.ts'
import { CancellationSchema, SettlementSchema, StarterGrantSchema } from './entities/settlement.ts'
import {
  ContractSchema, StudioDecisionSchema, StudioLicenseSchema, StudioMemberSchema, StudioSchema,
} from './entities/studio.ts'
import { WalletAccountSchema, WalletEntrySchema, WalletTransactionSchema } from './entities/wallet.ts'
import { ProjectSchema, RunMetricSchema, WorkSchema } from './entities/work.ts'

export * from './entities/character.ts'
export * from './entities/quest.ts'
export * from './entities/wallet.ts'
export * from './entities/studio.ts'
export * from './entities/work.ts'
export * from './entities/journal.ts'
export * from './entities/settlement.ts'
export * from './entities/plugin-catalog.ts'
export * from './entities/plugin-commerce.ts'
export * from './entities/plugin-snapshot.ts'

/** Every character table. 角色全部表。 */
export const CHARACTER_ENTITIES = [
  CharacterSchema, ProficiencySchema, QuestSchema, QuestStateSchema,
  WalletAccountSchema, WalletTransactionSchema, WalletEntrySchema,
  StudioSchema, StudioMemberSchema, ContractSchema,
  StudioDecisionSchema, ProjectSchema, RunMetricSchema, WorkSchema,
  JournalSchema, CreditEventSchema, SettlementSchema,
  StarterGrantSchema, CancellationSchema,
  PluginObservationSchema, PluginOfferSchema, PluginVersionSchema, AuthorClaimSchema, PluginSkillSchema,
  PluginOrderSchema, PluginLicenseSchema, PluginTrialSchema, PluginFeedbackSchema, PluginTestCaseSchema,
  PluginSnapshotSchema, StudioLicenseSchema,
] as const
