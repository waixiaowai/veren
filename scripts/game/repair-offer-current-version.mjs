#!/usr/bin/env node
/**
 * Repair `game_plugin_offer.current_version` when it trails the highest published version row.
 * A published 0.2.0 whose storefront stayed 0.1.0 made trials preview an old version, so this
 * tool recomputes the highest version per offer with the domain's SemVer rule and moves the
 * storefront forward. It never invents a version and never downgrades; a second run plans nothing.
 *
 * 修复 `game_plugin_offer.current_version` 落后于最高已发布版本行的情况。已发布 0.2.0 但在售停在 0.1.0 会让
 * 试用预览旧版本，因此本工具按 domain 的 SemVer 规则重算每个商品的最高版本并前移在售版本。它绝不编造版本、
 * 绝不降级；第二次运行不会规划任何修复。
 *
 * Usage / 用法:
 *   node scripts/game/repair-offer-current-version.mjs [--db <file.sqlite>|--dsn <file.sqlite>] [--dry-run]
 *
 * @module @veren/scripts/repair-offer-current-version
 */

import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

/** The workspace root, two levels above this script. 本脚本上两级的工作区根。 */
const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)))
/** The default character database inside the stable test node. 稳定测试节点内的默认角色库。 */
const DEFAULT_DB = join(ROOT, 'deepseek/.dsh/game-character.sqlite')

/** Print the accepted flags. 打印接受的参数。 */
function usage() {
  console.log(`repair-offer-current-version — move an offer's storefront version to its highest published version
usage: node scripts/game/repair-offer-current-version.mjs [--db <file.sqlite>|--dsn <file.sqlite>] [--dry-run]
  --db       character SQLite file, or sqlite:<path>; --dsn is its alias
             Default: deepseek/.dsh/game-character.sqlite
  --dry-run  list the repairs without writing
Only offers whose current_version is empty or behind their highest version row are repaired.
只修复 current_version 为空或落后于最高版本行的商品。`)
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

/** Refuse a database that has no offer tables, with a stable code instead of a raw SQL error. 对没有商品表的库给出稳定错误码而不是裸 SQL 错误。 */
async function requireOfferSchema(source, dbFile) {
  const result = await source.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'game_plugin_offer'")
  if (result.rows.length === 0) {
    console.error(JSON.stringify({
      code: 'GAME_SCHEMA_MIGRATION_REQUIRED',
      message: `no plugin offer table exists in ${dbFile}`,
      hint: 'start the host once so the character service synchronises its schema, then rerun this repair',
    }, null, 2))
    process.exitCode = 3
    return false
  }
  return true
}

/** Run one repair and print the JSON report. 执行一次修复并打印 JSON 报告。 */
async function main() {
  const flags = flagsOf(process.argv.slice(2))
  if (flags.has('help')) { usage(); return }
  const dbFile = databasePathOf(flags)
  const { DataSource, character } = await loadRuntime()
  const source = new DataSource({ type: 'sqlite', filename: dbFile, entities: [...character.CHARACTER_ENTITIES], synchronize: false })
  await source.initialize()
  try {
    if (!await requireOfferSchema(source, dbFile)) return
    if (flags.has('dry-run')) {
      const repairs = await character.planOfferCurrentVersions(source)
      console.log(JSON.stringify({ dryRun: true, database: dbFile, repairs, totals: { repairs: repairs.length } }, null, 2))
      return
    }
    const repaired = await character.repairOfferCurrentVersions(source)
    console.log(JSON.stringify({ database: dbFile, repaired, totals: { repaired: repaired.length } }, null, 2))
  } finally {
    await source.destroy()
  }
}

await main()
