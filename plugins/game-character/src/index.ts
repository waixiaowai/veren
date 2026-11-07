/**
 * @veren/game-character — durable characters for the playable game.
 *
 * One Cordis service over four tables (character, proficiency, skills,
 * equipment), applying `@veren/game-domain` rules on read and write. It never
 * schedules work or calls a model; that is the kernel's and runner's job.
 *
 * @veren/game-character — 可玩游戏的持久角色。
 *
 * 一个 Cordis 服务、四张表（角色、熟练度、技能、装备），读写时应用 `@veren/game-domain` 规则。
 * 它不调度工作也不调用模型；那是内核与运行器的职责。
 *
 * @module @veren/game-character
 */

import { GameCharacterService } from './service.ts'

export { GameCharacterService, Config, name as GAME_CHARACTER_NAME } from './service.ts'
export type { Config as CharacterConfig } from './service.ts'
export { CharacterBook } from './character.ts'
export { CHARACTER_HTTP_PREFIX } from './http.ts'
export { STARTER_CATALOG } from './content.ts'
export type { StarterCatalog, StarterProfession, StarterStoreItem } from './content.ts'
export { LocalInstallRegistry, packageNameOf } from './install.ts'
export type { InstallRegistry } from './install.ts'
export type { CreateCharacterInput, ProjectRow, QuestCompletion, QuestRow, SavedWork, WorkRow } from './character.ts'
export { CHARACTER_ENTITIES, AssetRevisionSchema, AssetSchema, AssetUsageSchema, CharacterSchema, ContractSchema, EquipmentSchema, InventorySchema, ListingSchema, ProficiencySchema, QuestSchema, SkillSchema, StudioAssetSchema, StudioDecisionSchema, StudioMemberSchema, StudioSchema, WalletAccountSchema, WalletEntrySchema, WalletTransactionSchema } from './entities.ts'
export { GameWallet, SYSTEM_ACCOUNTS } from './wallet.ts'
export type { WalletTransfer, WalletView } from './wallet.ts'
export { GameMarket, MARKET_FEE_BPS, feeOf } from './market.ts'
export type { ListingRow } from './market.ts'
export { AssetBook } from './asset.ts'
export type { AssetInput, AssetRow } from './asset.ts'
export { StudioBook, escrowAccount, studioAccount } from './studio.ts'
export type { ContractInput, ContractRow, DecisionRow, StudioRow } from './studio.ts'
export { RunMetricBook } from './metrics.ts'
export type { MetricSummaryRow, RunMetricInput, RunMetricRow } from './metrics.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** The game character service. 游戏角色服务。 */
    gameCharacter: GameCharacterService
  }
}

/** The Loader entry: the service class is the plugin. Loader 入口：服务类即插件。 */
export default GameCharacterService
