/**
 * Studio tables: the studio, its membership, its spending decisions, its shared plugin
 * licences and its escrowed contracts. The material/equipment shared-stock table was retired
 * in Phase C2 and stays in existing databases as read-only history, as does the old
 * capability-asset table that the licence-sharing model replaced.
 *
 * 工作室表：工作室、成员资格、公共支出决议、共享插件授权与托管合同。材料/装备共享库存表已在 Phase C2 退役，
 * 与共享模型取代的旧能力资产表一样，作为只读历史留在既有数据库中。
 *
 * @module @veren/game-character/entities/studio
 */

import { EntitySchema } from '@veren/orm'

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

/** One studio licence grant: a member shared one exact plugin version with the studio. 一行工作室授权共享：成员把一个精确插件版本共享给工作室。 */
export interface StudioLicenseEntity {
  readonly id: string
  readonly studio_id: string
  readonly offer_name: string
  readonly version: string
  /** The personal licence the grant was shared from. 该共享来源的个人授权。 */
  readonly source_license_id: string
  /** The person who shared it. 发起共享的人。 */
  readonly granted_by: string
  /** active / revoked; a revoked grant is history and never comes back by itself. active / revoked；已撤销是历史，不会自行复活。 */
  readonly status: string
  readonly create_time: number
  readonly update_time: number
}

/**
 * The `game_studio_license` table: one grant per (studio, offer, version). The unique
 * index is the last guard behind the idempotent share command.
 * `game_studio_license` 表：每个（工作室、商品、版本）一行；唯一索引是幂等共享命令背后的最后一道防线。
 */
export const StudioLicenseSchema = new EntitySchema<StudioLicenseEntity>({
  name: 'GameStudioLicense',
  tableName: 'game_studio_license',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    studio_id: { type: 'varchar', length: 64 },
    offer_name: { type: 'varchar', length: 200 },
    version: { type: 'varchar', length: 64 },
    source_license_id: { type: 'varchar', length: 64 },
    granted_by: { type: 'varchar', length: 64 },
    status: { type: 'varchar', length: 16, default: 'active' },
    create_time: { type: 'bigint', default: 0 },
    update_time: { type: 'bigint', default: 0 },
  },
  indices: [],
  uniques: [
    { name: 'game_studio_license_combo_uq', columns: ['studio_id', 'offer_name', 'version'], unique: true },
  ],
})
