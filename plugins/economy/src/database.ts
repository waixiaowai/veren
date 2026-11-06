/**
 * Which connection carries the economy tables.
 *
 * The service prefers the host's shared `ctx.verenOrm` data source, because one connection means the
 * economy's writes share a transaction scope with everything else on it. A profile install cannot
 * achieve that: its ORM row is YAML and can declare driver options only, not the entity objects that
 * ORM metadata is fixed from at `initialize()`. In that case the service opens its own SQLite file —
 * the one documented deployment difference between an embedded host and a profile install.
 *
 * 哪条连接承载经济表。
 *
 * 服务优先用宿主的共享 `ctx.verenOrm` 数据源，因为一条连接意味着经济的写入与它上面的其余部分共处同一事务范围。
 * profile 安装做不到这一点：它的 ORM 行是 YAML，只能声明驱动选项，不能声明 ORM 在 `initialize()` 时固定元数据
 * 所需的实体对象。这种情况下服务自己打开一个 SQLite 文件——这是嵌入宿主与 profile 安装之间唯一有文档的部署差异。
 *
 * @module @veren/economy/database
 */

import { isAbsolute, resolve } from 'node:path'
import { DataSource } from '@veren/orm'
import '@veren/orm/driver/sqlite'
import { ECONOMY_ENTITIES } from '@veren/economy-store'
import type { EconomyConfig } from './config.ts'

/**
 * List the economy entities a data source does not carry.
 * @param source - the candidate data source.
 * @returns the missing entity names, empty when the source is complete.
 */
export function missingEntities(source: DataSource): readonly string[] {
  const missing: string[] = []
  for (const schema of ECONOMY_ENTITIES) {
    try {
      source.getMetadata(schema)
    } catch {
      missing.push(schema.name)
    }
  }
  return missing
}

/**
 * Resolve the service's own database file.
 *
 * A relative name resolves against `DSH_HOME` when the host sets it, so a profile install keeps its
 * data inside the home instead of inside whatever directory the process happened to start from.
 * @param settings - the resolved plugin configuration.
 * @returns the absolute file path, or `undefined` when the service must not open its own database.
 */
export function databaseFileOf(settings: EconomyConfig): string | undefined {
  if (settings.databaseFile === '') return undefined
  if (isAbsolute(settings.databaseFile)) return settings.databaseFile
  return resolve(process.env['DSH_HOME'] ?? process.cwd(), settings.databaseFile)
}

/**
 * Open the service's own database with the economy entities.
 * @param settings - the resolved plugin configuration.
 * @returns the initialised data source.
 */
export async function openEconomyDatabase(settings: EconomyConfig): Promise<DataSource> {
  const filename = databaseFileOf(settings)
  if (filename === undefined) throw new Error('economy: no shared economy entities and no databaseFile configured')
  const source = new DataSource({
    type: 'sqlite',
    filename,
    entities: [...ECONOMY_ENTITIES],
    synchronize: settings.autoSync,
  })
  await source.initialize()
  return source
}
