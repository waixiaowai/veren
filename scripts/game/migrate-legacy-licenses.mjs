#!/usr/bin/env node
/**
 * Grant plugin licenses for legacy equipment rows through an explicit (installRef -> offer,
 * version) mapping. Rows without a mapping stay on the pending list and are never granted;
 * running the command again or restarting the host never grants twice, because the license
 * id is deterministic and the unique index backs it. The script only reads the old table
 * and never touches equipment, wallet or orders.
 *
 * 通过显式的（installRef -> 商品, 版本）映射为旧装备行发放插件授权。没有映射的行留在待处理清单，绝不发放；
 * 重复执行命令或重启宿主都不会重复发放，因为授权 id 是确定的且唯一索引兜底。脚本只读旧表，绝不动装备、钱包或订单。
 *
 * Usage / 用法:
 *   node scripts/game/migrate-legacy-licenses.mjs --db <file.sqlite> --mapping <mapping.json>
 *   node scripts/game/migrate-legacy-licenses.mjs --help
 *
 * Mapping file / 映射文件（JSON array）:
 *   [{ "installRef": "@acme/tool-pack", "offerName": "@acme/tool-pack", "version": "1.2.0" }]
 *
 * @module @veren/scripts/migrate-legacy-licenses
 */

import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

/** The workspace root, two levels above this script. 本脚本上两级的工作区根。 */
const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)))

/** The default character database inside the stable test node. 稳定测试节点内的默认角色库。 */
const DEFAULT_DB = join(ROOT, 'deepseek/.dsh/game-character.sqlite')

/** Print the accepted flags. 打印接受的参数。 */
function usage() {
  console.log(`migrate-legacy-licenses — grant plugin licenses from mapped legacy equipment rows
usage: node scripts/game/migrate-legacy-licenses.mjs [--db <file.sqlite>|--dsn <file.sqlite>] --mapping <mapping.json>
  --db       character SQLite file that already carries the character tables; --dsn is its alias
             (accepted as a plain path or sqlite:<path>). Default: deepseek/.dsh/game-character.sqlite
  --dsn      alias of --db, for callers that call the location a data source name
  --mapping  JSON array of { installRef, offerName, version } (required)
  --dry-run  preview the would-grant/already-granted/pending plan, writing nothing
  --now      epoch millis to stamp new licenses with (optional, default Date.now())
Only rows whose installRef appears in the mapping are granted; everything else is reported as pending.
Missing character tables fail with GAME_SCHEMA_MIGRATION_REQUIRED instead of a raw SQL error.
只发放 installRef 出现在映射里的行；其余全部作为待处理清单报告。缺角色表时以 GAME_SCHEMA_MIGRATION_REQUIRED 失败，
不抛裸 SQL 错误。`)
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

/** Load the runtime modules from the built packages. 从已构建包加载运行时模块。 */
async function loadRuntime() {
  const orm = await import(pathToFileURL(join(ROOT, 'packages/orm/dist/index.js')).href)
  await import(pathToFileURL(join(ROOT, 'packages/orm/dist/driver/sqlite.js')).href)
  const character = await import(pathToFileURL(join(ROOT, 'plugins/game-character/dist/index.js')).href)
  return { DataSource: orm.DataSource, character }
}

/** Resolve the database path from --db or its --dsn alias, stripping an optional sqlite: prefix. 从 --db 或其 --dsn 别名解析数据库路径，去掉可选的 sqlite: 前缀。 */
function databasePathOf(flags) {
  const raw = flags.get('db') ?? flags.get('dsn')
  if (raw === undefined || raw === 'true') return DEFAULT_DB
  const path = raw.startsWith('sqlite:') ? raw.slice('sqlite:'.length) : raw
  return resolve(path)
}

/** Refuse a database that has no character tables, with a stable code instead of a raw SQL error. 对没有角色表的库给出稳定错误码而不是裸 SQL 错误。 */
async function requireCharacterSchema(source, dbFile) {
  const result = await source.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'game_equipment'")
  if (result.rows.length === 0) {
    console.error(JSON.stringify({
      code: 'GAME_SCHEMA_MIGRATION_REQUIRED',
      message: `character tables are missing in ${dbFile}`,
      hint: 'start the host once so the character service synchronises its schema, then rerun this migration',
    }, null, 2))
    process.exitCode = 3
    return false
  }
  return true
}

/** Run one migration and print the JSON report. 执行一次迁移并打印 JSON 报告。 */
async function main() {
  const flags = flagsOf(process.argv.slice(2))
  if (flags.has('help')) { usage(); return }
  const dbFile = databasePathOf(flags)
  const mappingFile = flags.get('mapping')
  if (mappingFile === undefined) {
    usage()
    process.exitCode = 2
    return
  }
  const mappings = JSON.parse(await readFile(resolve(mappingFile), 'utf8'))
  if (!Array.isArray(mappings)) throw new Error('mapping file must contain a JSON array')
  const { DataSource, character } = await loadRuntime()
  const source = new DataSource({
    type: 'sqlite', filename: dbFile, entities: [...character.CHARACTER_ENTITIES], synchronize: false,
  })
  await source.initialize()
  try {
    if (!await requireCharacterSchema(source, dbFile)) return
    const wallet = new character.GameWallet(source)
    const writer = new character.AtomicWriter(source, wallet)
    if (flags.has('dry-run')) {
      const plan = await character.planLegacyLicenseMigration(writer, mappings)
      console.log(JSON.stringify({ dryRun: true, database: dbFile, ...plan, totals: { wouldGrant: plan.wouldGrant.length, alreadyGranted: plan.alreadyGranted.length, pending: plan.pending.length } }, null, 2))
      return
    }
    const now = flags.has('now') ? Number(flags.get('now')) : Date.now()
    const report = await character.migrateLegacyLicenses(writer, mappings, () => now)
    console.log(JSON.stringify({ database: dbFile, ...report, totals: { granted: report.granted.length, alreadyGranted: report.alreadyGranted.length, pending: report.pending.length } }, null, 2))
  } finally {
    await source.destroy()
  }
}

await main()
