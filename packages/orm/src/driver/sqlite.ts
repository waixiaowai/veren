/**
 * SQLite entry: registers the `sqlite` dialect and defaults to Node's built-in
 * `node:sqlite`. Other platforms (Cloudflare D1, libSQL, Bun) reuse the same dialect
 * by passing a `client`. Every pool this driver opens itself also applies one
 * connection pragma set — WAL, a busy timeout and synchronous NORMAL by default — so
 * a real deployment never has to remember raw `PRAGMA` calls and a competing writer
 * waits for the lock instead of failing on the first collision. Pass `sqlitePragmas`
 * on the data source options to override the set.
 *
 * SQLite 入口：注册 `sqlite` 方言，连接默认走 Node 内建 `node:sqlite`。其他平台（Cloudflare D1、
 * libSQL、Bun）只需传 `client`，同一方言即可复用。本驱动自己打开的每个连接池还会应用一组连接 pragma——
 * 默认 WAL、忙等待超时与 synchronous NORMAL——因此真实部署不必自己记着执行裸 `PRAGMA`，竞争写者会等待
 * 锁而不是第一次撞锁就失败。可在 data source options 上传 `sqlitePragmas` 覆盖该组值。
 *
 * @module @veren/orm/driver/sqlite
 */

import type { DataSourceOptions } from '../types.ts'
import { BaseDriver, poolFromOptions, type ClientPool, type PoolOpener } from './driver.ts'
import { SqliteCatalog } from './catalog.ts'
import { openNodeSqlitePool } from './node-sqlite-client.ts'
import { registerDriver } from './registry.ts'
import { SqliteDialect } from './sqlite-dialect.ts'

/** 方言名。 / Dialect name. */
export const type = 'sqlite'

/** The connection pragmas one SQLite pool applies after it opens. 一个 SQLite 连接池打开后应用的连接 pragma。 */
export interface SqlitePragmaOptions {
  /** `journal_mode`; WAL lets readers run beside one writer. `journal_mode`；WAL 让读者与写者并行。 */
  readonly journalMode?: 'wal' | 'delete' | 'truncate' | 'persist' | 'memory' | 'off'
  /** `busy_timeout` in milliseconds; a competing writer waits this long. `busy_timeout` 毫秒；竞争写者等待时长。 */
  readonly busyTimeoutMs?: number
  /** `synchronous`; NORMAL is the WAL-friendly default. `synchronous`；NORMAL 是 WAL 友好默认值。 */
  readonly synchronous?: 'off' | 'normal' | 'full' | 'extra'
}

/** The pragma values a deployment gets without asking. 未显式配置时得到的 pragma 值。 */
export const DEFAULT_SQLITE_PRAGMAS: Required<SqlitePragmaOptions> = {
  journalMode: 'wal',
  busyTimeoutMs: 5_000,
  synchronous: 'normal',
}

declare module '../types.ts' {
  interface DataSourceOptions {
    /** SQLite connection pragmas applied after the pool opens. 连接池打开后应用的 SQLite 连接 pragma。 */
    sqlitePragmas?: SqlitePragmaOptions
  }
}

/** The whitelist one pragma keyword must belong to. 一个 pragma 关键字必须属于的白名单。 */
const JOURNAL_MODES = ['WAL', 'DELETE', 'TRUNCATE', 'PERSIST', 'MEMORY', 'OFF'] as const

/** The whitelist one `synchronous` keyword must belong to. 一个 `synchronous` 关键字必须属于的白名单。 */
const SYNCHRONOUS_LEVELS = ['OFF', 'NORMAL', 'FULL', 'EXTRA'] as const

/** SQLite 驱动：方言固定，连接可注入。 / SQLite driver: fixed dialect, injectable connection. */
export class SqliteDriver extends BaseDriver {
  constructor(options: DataSourceOptions) {
    super(new SqliteDialect(), options, pragmaPool, new SqliteCatalog())
  }
}

/** Open the default pool, then apply the pragmas when this driver owns the connection. 打开默认池，连接归本驱动时再应用 pragma。 */
const pragmaPool: PoolOpener = async (options) => {
  const pool = await poolFromOptions(options, openNodeSqlitePool)
  if (options.client !== undefined) return pool
  await applyPragmas(pool, resolvedPragmas(options))
  return pool
}

/** The defaults merged with the caller's overrides. 默认值合并调用方的覆盖。 */
function resolvedPragmas(options: DataSourceOptions): Required<SqlitePragmaOptions> {
  return { ...DEFAULT_SQLITE_PRAGMAS, ...options.sqlitePragmas }
}

/** Apply one pragma set to the pool's single connection. 把一组 pragma 应用到连接池的唯一连接。 */
async function applyPragmas(pool: ClientPool, pragmas: Required<SqlitePragmaOptions>): Promise<void> {
  const client = await pool.acquire()
  try {
    for (const statement of pragmaStatements(pragmas)) await client.query(statement)
  } finally {
    await pool.release(client)
  }
}

/** The statements one pragma set turns into. 一组 pragma 转成的语句。 */
export function pragmaStatements(pragmas: Required<SqlitePragmaOptions>): readonly string[] {
  const timeout = Math.max(0, Math.trunc(pragmas.busyTimeoutMs))
  return [
    `PRAGMA journal_mode = ${keywordOf(pragmas.journalMode, JOURNAL_MODES)}`,
    `PRAGMA busy_timeout = ${String(timeout)}`,
    `PRAGMA synchronous = ${keywordOf(pragmas.synchronous, SYNCHRONOUS_LEVELS)}`,
  ]
}

/** Upper-case a value after checking its whitelist; an unknown value fails loud. 校验白名单后转大写；未知值直接失败。 */
function keywordOf(value: string, allowed: readonly string[]): string {
  const keyword = value.toUpperCase()
  if (!allowed.includes(keyword)) {
    throw new Error(`sqlite pragma value "${value}" is not supported; use one of ${allowed.join(', ')}`)
  }
  return keyword
}

registerDriver({ type, create: (options) => new SqliteDriver(options) })

export { SqliteDialect }
