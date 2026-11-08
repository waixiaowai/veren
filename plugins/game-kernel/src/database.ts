/**
 * Which connection carries the kernel's tables.
 *
 * An embedded host can hand the kernel a data source that already carries the
 * three entities, so runs share one transaction scope with the rest of the
 * deployment. A profile install cannot: its ORM row is YAML and cannot declare
 * entity objects, so the service opens its own SQLite file next to the economy's
 * (resolved against `DSH_HOME` when set).
 *
 * 哪条连接承载内核的表。
 *
 * 嵌入宿主可以把已带三张实体的数据源交给内核，运行因此与部署其余部分共享同一事务范围。profile 安装
 * 做不到：它的 ORM 行是 YAML，无法声明实体对象，因此服务在经济库旁边打开自己的 SQLite 文件（有
 * `DSH_HOME` 时按它解析）。
 *
 * @module @veren/game-kernel/database
 */

import { isAbsolute, resolve } from 'node:path'
import { DataSource } from '@veren/orm'
import { DEFAULT_SQLITE_PRAGMAS } from '@veren/orm/driver/sqlite'
import { KERNEL_ENTITIES } from './entities.ts'
import type { KernelConfig } from './types.ts'

/** The kernel settings that describe its connection. 描述内核连接的配置。 */
export interface KernelSettings extends KernelConfig {
  readonly databaseFile: string
  readonly autoSync: boolean
}

/** The defaults a deployment starts from. 部署的起始默认值。 */
export const DEFAULT_KERNEL_SETTINGS: KernelSettings = {
  leaseMs: 60_000, maxAttempts: 3, databaseFile: 'game-kernel.sqlite', autoSync: true,
  backoffMs: 15_000, maxBackoffMs: 300_000,
}

/** List the kernel entities a data source does not carry. 列出数据源缺少的内核实体。 */
export function missingKernelEntities(source: DataSource): readonly string[] {
  const missing: string[] = []
  for (const schema of KERNEL_ENTITIES) {
    try {
      source.getMetadata(schema)
    } catch {
      missing.push(schema.name)
    }
  }
  return missing
}

/** Resolve the service's own database file. 解析服务自有的数据库文件。 */
export function kernelDatabaseFile(settings: KernelSettings): string | undefined {
  if (settings.databaseFile === '') return undefined
  if (isAbsolute(settings.databaseFile)) return settings.databaseFile
  return resolve(process.env['DSH_HOME'] ?? process.cwd(), settings.databaseFile)
}

/** One expected unique index, resolved to physical names. 一个应有唯一索引，已解析为物理名。 */
interface KernelUniqueIndex {
  readonly name: string
  readonly table: string
  readonly columns: readonly string[]
}

/** A unique index that cannot be rebuilt because the table already holds duplicates. 因表中已有重复行而无法重建的唯一索引。 */
export class KernelSchemaError extends Error {
  /** Stable machine-readable code. 稳定机器可读错误码。 */
  readonly code = 'GAME_SCHEMA_REPAIR'

  /**
   * @param index - the index that cannot become unique.
   * @param samples - the duplicate key samples, one JSON object per row.
   */
  constructor(readonly index: KernelUniqueIndex, readonly samples: readonly string[]) {
    super(
      `cannot make index ${index.name} unique on ${index.table}(${index.columns.join(', ')}): `
      + `the table already holds duplicate keys (${samples.join(' | ')}); remove them before starting`,
    )
    this.name = 'KernelSchemaError'
  }
}

/** The unique indexes the kernel schema declares, resolved from entity metadata. 内核模式声明的唯一索引，从实体 metadata 解析。 */
export function declaredKernelUniques(source: DataSource): readonly KernelUniqueIndex[] {
  return source.entityMetadatas.flatMap(metadata => metadata.uniques.map(unique => ({
    name: unique.name,
    table: metadata.tableName,
    columns: unique.properties.map(property => metadata.findColumn(property)?.databaseName ?? property),
  })))
}

/** The stored DDL of one index, or undefined when it does not exist. 一个索引已存的 DDL；不存在时返回 undefined。 */
async function indexSql(source: DataSource, name: string): Promise<string | undefined> {
  const result = await source.query<{ readonly rows: readonly Record<string, unknown>[] }>(
    "SELECT sql FROM sqlite_master WHERE type = 'index' AND name = ?", [name],
  )
  const sql = result.rows[0]?.['sql']
  return typeof sql === 'string' ? sql : undefined
}

/** The CREATE UNIQUE INDEX statement for one resolved index. 一个已解析索引的 CREATE UNIQUE INDEX 语句。 */
function createUniqueStatement(index: KernelUniqueIndex): string {
  const columns = index.columns.map(column => `"${column}"`).join(', ')
  return `CREATE UNIQUE INDEX IF NOT EXISTS "${index.name}" ON "${index.table}" (${columns})`
}

/** Sample duplicate keys of one would-be unique index. 抽样一个将成为唯一的索引上的重复键。 */
async function duplicateSamples(source: DataSource, index: KernelUniqueIndex): Promise<readonly string[]> {
  const columns = index.columns.map(column => `"${column}"`).join(', ')
  const result = await source.query<{ readonly rows: readonly Record<string, unknown>[] }>(
    `SELECT ${columns}, COUNT(*) AS duplicates FROM "${index.table}" GROUP BY ${columns} HAVING COUNT(*) > 1 LIMIT 5`,
  )
  return result.rows.map(row => JSON.stringify(row))
}

/** Rebuild every declared unique index that exists without UNIQUE, refusing on existing duplicates. 把每个存在但无 UNIQUE 的声明唯一索引重建；已有重复即拒绝。 */
export async function repairKernelUniques(source: DataSource): Promise<readonly string[]> {
  const applied: string[] = []
  for (const index of declaredKernelUniques(source)) {
    const ddl = await indexSql(source, index.name)
    if (ddl === undefined) {
      await source.query(createUniqueStatement(index))
      applied.push(`create unique index ${index.name}`)
      continue
    }
    if (/\bUNIQUE\b/i.test(ddl)) continue
    const samples = await duplicateSamples(source, index)
    if (samples.length > 0) throw new KernelSchemaError(index, samples)
    await source.query(`DROP INDEX IF EXISTS "${index.name}"`)
    await source.query(createUniqueStatement(index))
    applied.push(`rebuild unique index ${index.name}`)
  }
  return applied
}

/** Open the service's own database with the kernel entities and the ORM's connection pragmas. 用内核实体与 ORM 连接 pragma 打开服务自有数据库。 */
export async function openKernelDatabase(settings: KernelSettings): Promise<DataSource> {
  const filename = kernelDatabaseFile(settings)
  if (filename === undefined) throw new Error('game-kernel: no shared kernel entities and no databaseFile configured')
  const source = new DataSource({
    type: 'sqlite', filename, entities: [...KERNEL_ENTITIES], synchronize: settings.autoSync,
    sqlitePragmas: DEFAULT_SQLITE_PRAGMAS,
  })
  await source.initialize()
  try {
    await repairKernelUniques(source)
  } catch (error) {
    await source.destroy()
    throw error
  }
  return source
}
