/**
 * Legacy data cleanup for the plugin-economy cutover, speaking raw SQL so it keeps working
 * after the retired tables left `CHARACTER_ENTITIES`: close the player market's open material
 * listings and hand the held stock back to the seller, and copy the old learned-skill rows into
 * the live `game_skill` table. Both actions are idempotent — the listing update only touches rows
 * still `open`, and the skill copy only inserts missing (person, skill) pairs — so a retried run
 * or a restart neither refunds twice nor duplicates a grant. The storefront-version repair over
 * the live plugin tables stays on the ORM because those tables are still entities.
 *
 * 插件经济切换的旧数据清理，直接使用裸 SQL，因此在退役表离开 `CHARACTER_ENTITIES` 后仍可运行：关闭玩家市场里
 * 仍开放的材料挂单并把冻结库存还给卖方，把旧已学技能行复制到仍在使用的 `game_skill` 表。两个动作都幂等——
 * 挂单更新只碰仍是 `open` 的行，技能复制只插入缺失的（人、技能）对——因此重试或重启既不会二次归还，也不会重复
 * 授予。基于在线插件表的商店版本修复仍走 ORM，因为那些表仍是实体。
 *
 * @module @veren/game-character/legacy-cleanup
 */

import type { DataSource, EntityManager } from '@veren/orm'
import { PluginOfferSchema, PluginVersionSchema } from './entities.ts'
import { compareSemver } from './plugin-rules.ts'
import type { AtomicWriter } from './tx.ts'

/** One listing this cleanup closed. 本次清理关闭的一条挂单。 */
export interface ClosedListing {
  readonly listingId: string
  readonly seller: string
  readonly itemKey: string
  readonly quantity: number
}

/** What one market cleanup did. 一次市场清理做了什么。 */
export interface CloseMarketReport {
  readonly closed: readonly ClosedListing[]
  /** Open listings a racing cleanup closed first. 被并发清理先行关闭的开放挂单。 */
  readonly raced: readonly string[]
}

/** What one skill copy did. 一次技能复制做了什么。 */
export interface BackfillSkillsReport {
  readonly copied: readonly { readonly personId: string; readonly skillId: string; readonly level: number }[]
  /** Old rows whose (person, skill) already existed in the new table. 新表已存在的旧行。 */
  readonly alreadyPresent: readonly string[]
}

/** One offer whose stored current version trails its highest published version. 一个在售版本落后于最高已发布版本的商品。 */
export interface OfferVersionRepair {
  readonly offerName: string
  readonly fromVersion: string
  readonly toVersion: string
}

/**
 * Cancel every still-open legacy material listing and credit its quantity back to the seller.
 * The conditional status update makes two racing cleanups close a listing exactly once.
 * 取消每一条仍开放的旧材料挂单，并把数量退回卖方。条件状态更新让两个并发清理恰好关闭一条挂单一次。
 * @param writer - the atomic writer over the character database.
 * @returns what was closed and what a racer closed first.
 */
export async function closeLegacyMarket(writer: AtomicWriter): Promise<CloseMarketReport> {
  return await writer.source.manager.transaction(async manager => {
    if (!await tableExists(manager, 'game_listings')) return { closed: [], raced: [] }
    const open = await manager.query('SELECT id, seller, item_key, quantity FROM game_listings WHERE status = ?', ['open'])
    const closed: ClosedListing[] = []
    const raced: string[] = []
    for (const row of open.rows) {
      const listing = listingOf(row)
      const updated = await manager.query(
        "UPDATE game_listings SET status = 'cancelled' WHERE id = ? AND status = 'open'", [listing.listingId],
      )
      if (updated.affected !== 1) { raced.push(listing.listingId); continue }
      await manager.query(
        'INSERT INTO game_inventory (person_id, item_key, amount) VALUES (?, ?, ?) '
        + 'ON CONFLICT(person_id, item_key) DO UPDATE SET amount = amount + excluded.amount',
        [listing.seller, listing.itemKey, listing.quantity],
      )
      closed.push(listing)
    }
    return { closed, raced }
  })
}

/** Read one legacy listing row defensively, coercing the bigint-backed quantity. 防御性读取一条旧挂单行，并转换 bigint 数量。 */
function listingOf(row: Readonly<Record<string, unknown>>): ClosedListing {
  return {
    listingId: String(row['id']), seller: String(row['seller']),
    itemKey: String(row['item_key']), quantity: Number(row['quantity']),
  }
}

/**
 * Copy the old `game_skills` rows into the live `game_skill` table, one (person, skill) pair
 * each. An existing pair is left alone, so repeating the copy never duplicates or rewrites a row.
 * 把旧 `game_skills` 行复制到在用的 `game_skill` 表，每个（人、技能）对一行。已存在的对不动，因此重复复制
 * 绝不重复或重写。
 * @param source - the data source carrying both tables.
 * @param now - the clock, injectable for tests.
 * @returns what was copied and what already existed.
 */
export async function backfillLegacySkills(source: DataSource, now: () => number = Date.now): Promise<BackfillSkillsReport> {
  return await source.manager.transaction(async manager => {
    if (!await tableExists(manager, 'game_skills')) return { copied: [], alreadyPresent: [] }
    const oldRows = await manager.query('SELECT person_id, skill_id, level FROM game_skills')
    const copied: { personId: string; skillId: string; level: number }[] = []
    const alreadyPresent: string[] = []
    for (const row of oldRows.rows) {
      const personId = String(row['person_id'])
      const skillId = String(row['skill_id'])
      const level = Number(row['level'])
      const existing = await manager.query(
        'SELECT 1 AS present FROM game_skill WHERE person_id = ? AND skill_id = ?', [personId, skillId],
      )
      if (existing.rows.length > 0) { alreadyPresent.push(`${personId}:${skillId}`); continue }
      await manager.query(
        'INSERT INTO game_skill (person_id, skill_id, level, source_plugin, create_time, update_time) VALUES (?, ?, ?, ?, ?, ?)',
        [personId, skillId, level, 'legacy', now(), now()],
      )
      copied.push({ personId, skillId, level })
    }
    return { copied, alreadyPresent }
  })
}

/**
 * Plan the storefront-version repair for every offer whose `current_version` is empty or behind
 * the highest version it has a row for. The comparison is the domain's SemVer rule, so a lower
 * injected version can never be promoted and a missing version row can never be invented.
 * 为每个 `current_version` 为空或落后于其最高版本行的商品规划在售版本修复。比较采用 domain 的 SemVer 规则，
 * 因此更低的版本绝不会被提升，缺失的版本行也绝不会被编造。
 * @param source - the data source carrying the offer and version tables.
 * @returns the repairs a real run would apply.
 */
export async function planOfferCurrentVersions(source: DataSource): Promise<readonly OfferVersionRepair[]> {
  const manager = source.manager
  const offers = await manager.getRepository(PluginOfferSchema).find()
  const versions = await manager.getRepository(PluginVersionSchema).find()
  const repairs: OfferVersionRepair[] = []
  for (const offer of offers) {
    let highest = ''
    for (const row of versions) {
      if (row.offer_name !== offer.name) continue
      if (highest === '' || compareSemver(row.version, highest) > 0) highest = row.version
    }
    if (highest === '') continue
    const current = offer.current_version.trim()
    if (current !== '' && compareSemver(current, highest) >= 0) continue
    repairs.push({ offerName: offer.name, fromVersion: current, toVersion: highest })
  }
  return repairs
}

/**
 * Apply the storefront-version repair, idempotently: a second run plans nothing.
 * 应用在售版本修复，幂等：第二次运行不会规划任何修复。
 * @param source - the data source carrying the offer and version tables.
 * @param now - the clock, injectable for tests.
 * @returns the repairs that were applied.
 */
export async function repairOfferCurrentVersions(source: DataSource, now: () => number = Date.now): Promise<readonly OfferVersionRepair[]> {
  const repairs = await planOfferCurrentVersions(source)
  const offers = source.manager.getRepository(PluginOfferSchema)
  for (const repair of repairs) {
    const row = await offers.findOneBy({ name: repair.offerName })
    if (row === undefined) continue
    await offers.save({ ...row, current_version: repair.toVersion, update_time: now() })
  }
  return repairs
}
/** Whether one archived table still exists in this database. 本库中是否仍存在某张归档表。 */
async function tableExists(manager: EntityManager, table: string): Promise<boolean> {
  const result = await manager.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?", [table])
  return result.rows.length > 0
}