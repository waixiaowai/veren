/**
 * Legacy-table helpers for the retired equipment economy. The tables are no longer entities,
 * so a test that exercises the one-off cleanup or migration scripts creates them with raw DDL
 * exactly as an old database carries them. This is also the proof that the archived tables stay
 * readable after they left `CHARACTER_ENTITIES`.
 *
 * 已退役装备经济的旧表辅助。它们不再是实体，因此需要测试一次性清理或迁移脚本的用例用裸 DDL 按旧库原样建表。
 * 这同时证明了归档表在离开 `CHARACTER_ENTITIES` 之后仍然可读。
 *
 * @module @veren/game-character/tests/legacy-schema
 */

import type { DataSource } from '@veren/orm'

/** The legacy DDL, kept in the exact shape the retired entities created. 旧 DDL，保持退役实体当初创建的形状。 */
const LEGACY_DDL: readonly string[] = [
  'CREATE TABLE IF NOT EXISTS game_equipment ('
  + 'id TEXT PRIMARY KEY, person_id TEXT, slot TEXT, label TEXT, install_ref TEXT, durability INTEGER, equipped INTEGER)',
  'CREATE TABLE IF NOT EXISTS game_inventory ('
  + 'person_id TEXT, item_key TEXT, amount INTEGER, PRIMARY KEY (person_id, item_key))',
  'CREATE TABLE IF NOT EXISTS game_listings ('
  + 'id TEXT PRIMARY KEY, seller TEXT, item_key TEXT, quantity INTEGER, price_vc INTEGER, status TEXT, '
  + 'buyer TEXT, create_time INTEGER, update_time INTEGER)',
  'CREATE TABLE IF NOT EXISTS game_skills ('
  + 'person_id TEXT, skill_id TEXT, level INTEGER, PRIMARY KEY (person_id, skill_id))',
  'CREATE TABLE IF NOT EXISTS game_studio_assets ('
  + 'studio_id TEXT, item_key TEXT, amount INTEGER, PRIMARY KEY (studio_id, item_key))',
  'CREATE TABLE IF NOT EXISTS game_craft_cooldowns ('
  + 'person_id TEXT PRIMARY KEY, ready_at INTEGER, update_time INTEGER)',
]

/**
 * Create every retired table on one source, as an old database would have it. 在一个数据源上按旧库样子创建全部退役表。
 * @param source - the data source to add the legacy tables to.
 */
export async function createLegacyTables(source: DataSource): Promise<void> {
  for (const statement of LEGACY_DDL) await source.query(statement)
}

/** Seed one archived equipment row. 写入一行归档装备。 */
export async function seedLegacyEquipment(
  source: DataSource, id: string, personId: string, installRef: string,
): Promise<void> {
  await source.query(
    'INSERT INTO game_equipment (id, person_id, slot, label, install_ref, durability, equipped) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [id, personId, 'tool', id, installRef, 100, 1],
  )
}

/** Seed one archived market listing. 写入一条归档市场挂单。 */
export async function seedLegacyListing(
  source: DataSource, id: string, seller: string, status: string, quantity = 2, itemKey = 'wood',
): Promise<void> {
  await source.query(
    'INSERT INTO game_listings (id, seller, item_key, quantity, price_vc, status, buyer, create_time, update_time) '
    + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [id, seller, itemKey, quantity, 10, status, '', 1, 1],
  )
}

/** Seed one archived learned-skill row. 写入一行归档已学技能。 */
export async function seedLegacySkill(
  source: DataSource, personId: string, skillId: string, level: number,
): Promise<void> {
  await source.query(
    'INSERT INTO game_skills (person_id, skill_id, level) VALUES (?, ?, ?)', [personId, skillId, level],
  )
}

/** Read one archived inventory amount through raw SQL. 通过裸 SQL 读一个归档库存数量。 */
export async function legacyStockOf(source: DataSource, personId: string, itemKey: string): Promise<number> {
  const result = await source.query(
    'SELECT amount FROM game_inventory WHERE person_id = ? AND item_key = ?', [personId, itemKey],
  )
  return result.rows.length === 0 ? 0 : Number(result.rows[0]?.['amount'])
}

/** Read every archived row of one table through raw SQL. 通过裸 SQL 读一张归档表的全部行。 */
export async function legacyRowsOf(source: DataSource, table: string): Promise<readonly Record<string, unknown>[]> {
  const result = await source.query(`SELECT * FROM ${table} ORDER BY rowid`)
  return result.rows
}
