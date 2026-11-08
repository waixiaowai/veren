/**
 * Studio tables: the studio, its membership, its spending decisions, the capability
 * assets shared into it and its escrowed contracts. The material/equipment shared-stock table
 * was retired in Phase C2 and stays in existing databases as read-only history.
 *
 * 工作室表：工作室、成员资格、共享库存、公共支出决议、共享进它的能力资产，以及它的托管合同。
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
