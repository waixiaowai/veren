/**
 * Quest tables: a quest template and one character's state for one quest. The
 * template is content; the state row is the claim a settlement checks.
 *
 * 委托表：委托模板与一个角色对一份委托的状态。模板是内容；状态行是结算校验的认领事实。
 *
 * @module @veren/game-character/entities/quest
 */

import { EntitySchema } from '@veren/orm'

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
