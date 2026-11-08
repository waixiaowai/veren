/**
 * Schema repair for databases written by earlier builds. Synchronisation adds new
 * tables and columns but never removes an index and never upgrades one, so a database
 * from before this repair can carry the write journal's composite index as a plain
 * (non-unique) index, the wallet's transaction key as a plain index and the settlement
 * key as a plain index. Two characters reusing one request id would then collide only
 * in application code, not in the database. This module adds the newer columns and
 * rebuilds every declared unique index that exists without UNIQUE — refusing loudly
 * instead of dropping rows when duplicates are already present.
 *
 * 旧构建写出的数据库的结构修复。同步只加表/加列、从不删索引、也从不升级索引，因此早于本修复的库可能把写入日志
 * 的复合索引、钱包交易键与结算键都建成普通（非唯一）索引。两个角色复用同一请求 id 时只在应用层相撞，数据库层
 * 并不相撞。本模块补上新列，并把每个"已存在但没有 UNIQUE"的声明唯一索引重建——若已存在重复行则明确失败，
 * 绝不静默删数据。
 *
 * @module @veren/game-character/schema-migration
 */

import type { DataSource } from '@veren/orm'
import { JOURNAL_LEGACY_INDEX, JOURNAL_TABLE, WALLET_ACCOUNTS_TABLE } from './table-contract.ts'

/** One column repair, applied only when the table lacks the column. 一次列修复：仅当表缺该列时执行。 */
interface ColumnRepair {
  readonly table: string
  readonly column: string
  readonly definition: string
}

/** One expected unique index, resolved to physical names. 一个应有唯一索引，已解析为物理名。 */
export interface UniqueIndex {
  readonly name: string
  readonly table: string
  readonly columns: readonly string[]
}

/** The columns newer builds read from tables that already exist in older files. 新构建从旧文件已有表读取的列。 */
const COLUMNS: readonly ColumnRepair[] = [
  { table: JOURNAL_TABLE, column: 'scope', definition: "TEXT NOT NULL DEFAULT ''" },
  { table: WALLET_ACCOUNTS_TABLE, column: 'version', definition: 'INTEGER NOT NULL DEFAULT 0' },
  { table: 'game_test_case', column: 'assertions_json', definition: "TEXT NOT NULL DEFAULT '[]'" },
  { table: 'game_test_case', column: 'manual', definition: 'INTEGER NOT NULL DEFAULT 0' },
  { table: 'game_feedback', column: 'fixed_version', definition: "TEXT NOT NULL DEFAULT ''" },
]

/** The partial unique index the case-feedback binding needs: one feedback version is proved by one case. 案例-反馈绑定所需的部分唯一索引：一个反馈版本只由一个案例证明。 */
const TEST_CASE_BINDING_INDEX = 'game_test_case_feedback_version_uq'

/** The partial unique DDL; empty feedback ids stay out so author regression cases never collide. 部分唯一 DDL；空反馈 id 不参与，作者回归案例不会相撞。 */
const TEST_CASE_BINDING_DDL = 'CREATE UNIQUE INDEX IF NOT EXISTS "game_test_case_feedback_version_uq"'
  + ' ON "game_test_case" ("feedback_id", "version") WHERE "feedback_id" <> \'\''

/**
 * A unique index that cannot be rebuilt because the table already holds duplicates.
 * 因表中已有重复行而无法重建的唯一索引。
 */
export class SchemaRepairError extends Error {
  /** Stable machine-readable code. 稳定机器可读错误码。 */
  readonly code = 'GAME_SCHEMA_REPAIR'

  /**
   * @param index - the index that cannot become unique.
   * @param samples - the duplicate key samples, one JSON object per row.
   */
  constructor(readonly index: UniqueIndex, readonly samples: readonly string[]) {
    super(
      `cannot make index ${index.name} unique on ${index.table}(${index.columns.join(', ')}): `
      + `the table already holds duplicate keys (${samples.join(' | ')}); remove them before starting`,
    )
    this.name = 'SchemaRepairError'
  }
}

/** The unique indexes the current schema declares, resolved from entity metadata. 当前模式声明的唯一索引，从实体 metadata 解析。 */
export function declaredUniqueIndexes(source: DataSource): readonly UniqueIndex[] {
  return source.entityMetadatas.flatMap(metadata => metadata.uniques.map(unique => ({
    name: unique.name,
    table: metadata.tableName,
    columns: unique.properties.map(property => metadata.findColumn(property)?.databaseName ?? property),
  })))
}

/**
 * Repair one legacy database in place.
 * @param source - the opened character data source.
 * @returns the migrations actually applied, for the startup log.
 */
export async function repairLegacySchema(source: DataSource): Promise<readonly string[]> {
  const applied: string[] = []
  for (const repair of COLUMNS) {
    if (await hasColumn(source, repair.table, repair.column)) continue
    await source.query(`ALTER TABLE "${repair.table}" ADD COLUMN "${repair.column}" ${repair.definition}`)
    applied.push(`add ${repair.table}.${repair.column}`)
  }
  if (await hasIndex(source, JOURNAL_LEGACY_INDEX)) {
    await source.query(`DROP INDEX IF EXISTS "${JOURNAL_LEGACY_INDEX}"`)
    applied.push(`drop index ${JOURNAL_LEGACY_INDEX}`)
  }
  await source.query(TEST_CASE_BINDING_DDL)
  applied.push(`ensure index ${TEST_CASE_BINDING_INDEX}`)
  applied.push(...await repairUniqueIndexes(source))
  return applied
}

/** Rebuild every declared unique index that exists without UNIQUE, refusing on existing duplicates. 把每个存在但无 UNIQUE 的声明唯一索引重建；已有重复即拒绝。 */
async function repairUniqueIndexes(source: DataSource): Promise<readonly string[]> {
  const applied: string[] = []
  for (const index of declaredUniqueIndexes(source)) {
    const ddl = await indexSql(source, index.name)
    if (ddl === undefined) {
      await source.query(createUniqueStatement(index))
      applied.push(`create unique index ${index.name}`)
      continue
    }
    if (/\bUNIQUE\b/i.test(ddl)) continue
    const samples = await duplicateSamples(source, index)
    if (samples.length > 0) throw new SchemaRepairError(index, samples)
    await source.query(`DROP INDEX IF EXISTS "${index.name}"`)
    await source.query(createUniqueStatement(index))
    applied.push(`rebuild unique index ${index.name}`)
  }
  return applied
}

/** The CREATE UNIQUE INDEX statement for one resolved index. 一个已解析索引的 CREATE UNIQUE INDEX 语句。 */
function createUniqueStatement(index: UniqueIndex): string {
  const columns = index.columns.map(column => `"${column}"`).join(', ')
  return `CREATE UNIQUE INDEX IF NOT EXISTS "${index.name}" ON "${index.table}" (${columns})`
}

/** The stored DDL of one index, or undefined when it does not exist. 一个索引已存的 DDL；不存在时返回 undefined。 */
async function indexSql(source: DataSource, name: string): Promise<string | undefined> {
  const result = await source.query<{ readonly rows: readonly Record<string, unknown>[] }>(
    "SELECT sql FROM sqlite_master WHERE type = 'index' AND name = ?", [name],
  )
  const sql = result.rows[0]?.['sql']
  return typeof sql === 'string' ? sql : undefined
}

/** Sample duplicate keys of one would-be unique index. 抽样一个将成为唯一的索引上的重复键。 */
async function duplicateSamples(source: DataSource, index: UniqueIndex): Promise<readonly string[]> {
  const columns = index.columns.map(column => `"${column}"`).join(', ')
  const result = await source.query<{ readonly rows: readonly Record<string, unknown>[] }>(
    `SELECT ${columns}, COUNT(*) AS duplicates FROM "${index.table}" GROUP BY ${columns} HAVING COUNT(*) > 1 LIMIT 5`,
  )
  return result.rows.map(row => JSON.stringify(row))
}

/** Whether one table already carries one column. 某表是否已带某列。 */
async function hasColumn(source: DataSource, table: string, column: string): Promise<boolean> {
  if (!await hasTable(source, table)) return true
  const result = await source.query<{ readonly rows: readonly Record<string, unknown>[] }>(`PRAGMA table_info("${table}")`)
  return result.rows.some(row => row['name'] === column)
}

/** Whether one table exists at all. 某表是否存在。 */
async function hasTable(source: DataSource, table: string): Promise<boolean> {
  const result = await source.query<{ readonly rows: readonly Record<string, unknown>[] }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?", [table],
  )
  return result.rows.length > 0
}

/** Whether one index exists at all. 某索引是否存在。 */
async function hasIndex(source: DataSource, name: string): Promise<boolean> {
  const result = await source.query<{ readonly rows: readonly Record<string, unknown>[] }>(
    "SELECT name FROM sqlite_master WHERE type = 'index' AND name = ?", [name],
  )
  return result.rows.length > 0
}
