/**
 * Character-domain tables: the character row itself, its per-profession proficiency and its
 * credit facts. Learned skills, owned equipment and inventory were retired with the equipment
 * economy in Phase C2 and stay in existing databases as read-only history.
 *
 * 角色域表：角色行本身、其每职业熟练度与信用事实。已学技能、已拥有装备与库存已随 Phase C2 的装备经济退役，
 * 作为只读历史留在既有数据库中。
 *
 * @module @veren/game-character/entities/character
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
/** One credit fact row: credit is kept as concrete facts per profession. 一行信用事实：信用按职业保留为具体事实。 */
export interface CreditEventEntity {
  readonly id: string
  readonly person_id: string
  readonly profession: string
  readonly event: string
  readonly delta: number
  readonly reference: string
  readonly create_time: number
}

/** The `game_credit_events` table. `game_credit_events` 表。 */
export const CreditEventSchema = new EntitySchema<CreditEventEntity>({
  name: 'GameCreditEvent',
  tableName: 'game_credit_events',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    person_id: { type: 'varchar', length: 64 },
    profession: { type: 'varchar', length: 64 },
    event: { type: 'varchar', length: 32 },
    delta: { type: 'bigint', default: 0 },
    reference: { type: 'varchar', length: 200, default: '' },
    create_time: { type: 'bigint', default: 0 },
  },
  indices: [
    { name: 'game_credit_events_person', columns: ['person_id'] },
  ],
})
