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
import '@veren/orm/driver/sqlite'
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

/** Open the service's own database with the kernel entities. 打开带内核实体的自有数据库。 */
export async function openKernelDatabase(settings: KernelSettings): Promise<DataSource> {
  const filename = kernelDatabaseFile(settings)
  if (filename === undefined) throw new Error('game-kernel: no shared kernel entities and no databaseFile configured')
  const source = new DataSource({
    type: 'sqlite', filename, entities: [...KERNEL_ENTITIES], synchronize: settings.autoSync,
  })
  await source.initialize()
  return source
}
