#!/usr/bin/env node
/**
 * Close every still-open legacy material listing and hand its held quantity back to the seller,
 * idempotently. The player market is removed with the equipment economy; before its stock table
 * is archived, this reads the listings table the deployment really has (`game_listings`, with
 * `game_market_listings` accepted as the older alias) and only cancels rows still `open`.
 *
 * 关闭每一条仍开放的旧材料挂单并把冻结数量退回卖方，幂等。玩家市场随装备经济移除；在库存表归档前，本脚本读取
 * 部署真实存在的挂单表（`game_listings`，兼容旧名 `game_market_listings`），且只取消仍是 `open` 的行。
 *
 * Usage / 用法:
 *   node scripts/game/close-legacy-market.mjs [--db <file.sqlite>|--dsn <file.sqlite>] [--dry-run]
 *   node scripts/game/close-legacy-market.mjs --help
 *
 * @module @veren/scripts/close-legacy-market
 */

import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

/** The workspace root, two levels above this script. 本脚本上两级的工作区根。 */
const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)))

/** The default character database inside the stable test node. 稳定测试节点内的默认角色库。 */
const DEFAULT_DB = join(ROOT, 'deepseek/.dsh/game-character.sqlite')

/** Print the accepted flags. 打印接受的参数。 */
function usage() {
  console.log(`close-legacy-market — cancel open legacy material listings and return their stock
usage: node scripts/game/close-legacy-market.mjs [--db <file.sqlite>|--dsn <file.sqlite>] [--dry-run]
  --db       character SQLite file, or sqlite:<path>; --dsn is its alias
             Default: deepseek/.dsh/game-character.sqlite
  --dry-run  list the open listings this run would close, writing nothing
Idempotent: a second run finds no open listing and returns closed=[]. 
幂等：第二次运行找不到开放挂单，返回 closed=[]。`)
}

/** Read one `--flag value` pair map from argv. 从 argv 读取 `--flag value` 参数对。 */
function flagsOf(argv) {
  const flags = new Map()
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]
    if (token === '--help' || token === '-h') { flags.set('help', 'true'); continue }
    if (!token.startsWith('--')) continue
    const value = argv[index + 1]
    if (value === undefined || value.startsWith('--')) flags.set(token.slice(2), 'true')
    else { flags.set(token.slice(2), value); index += 1 }
  }
  return flags
}

/** Resolve the database path from --db or its --dsn alias. 从 --db 或其 --dsn 别名解析数据库路径。 */
function databasePathOf(flags) {
  const raw = flags.get('db') ?? flags.get('dsn')
  if (raw === undefined || raw === 'true') return DEFAULT_DB
  return resolve(raw.startsWith('sqlite:') ? raw.slice('sqlite:'.length) : raw)
}

/** Load the runtime modules from the built packages. 从已构建包加载运行时模块。 */
async function loadRuntime() {
  const orm = await import(pathToFileURL(join(ROOT, 'packages/orm/dist/index.js')).href)
  await import(pathToFileURL(join(ROOT, 'packages/orm/dist/driver/sqlite.js')).href)
  const character = await import(pathToFileURL(join(ROOT, 'plugins/game-character/dist/index.js')).href)
  return { DataSource: orm.DataSource, character }
}

/** Find the legacy listing table the database really has, or refuse with a stable code. 找出数据库真实存在的旧挂单表，否则以稳定错误码拒绝。 */
async function listingTableOf(source, dbFile) {
  const result = await source.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('game_listings', 'game_market_listings')")
  const found = result.rows.map(row => String(row['name']))
  if (found.length > 0) return found[0]
  console.error(JSON.stringify({
    code: 'GAME_SCHEMA_MIGRATION_REQUIRED',
    message: `no legacy listing table exists in ${dbFile}`,
    hint: 'this deployment never created the player market table; nothing to close',
  }, null, 2))
  process.exitCode = 3
  return undefined
}

/** List the still-open listings without changing anything. 列出仍开放的挂单，不做任何修改。 */
async function previewOpenListings(source, table) {
  const result = await source.query(`SELECT id, seller, item_key, quantity FROM ${table} WHERE status = 'open' ORDER BY id`)
  return result.rows
}

/** Run one cleanup and print the JSON report. 执行一次清理并打印 JSON 报告。 */
async function main() {
  const flags = flagsOf(process.argv.slice(2))
  if (flags.has('help')) { usage(); return }
  const dbFile = databasePathOf(flags)
  const { DataSource, character } = await loadRuntime()
  const source = new DataSource({ type: 'sqlite', filename: dbFile, entities: [...character.CHARACTER_ENTITIES], synchronize: false })
  await source.initialize()
  try {
    const table = await listingTableOf(source, dbFile)
    if (table === undefined) return
    if (flags.has('dry-run')) {
      const open = await previewOpenListings(source, table)
      console.log(JSON.stringify({ dryRun: true, database: dbFile, table, open, totals: { open: open.length } }, null, 2))
      return
    }
    const wallet = new character.GameWallet(source)
    const writer = new character.AtomicWriter(source, wallet)
    const report = await character.closeLegacyMarket(writer)
    console.log(JSON.stringify({ database: dbFile, table, ...report, totals: { closed: report.closed.length } }, null, 2))
  } finally {
    await source.destroy()
  }
}

await main()
