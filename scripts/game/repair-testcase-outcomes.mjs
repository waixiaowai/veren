#!/usr/bin/env node
/**
 * Repair test-case rows whose real run already finished but whose status never left `draft`.
 * The character side records pass/fail only from the runner's terminal callback; a callback
 * shape mismatch could leave the row `draft` with `actual` already written. This one-off tool
 * reconstructs the missing status from the real run's persisted state in the kernel database
 * (completed -> pass, failed -> fail, stopped -> draft) and only touches rows still `draft`.
 *
 * 修复那些真实运行已经结束、但状态仍停在 `draft` 的测试案例行。角色侧只按运行器的终局回调写 pass/fail；
 * 回调形状不一致曾让行在已写入 `actual` 的情况下仍是 `draft`。本一次性工具从内核库里已持久化的真实运行状态
 * 复原缺失状态（completed→pass、failed→fail、stopped→draft），且只触碰仍是 `draft` 的行。
 *
 * Usage / 用法:
 *   node scripts/game/repair-testcase-outcomes.mjs [--db <character.sqlite>] [--kernel-db <kernel.sqlite>] [--dry-run]
 *
 * @module @veren/scripts/repair-testcase-outcomes
 */

import { DatabaseSync } from 'node:sqlite'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** The workspace root, two levels above this script. 本脚本上两级的工作区根。 */
const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)))

/** The default character database inside the stable test node. 稳定测试节点内的默认角色库。 */
const DEFAULT_DB = join(ROOT, 'deepseek/.dsh/game-character.sqlite')
/** The default kernel database inside the stable test node. 稳定测试节点内的默认内核库。 */
const DEFAULT_KERNEL_DB = join(ROOT, 'deepseek/.dsh/game-kernel.sqlite')

/** Print the accepted flags. 打印接受的参数。 */
function usage() {
  console.log(`repair-testcase-outcomes — rebuild missing test-case pass/fail from real run state
usage: node scripts/game/repair-testcase-outcomes.mjs [--db <character.sqlite>] [--kernel-db <kernel.sqlite>] [--dry-run]
  --db         character SQLite file. Default: deepseek/.dsh/game-character.sqlite
  --kernel-db  kernel SQLite file. Default: deepseek/.dsh/game-kernel.sqlite
  --dry-run    list the repairs without writing
Only draft cases with a run id are considered; completed->pass, failed->fail, stopped->draft.
只考虑带 run id 的 draft 案例；completed→pass、failed→fail、stopped→draft。`)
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

/** Resolve one flag path against the workspace root. 把参数路径解析到工作区根。 */
function pathOf(flags, key, fallback) {
  const raw = flags.get(key)
  if (raw === undefined || raw === 'true') return fallback
  return resolve(raw.startsWith('sqlite:') ? raw.slice('sqlite:'.length) : raw)
}

/** Map one kernel run state onto a test-case outcome, or undefined when it is not terminal. 把内核运行状态映射为案例结果；非终局返回 undefined。 */
function outcomeOf(state) {
  if (state === 'completed') return 'pass'
  if (state === 'failed') return 'fail'
  return undefined
}

/** Plan and optionally apply the status repair. 规划并按需应用状态修复。 */
function main() {
  const flags = flagsOf(process.argv.slice(2))
  if (flags.has('help')) { usage(); return }
  const dbFile = pathOf(flags, 'db', DEFAULT_DB)
  const kernelFile = pathOf(flags, 'kernel-db', DEFAULT_KERNEL_DB)
  const character = new DatabaseSync(dbFile)
  const kernel = new DatabaseSync(kernelFile, { readOnly: true })
  try {
    const kernelTable = kernel.prepare("select name from sqlite_master where type='table' and name='game_runs'").get()
    if (kernelTable === undefined) {
      console.error(JSON.stringify({ code: 'GAME_SCHEMA_MIGRATION_REQUIRED', message: `no game_runs table in ${kernelFile}` }, null, 2))
      process.exitCode = 3
      return
    }
    const cases = character.prepare("select id, run_id, status from game_test_case where status = 'draft' and run_id <> '' order by id").all()
    const repairs = []
    const skipped = []
    const runOf = kernel.prepare('select state, evidence_json from game_runs where id = ?')
    for (const testCase of cases) {
      const run = runOf.get(testCase.run_id)
      if (run === undefined) { skipped.push({ testCaseId: testCase.id, runId: testCase.run_id, reason: 'no-run' }); continue }
      const status = outcomeOf(run.state)
      if (status === undefined) { skipped.push({ testCaseId: testCase.id, runId: testCase.run_id, reason: `run-is-${run.state}` }); continue }
      repairs.push({ testCaseId: testCase.id, runId: testCase.run_id, state: run.state, status })
    }
    if (flags.has('dry-run')) {
      console.log(JSON.stringify({ dryRun: true, database: dbFile, kernelDatabase: kernelFile, repairs, skipped }, null, 2))
      return
    }
    const now = Date.now()
    const update = character.prepare("update game_test_case set status = ?, update_time = ? where id = ? and status = 'draft'")
    character.exec('BEGIN')
    try {
      for (const repair of repairs) update.run(repair.status, now, repair.testCaseId)
      character.exec('COMMIT')
    } catch (error) {
      character.exec('ROLLBACK')
      throw error
    }
    console.log(JSON.stringify({ database: dbFile, repaired: repairs, skipped, totals: { repaired: repairs.length } }, null, 2))
  } finally {
    character.close()
    kernel.close()
  }
}

main()
