/**
 * The character tables: one row per person, one row per (person, profession)
 * proficiency, one per learned skill and one per owned equipment item.
 *
 * 角色表：每人一行、每人每职业一行熟练度、每项已学技能一行、每件已拥有装备一行。
 *
 * @module @veren/game-character/entities
 */

import { EntitySchema } from '@veren/orm'

/** One character row. 一行角色。 */
export interface CharacterEntity {
  readonly person_id: string
  readonly name: string
  readonly profession: string
  readonly energy: number
  readonly focus: number
  readonly credit: number
  readonly mood: number
  readonly create_time: number
  readonly update_time: number
}

/** One proficiency row. 一行熟练度。 */
export interface ProficiencyEntity {
  readonly person_id: string
  readonly profession: string
  readonly value: number
}

/** One learned skill row. 一行已学技能。 */
export interface SkillEntity {
  readonly person_id: string
  readonly skill_id: string
  readonly level: number
}

/** One owned equipment row. 一行已拥有装备。 */
export interface EquipmentEntity {
  readonly id: string
  readonly person_id: string
  readonly slot: string
  readonly label: string
  readonly install_ref: string
  readonly durability: number
  /** 1 when equipped, 0 when owned but waiting in the bag. 1 表示已装备，0 表示已拥有但放在背包里。 */
  readonly equipped: number
}

/** The `game_characters` table. `game_characters` 表。 */
export const CharacterSchema = new EntitySchema<CharacterEntity>({
  name: 'GameCharacter',
  tableName: 'game_characters',
  columns: {
    person_id: { type: 'varchar', length: 64, primary: true },
    name: { type: 'varchar', length: 120 },
    profession: { type: 'varchar', length: 64 },
    energy: { type: 'bigint', default: 80 },
    focus: { type: 'bigint', default: 500 },
    credit: { type: 'bigint', default: 100 },
    mood: { type: 'bigint', default: 60 },
    create_time: { type: 'bigint', default: 0 },
    update_time: { type: 'bigint', default: 0 },
  },
  indices: [],
})

/** The `game_proficiency` table. `game_proficiency` 表。 */
export const ProficiencySchema = new EntitySchema<ProficiencyEntity>({
  name: 'GameProficiency',
  tableName: 'game_proficiency',
  columns: {
    person_id: { type: 'varchar', length: 64, primary: true },
    profession: { type: 'varchar', length: 64, primary: true },
    value: { type: 'bigint', default: 0 },
  },
  indices: [],
})

/** The `game_skills` table. `game_skills` 表。 */
export const SkillSchema = new EntitySchema<SkillEntity>({
  name: 'GameSkill',
  tableName: 'game_skills',
  columns: {
    person_id: { type: 'varchar', length: 64, primary: true },
    skill_id: { type: 'varchar', length: 64, primary: true },
    level: { type: 'bigint', default: 1 },
  },
  indices: [],
})

/** The `game_equipment` table. `game_equipment` 表。 */
export const EquipmentSchema = new EntitySchema<EquipmentEntity>({
  name: 'GameEquipment',
  tableName: 'game_equipment',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    person_id: { type: 'varchar', length: 64 },
    slot: { type: 'varchar', length: 16 },
    label: { type: 'varchar', length: 120 },
    install_ref: { type: 'varchar', length: 200 },
    durability: { type: 'bigint', default: 100 },
    equipped: { type: 'bigint', default: 1 },
  },
  indices: [],
})

/** One inventory row. 一行库存。 */
export interface InventoryEntity {
  readonly person_id: string
  readonly item_key: string
  readonly amount: number
}

/** The `game_inventory` table. `game_inventory` 表。 */
export const InventorySchema = new EntitySchema<InventoryEntity>({
  name: 'GameInventory',
  tableName: 'game_inventory',
  columns: {
    person_id: { type: 'varchar', length: 64, primary: true },
    item_key: { type: 'varchar', length: 64, primary: true },
    amount: { type: 'bigint', default: 0 },
  },
  indices: [],
})

/** One quest row. 一行委托。 */
export interface QuestEntity {
  readonly id: string
  readonly title: string
  readonly description: string
  readonly profession: string
  readonly difficulty: number
  readonly energy_cost: number
  readonly min_credit: number
  readonly reward_vc: number
  readonly acceptance_json: readonly string[]
  readonly status: string
  readonly posted_by: string
  readonly workspace: string
  readonly owner_person: string
  readonly create_time: number
  readonly update_time: number
}

/** The `game_quests` table. `game_quests` 表。 */
export const QuestSchema = new EntitySchema<QuestEntity>({
  name: 'GameQuest',
  tableName: 'game_quests',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    title: { type: 'varchar', length: 160 },
    description: { type: 'text', default: '' },
    profession: { type: 'varchar', length: 64 },
    difficulty: { type: 'bigint', default: 1 },
    energy_cost: { type: 'bigint', default: 20 },
    min_credit: { type: 'bigint', default: 0 },
    reward_vc: { type: 'bigint', default: 0 },
    acceptance_json: { type: 'json', default: '[]' },
    status: { type: 'varchar', length: 16 },
    posted_by: { type: 'varchar', length: 64 },
    workspace: { type: 'text', default: '' },
    owner_person: { type: 'varchar', length: 64, default: '' },
    create_time: { type: 'bigint', default: 0 },
    update_time: { type: 'bigint', default: 0 },
  },
  indices: [],
})

/** One wallet account row. 一个钱包账户行。 */
export interface WalletAccountEntity {
  readonly id: string
  readonly available: number
}

/** One wallet transaction row; `business_key` makes issuance and payment idempotent. 一行钱包交易；`business_key` 保证发行与支付幂等。 */
export interface WalletTransactionEntity {
  readonly id: string
  readonly business_key: string
  readonly kind: string
  readonly reference_id: string
  readonly create_time: number
}

/** One wallet entry row. 一行钱包分录。 */
export interface WalletEntryEntity {
  readonly id: string
  readonly transaction_id: string
  readonly account_id: string
  readonly direction: string
  readonly amount: number
  readonly create_time: number
}

/** The `game_wallet_accounts` table. `game_wallet_accounts` 表。 */
export const WalletAccountSchema = new EntitySchema<WalletAccountEntity>({
  name: 'GameWalletAccount',
  tableName: 'game_wallet_accounts',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    available: { type: 'bigint', default: 0 },
  },
  indices: [],
})

/** The `game_wallet_transactions` table. `game_wallet_transactions` 表。 */
export const WalletTransactionSchema = new EntitySchema<WalletTransactionEntity>({
  name: 'GameWalletTransaction',
  tableName: 'game_wallet_transactions',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    business_key: { type: 'varchar', length: 200 },
    kind: { type: 'varchar', length: 32 },
    reference_id: { type: 'varchar', length: 64 },
    create_time: { type: 'bigint', default: 0 },
  },
  indices: [],
})

/** The `game_wallet_entries` table. `game_wallet_entries` 表。 */
export const WalletEntrySchema = new EntitySchema<WalletEntryEntity>({
  name: 'GameWalletEntry',
  tableName: 'game_wallet_entries',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    transaction_id: { type: 'varchar', length: 64 },
    account_id: { type: 'varchar', length: 64 },
    direction: { type: 'varchar', length: 8 },
    amount: { type: 'bigint', default: 0 },
    create_time: { type: 'bigint', default: 0 },
  },
  indices: [],
})

/** One studio row. 一行工作室。 */
export interface StudioEntity {
  readonly id: string
  readonly name: string
  readonly owner_person: string
  readonly create_time: number
}

/** One studio membership row. 一行工作室成员。 */
export interface StudioMemberEntity {
  readonly studio_id: string
  readonly person_id: string
  readonly role: string
}

/** One contract row: escrowed multi-party work with pre-agreed splits. 一行合同：预先约定分成的多人托管工作。 */
export interface ContractEntity {
  readonly id: string
  readonly studio_id: string
  readonly title: string
  readonly organizer: string
  readonly worker: string
  readonly reviewer: string
  readonly total_vc: number
  readonly worker_bps: number
  readonly reviewer_bps: number
  readonly status: string
  readonly create_time: number
  readonly update_time: number
}

/** The `game_studios` table. `game_studios` 表。 */
export const StudioSchema = new EntitySchema<StudioEntity>({
  name: 'GameStudio',
  tableName: 'game_studios',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    name: { type: 'varchar', length: 160 },
    owner_person: { type: 'varchar', length: 64 },
    create_time: { type: 'bigint', default: 0 },
  },
  indices: [],
})

/** The `game_studio_members` table. `game_studio_members` 表。 */
export const StudioMemberSchema = new EntitySchema<StudioMemberEntity>({
  name: 'GameStudioMember',
  tableName: 'game_studio_members',
  columns: {
    studio_id: { type: 'varchar', length: 64, primary: true },
    person_id: { type: 'varchar', length: 64, primary: true },
    role: { type: 'varchar', length: 32 },
  },
  indices: [],
})

/** The `game_contracts` table. `game_contracts` 表。 */
export const ContractSchema = new EntitySchema<ContractEntity>({
  name: 'GameContract',
  tableName: 'game_contracts',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    studio_id: { type: 'varchar', length: 64 },
    title: { type: 'varchar', length: 160 },
    organizer: { type: 'varchar', length: 64 },
    worker: { type: 'varchar', length: 64 },
    reviewer: { type: 'varchar', length: 64 },
    total_vc: { type: 'bigint', default: 0 },
    worker_bps: { type: 'bigint', default: 0 },
    reviewer_bps: { type: 'bigint', default: 0 },
    status: { type: 'varchar', length: 16 },
    create_time: { type: 'bigint', default: 0 },
    update_time: { type: 'bigint', default: 0 },
  },
  indices: [],
})

/** One market listing row. 一行市场挂单。 */
export interface ListingEntity {
  readonly id: string
  readonly seller: string
  readonly item_key: string
  readonly quantity: number
  readonly price_vc: number
  readonly status: string
  readonly buyer: string
  readonly create_time: number
  readonly update_time: number
}

/** The `game_listings` table. `game_listings` 表。 */
export const ListingSchema = new EntitySchema<ListingEntity>({
  name: 'GameListing',
  tableName: 'game_listings',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    seller: { type: 'varchar', length: 64 },
    item_key: { type: 'varchar', length: 64 },
    quantity: { type: 'bigint', default: 1 },
    price_vc: { type: 'bigint', default: 0 },
    status: { type: 'varchar', length: 16 },
    buyer: { type: 'varchar', length: 64, default: '' },
    create_time: { type: 'bigint', default: 0 },
    update_time: { type: 'bigint', default: 0 },
  },
  indices: [],
})

/** One capability asset row (a tool or a skill). 一行能力资产（工具或技能）。 */
export interface AssetEntity {
  readonly id: string
  readonly kind: string
  readonly name: string
  readonly profession: string
  readonly owner: string
  readonly version: number
  readonly status: string
  readonly create_time: number
  readonly update_time: number
}

/** One asset revision row. 一行资产修订。 */
export interface AssetRevisionEntity {
  readonly id: string
  readonly asset_id: string
  readonly version: number
  readonly note: string
  readonly author: string
  readonly create_time: number
}

/** One asset-usage row: which run used which asset version. 一行资产使用记录：哪次运行用了哪个版本。 */
export interface AssetUsageEntity {
  readonly run_id: string
  readonly asset_id: string
  readonly version: number
  readonly create_time: number
}

/** The `game_assets` table. `game_assets` 表。 */
export const AssetSchema = new EntitySchema<AssetEntity>({
  name: 'GameAsset',
  tableName: 'game_assets',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    kind: { type: 'varchar', length: 16 },
    name: { type: 'varchar', length: 160 },
    profession: { type: 'varchar', length: 64 },
    owner: { type: 'varchar', length: 64 },
    version: { type: 'bigint', default: 1 },
    status: { type: 'varchar', length: 16 },
    create_time: { type: 'bigint', default: 0 },
    update_time: { type: 'bigint', default: 0 },
  },
  indices: [],
})

/** The `game_asset_revisions` table. `game_asset_revisions` 表。 */
export const AssetRevisionSchema = new EntitySchema<AssetRevisionEntity>({
  name: 'GameAssetRevision',
  tableName: 'game_asset_revisions',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    asset_id: { type: 'varchar', length: 64 },
    version: { type: 'bigint', default: 1 },
    note: { type: 'text', default: '' },
    author: { type: 'varchar', length: 64 },
    create_time: { type: 'bigint', default: 0 },
  },
  indices: [],
})

/** The `game_asset_usages` table. `game_asset_usages` 表。 */
export const AssetUsageSchema = new EntitySchema<AssetUsageEntity>({
  name: 'GameAssetUsage',
  tableName: 'game_asset_usages',
  columns: {
    run_id: { type: 'varchar', length: 64, primary: true },
    asset_id: { type: 'varchar', length: 64 },
    version: { type: 'bigint', default: 1 },
    create_time: { type: 'bigint', default: 0 },
  },
  indices: [],
})

/** One studio shared-stock row. 一行工作室共享库存。 */
export interface StudioAssetEntity {
  readonly studio_id: string
  readonly item_key: string
  readonly amount: number
}

/** One studio decision row. 一行工作室决议。 */
export interface StudioDecisionEntity {
  readonly id: string
  readonly studio_id: string
  readonly title: string
  readonly proposer: string
  readonly amount: number
  readonly recipient: string
  readonly status: string
  readonly approver: string
  readonly create_time: number
  readonly update_time: number
}

/** The `game_studio_assets` table. `game_studio_assets` 表。 */
export const StudioAssetSchema = new EntitySchema<StudioAssetEntity>({
  name: 'GameStudioAsset',
  tableName: 'game_studio_assets',
  columns: {
    studio_id: { type: 'varchar', length: 64, primary: true },
    item_key: { type: 'varchar', length: 64, primary: true },
    amount: { type: 'bigint', default: 0 },
  },
  indices: [],
})

/** The `game_studio_decisions` table. `game_studio_decisions` 表。 */
export const StudioDecisionSchema = new EntitySchema<StudioDecisionEntity>({
  name: 'GameStudioDecision',
  tableName: 'game_studio_decisions',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    studio_id: { type: 'varchar', length: 64 },
    title: { type: 'varchar', length: 160 },
    proposer: { type: 'varchar', length: 64 },
    amount: { type: 'bigint', default: 0 },
    recipient: { type: 'varchar', length: 64 },
    status: { type: 'varchar', length: 16 },
    approver: { type: 'varchar', length: 64, default: '' },
    create_time: { type: 'bigint', default: 0 },
    update_time: { type: 'bigint', default: 0 },
  },
  indices: [],
})

/** One autonomous project row. 一行自主项目。 */
export interface ProjectEntity {
  readonly id: string
  readonly owner: string
  readonly title: string
  readonly kind: string
  readonly workspace: string
  readonly acceptance_json: readonly string[]
  readonly status: string
  readonly create_time: number
  readonly update_time: number
}

/** The `game_projects` table. `game_projects` 表。 */
export const ProjectSchema = new EntitySchema<ProjectEntity>({
  name: 'GameProject',
  tableName: 'game_projects',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    owner: { type: 'varchar', length: 64 },
    title: { type: 'varchar', length: 160 },
    kind: { type: 'varchar', length: 16 },
    workspace: { type: 'text', default: '' },
    acceptance_json: { type: 'json', default: '[]' },
    status: { type: 'varchar', length: 16 },
    create_time: { type: 'bigint', default: 0 },
    update_time: { type: 'bigint', default: 0 },
  },
  indices: [],
})

/** One real-run metric row. 一行真实运行指标。 */
export interface RunMetricEntity {
  readonly run_id: string
  readonly goal_id: string
  readonly goal_title: string
  readonly owner: string
  readonly success: number
  readonly duration_ms: number
  readonly uncached_input_tokens: number
  readonly output_tokens: number
  readonly cache_read_tokens: number
  readonly cache_write_tokens: number
  readonly evidence_count: number
  readonly create_time: number
}

/** The `game_run_metrics` table. `game_run_metrics` 表。 */
export const RunMetricSchema = new EntitySchema<RunMetricEntity>({
  name: 'GameRunMetric',
  tableName: 'game_run_metrics',
  columns: {
    run_id: { type: 'varchar', length: 64, primary: true },
    goal_id: { type: 'varchar', length: 64 },
    goal_title: { type: 'varchar', length: 160 },
    owner: { type: 'varchar', length: 64, default: '' },
    success: { type: 'bigint', default: 0 },
    duration_ms: { type: 'bigint', default: 0 },
    uncached_input_tokens: { type: 'bigint', default: 0 },
    output_tokens: { type: 'bigint', default: 0 },
    cache_read_tokens: { type: 'bigint', default: 0 },
    cache_write_tokens: { type: 'bigint', default: 0 },
    evidence_count: { type: 'bigint', default: 0 },
    create_time: { type: 'bigint', default: 0 },
  },
  indices: [],
})

/** One delivered work row owned by one identity. 一行属于某身份的作品记录。 */
export interface WorkEntity {
  readonly id: string
  readonly owner: string
  readonly goal_id: string
  readonly title: string
  readonly workspace: string
  readonly evidence_json: readonly string[]
  readonly create_time: number
}

/** The `game_works` table. `game_works` 表。 */
export const WorkSchema = new EntitySchema<WorkEntity>({
  name: 'GameWork',
  tableName: 'game_works',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    owner: { type: 'varchar', length: 64 },
    goal_id: { type: 'varchar', length: 64 },
    title: { type: 'varchar', length: 160 },
    workspace: { type: 'text', default: '' },
    evidence_json: { type: 'json', default: '[]' },
    create_time: { type: 'bigint', default: 0 },
  },
  indices: [],
})

/** One capability asset shared into one studio. 一项被共享到工作室的能力资产。 */
export interface StudioCapabilityEntity {
  readonly studio_id: string
  readonly asset_id: string
  readonly curator: string
  readonly create_time: number
}

/** The `game_studio_capabilities` table. `game_studio_capabilities` 表。 */
export const StudioCapabilitySchema = new EntitySchema<StudioCapabilityEntity>({
  name: 'GameStudioCapability',
  tableName: 'game_studio_capabilities',
  columns: {
    studio_id: { type: 'varchar', length: 64, primary: true },
    asset_id: { type: 'varchar', length: 64, primary: true },
    curator: { type: 'varchar', length: 64 },
    create_time: { type: 'bigint', default: 0 },
  },
  indices: [],
})

/** One character's state for one quest. 一个角色对一份委托的状态。 */
export interface QuestStateEntity {
  readonly person_id: string
  readonly quest_id: string
  readonly status: string
  readonly update_time: number
}

/** The `game_quest_states` table. `game_quest_states` 表。 */
export const QuestStateSchema = new EntitySchema<QuestStateEntity>({
  name: 'GameQuestState',
  tableName: 'game_quest_states',
  columns: {
    person_id: { type: 'varchar', length: 64, primary: true },
    quest_id: { type: 'varchar', length: 64, primary: true },
    status: { type: 'varchar', length: 16 },
    update_time: { type: 'bigint', default: 0 },
  },
  indices: [],
})

/** Every character table. 角色全部表。 */
export const CHARACTER_ENTITIES = [
  CharacterSchema, ProficiencySchema, SkillSchema, EquipmentSchema, InventorySchema, QuestSchema, QuestStateSchema,
  WalletAccountSchema, WalletTransactionSchema, WalletEntrySchema,
  StudioSchema, StudioMemberSchema, ContractSchema, ListingSchema,
  AssetSchema, AssetRevisionSchema, AssetUsageSchema,
  StudioAssetSchema, StudioDecisionSchema, StudioCapabilitySchema, ProjectSchema, RunMetricSchema, WorkSchema,
] as const
