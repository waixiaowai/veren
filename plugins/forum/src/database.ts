/**
 * Database opening: turn the plugin's configuration into one `DataSource`.
 *
 * The forum's tables and `@veren/auth-core`'s tables are registered on the **same**
 * data source, which is what lets one database serve both the site's login and its
 * content. `synchronize` is off in production and on only for SQLite, where the
 * installer is expected to create the schema on first run — a destructive default
 * that would be wrong on a server dialect.
 *
 * 打开数据库：把插件配置变成唯一一个 `DataSource`。
 *
 * 论坛的表与 `@veren/auth-core` 的表注册在**同一个**数据源上，这正是让一个数据库同时服务站点登录与内容的原因。
 * 生产环境关闭 `synchronize`，只有 SQLite 打开——安装器预期在首次运行时建表——在服务端方言上那个破坏性默认值是错的。
 *
 * @module @veren/forum/database
 */

import { DataSource, type DataSourceOptions } from '@veren/orm'
import { createAuthEntities, getAuthTables } from '@veren/auth-core'
import { FORUM_ENTITIES } from '@veren/forum-store'
import { isAbsolute, resolve } from 'node:path'
import type { ForumConfig } from './config.ts'

/**
 * Resolve the SQLite file against the process directory.
 *
 * The ORM hands `filename` straight to the driver, which resolves it against
 * `process.cwd()`. A configuration that says `forum.sqlite` therefore opens a different
 * file depending on where the process started — which is how a probe and the running
 * host ended up looking at two different databases. Making it absolute once, here,
 * keeps "the site's database" a single stable thing.
 * 相对文件名按进程目录解析。ORM 把 `filename` 直接交给驱动，而驱动按 `process.cwd()` 解析。因此写着 `forum.sqlite`
 * 的配置会因为进程从哪里启动而打开不同的文件——探针与运行中的宿主就是这样看着两个不同的数据库。在这里一次性转成绝对路径，
 * 让「站点的数据库」保持唯一且稳定。
 * @param file - the configured path.
 * @returns the absolute path.
 */
function resolveFile(file: string): string {
  return isAbsolute(file) ? file : resolve(process.cwd(), file)
}

/**
 * Build the option object for one dialect.
 *
 * The auth tables are resolved with the default switches (sessions and
 * verification stay in the database), because a single-database deployment has no
 * secondary storage to put them in.
 * 为一种方言构建选项对象。认证表按默认开关解析（会话与验证凭据都留在数据库里），因为单库部署没有可用于存放它们的二级
 * 存储。
 * @param config - the plugin's database block.
 * @returns the options the data source takes.
 */
export function dataSourceOptionsOf(config: ForumConfig['db']): DataSourceOptions {
  const authTables = getAuthTables({})
  const entities = [...FORUM_ENTITIES, ...createAuthEntities(authTables)]
  const common = {
    entities,
    synchronize: config.dialect === 'sqlite',
    logging: false,
  } satisfies Partial<DataSourceOptions>
  if (config.dialect === 'sqlite') return { ...common, type: 'sqlite', filename: resolveFile(config.file) }
  return {
    ...common,
    type: config.dialect,
    host: config.host,
    port: config.port,
    database: config.database,
    username: config.username,
    password: config.password,
  }
}

/**
 * Open the site's database.
 *
 * Returning a promise rather than a data source keeps the caller free to decide
 * when to pay the cost, and makes the failure visible at the one place that can
 * report it.
 * 打开站点的数据库。返回 promise 而不是数据源，使调用方自由决定何时支付这份成本，并让失败在那个能报告它的地方显现。
 * @param config - the plugin's database block.
 * @returns the initialised data source.
 */
export async function openDatabase(config: ForumConfig['db']): Promise<DataSource> {
  const options = dataSourceOptionsOf(config)
  if (process.env.FORUM_DEBUG_IDENTITY === '1') {
    // 探针：把真正交给驱动的路径打出来。相对路径会被驱动按 `process.cwd()` 解析，而这正是「两个进程看着不同库」的来源。
    // Probe: print the path actually handed to the driver. A relative path is resolved
    // against `process.cwd()`, which is exactly how two processes end up reading
    // different databases.
    process.stderr.write(`[forum] openDatabase cwd=${process.cwd()} options=${JSON.stringify(options)}\n`)
  }
  const source = new DataSource(options)
  await source.initialize()
  return source
}
