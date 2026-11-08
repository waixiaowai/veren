/**
 * Starter quest seeding: the catalogue the world publishes must have a durable row
 * before any character can take it, because a settlement reads the persisted quest
 * template and a missing row would make the quest unreachable and unsettleable.
 * Seeding is idempotent: an existing row wins, so a restart never rewrites a quest.
 *
 * 初始委托播种：世界发布的目录必须在任何角色接取前就有持久行，因为结算读取持久委托模板，缺行会让委托不可达、
 * 也无法结算。播种是幂等的：已存在的行取胜，因此重启不会重写委托。
 *
 * @module @veren/game-character/seed
 */

import type { DataSource } from '@veren/orm'
import { SERVER_CATALOG } from './catalog.ts'
import { CharacterSchema, QuestSchema, StarterGrantSchema } from './entities.ts'

/** Write every starter quest the database does not carry yet.
 * @param source - the opened character data source.
 * @param now - the clock, injectable for tests.
 * @returns how many quest rows this run created.
 */
export async function seedQuests(source: DataSource, now: number = Date.now()): Promise<number> {
  const repo = source.manager.getRepository(QuestSchema)
  let created = 0
  for (const quest of SERVER_CATALOG.quests) {
    const existing = await repo.findOneBy({ id: quest.id })
    if (existing !== undefined) continue
    await repo.save({
      id: quest.id, title: quest.title, description: quest.description, profession: quest.profession,
      difficulty: quest.difficulty, energy_cost: quest.energyCost, min_credit: quest.minCredit,
      reward_vc: quest.rewardVc, acceptance_json: quest.acceptance, status: 'open', posted_by: 'world',
      workspace: '', owner_person: '', create_time: now, update_time: now,
    })
    created += 1
  }
  return created
}

/**
 * Record a starter grant for every character row that has none, without paying it.
 * Such a row predates the grant table, so its package was issued long ago; without
 * this migration the recovery path would read the missing row as a crashed creation
 * and issue a second package. Grant rows written here are the same authority the
 * recovery path and the purchase path read.
 * 为每个没有授予行的角色行补记一条起步包授予，但不付钱。这类行早于授予表，其起步包早已发放；没有这次迁移，
 * 恢复路径会把缺失的行当成"创建中断"从而发放第二份。这里写入的授予行就是恢复路径与购买路径读取的同一权威。
 * @param source - the opened character data source.
 * @param now - the clock, injectable for tests.
 * @returns how many grant rows this migration inserted.
 */
export async function backfillStarterGrants(source: DataSource, now: number = Date.now()): Promise<number> {
  const characters = await source.manager.getRepository(CharacterSchema).find()
  const grants = source.manager.getRepository(StarterGrantSchema)
  let created = 0
  for (const row of characters) {
    const granted = await grants.findOneBy({ person_id: row.person_id })
    if (granted !== undefined) continue
    await grants.save({ person_id: row.person_id, create_time: now })
    created += 1
  }
  return created
}
