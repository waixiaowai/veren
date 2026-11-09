/**
 * One-off repair for the plugin-economy unique indexes that earlier character builds created
 * as plain indexes: `game_order_business_uq`, `game_license_version_uq` and
 * `game_feedback_run_uq`. The entity now declares them under `uniques`, so a restart repairs
 * them through the normal schema migration; this script does the same repair on a database
 * while the host is still running, with a dry-run mode and a backup, and prints the
 * `sqlite_master` DDL before and after as evidence.
 *
 * 一次性修复脚本：旧 character 构建把 `game_order_business_uq`、`game_license_version_uq`、
 * `game_feedback_run_uq` 建成了普通索引。实体现在把它们声明在 `uniques` 下，所以重启时正常 schema 迁移会修复；
 * 本脚本在宿主仍在运行时对数据库做同一修复，支持 --dry-run 与自动备份，并打印修复前后的 `sqlite_master` DDL 证据。
 *
 * Usage / 用法:
 *   node scripts/game/repair-plugin-unique-indexes.mjs --db deepseek/.dsh/game-character.sqlite --dry-run
 *   node scripts/game/repair-plugin-unique-indexes.mjs --db deepseek/.dsh/game-character.sqlite
 *
 * @module @veren/scripts/game/repair-plugin-unique-indexes
 */

import { copyFileSync, existsSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

/** The three indexes this repair owns: name, table and the columns that must be unique. 本脚本负责的三个索引：名字、表与必须唯一的列。 */
const TARGETS = [
  { name: 'game_order_business_uq', table: 'game_order', columns: ['business_key'] },
  { name: 'game_license_version_uq', table: 'game_license', columns: ['person_id', 'offer_name', 'version'] },
  { name: 'game_feedback_run_uq', table: 'game_feedback', columns: ['offer_name', 'version', 'reporter', 'run_id'] },
]

/** Related indexes/triggers that must stay intact; printed for evidence only. 必须保持完好的相关索引/触发器；只作为证据打印。 */
const RELATED = [
  { kind: 'index', name: 'game_test_case_feedback_version_uq' },
  { kind: 'index', name: 'game_plugin_snapshot_version_uq' },
  { kind: 'trigger', name: 'game_plugin_snapshot_immutable' },
]

/** Parse `--flag` and `--key value` arguments. 解析 `--flag` 与 `--key value` 参数。 */
function parseArgs(argv) {
  const options = { db: 'deepseek/.dsh/game-character.sqlite', dryRun: false, backup: true }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--dry-run') { options.dryRun = true; continue }
    if (arg === '--no-backup') { options.backup = false; continue }
    if (arg === '--db') { options.db = argv[index + 1] ?? options.db; index += 1; continue }
    if (arg.startsWith('--db=')) { options.db = arg.slice('--db='.length); continue }
  }
  return options
}

/** The stored DDL of one index or trigger, or undefined when it does not exist. 一个索引或触发器已存的 DDL；不存在时为空。 */
function ddlOf(db, kind, name) {
  const row = db.prepare('SELECT sql FROM sqlite_master WHERE type = ? AND name = ?').get(kind, name)
  return row === undefined ? undefined : String(row.sql ?? '')
}

/** Print the current state of every target and every related object. 打印每个目标与相关对象的当前状态。 */
function printState(db, title) {
  console.log(`\n== ${title} ==`)
  for (const target of TARGETS) {
    const ddl = ddlOf(db, 'index', target.name)
    const state = ddl === undefined ? 'MISSING' : /\bUNIQUE\b/i.test(ddl) ? 'UNIQUE' : 'PLAIN'
    console.log(`${state.padEnd(7)} ${target.name} :: ${ddl ?? '(none)'}`)
  }
  for (const related of RELATED) {
    const ddl = ddlOf(db, related.kind, related.name)
    console.log(`${ddl === undefined ? 'MISSING' : 'PRESENT'} ${related.kind} ${related.name}`)
  }
}

/** Quote one identifier for the generated DDL. 为生成的 DDL 引用一个标识符。 */
function quote(identifier) {
  return `"${identifier.replaceAll('"', '""')}"`
}

/** The CREATE UNIQUE INDEX statement for one target. 一个目标的 CREATE UNIQUE INDEX 语句。 */
function uniqueStatement(target) {
  const columns = target.columns.map(quote).join(', ')
  return `CREATE UNIQUE INDEX ${quote(target.name)} ON ${quote(target.table)} (${columns})`
}

/** Sample duplicate keys that block the unique index, at most five. 阻塞唯一索引的重复键样本，最多五个。 */
function duplicateSamples(db, target) {
  const columns = target.columns.map(quote).join(', ')
  const rows = db.prepare(
    `SELECT ${columns}, COUNT(*) AS duplicates FROM ${quote(target.table)} `
    + `GROUP BY ${columns} HAVING COUNT(*) > 1 LIMIT 5`,
  ).all()
  return rows.map(row => JSON.stringify(row))
}

/** Repair one target in place; returns a one-line outcome for the summary. 就地修复一个目标；返回一行摘要。 */
function repairOne(db, target, dryRun) {
  const ddl = ddlOf(db, 'index', target.name)
  if (ddl === undefined) {
    if (!dryRun) db.exec(uniqueStatement(target))
    return `${target.name}: ${dryRun ? 'would create' : 'created'} UNIQUE (was missing)`
  }
  if (/\bUNIQUE\b/i.test(ddl)) return `${target.name}: already UNIQUE (unchanged)`
  const samples = duplicateSamples(db, target)
  if (samples.length > 0) return `${target.name}: FAIL duplicates ${samples.join(' | ')}`
  if (!dryRun) {
    db.exec(`DROP INDEX IF EXISTS ${quote(target.name)}`)
    db.exec(uniqueStatement(target))
  }
  return `${target.name}: ${dryRun ? 'would rebuild' : 'rebuilt'} UNIQUE (was plain)`
}

/** Run the repair and return the process exit code. 执行修复并返回进程退出码。 */
function main() {
  const options = parseArgs(process.argv.slice(2))
  if (!existsSync(options.db)) {
    console.error(`repair-plugin-unique-indexes: no database at ${options.db}`)
    return 1
  }
  const db = new DatabaseSync(options.db, { readOnly: options.dryRun })
  try {
    db.exec('PRAGMA busy_timeout = 15000')
    if (options.backup && !options.dryRun) {
      const backup = `${options.db}.bak-${new Date().toISOString().replaceAll(/[:.]/gu, '-')}`
      copyFileSync(options.db, backup)
      console.log(`backup: ${backup}`)
    }
    printState(db, options.dryRun ? 'before (dry run)' : 'before')
    const outcomes = TARGETS.map(target => repairOne(db, target, options.dryRun))
    for (const outcome of outcomes) console.log(outcome)
    if (!options.dryRun) printState(db, 'after')
    const blocked = outcomes.some(outcome => outcome.includes(': FAIL'))
    return blocked ? 2 : 0
  } finally {
    db.close()
  }
}

process.exitCode = main()
