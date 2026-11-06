/**
 * CLI entry: read the UT record CSV, print the per-user table and the verdict.
 *
 * Exit codes let a script gate on real data: 0 = pass, 2 = fail, 3 = partial
 * (fewer than five users or a missing core task). It never upgrades missing data
 * to a pass.
 *
 * 命令行入口：读 UT 记录 CSV，打印逐用户表与判定。退出码供脚本使用：0 = 通过、2 = 未通过、
 * 3 = 部分样本（不足五人或缺核心任务）。它绝不把缺失数据升级成通过。
 *
 * @module @veren/economy/scripts/trial-report-cli
 */

import { readFileSync } from 'node:fs'
import { aggregateTrial, parseRecordSheet, renderReport } from './trial-report.mjs'

const file = process.argv[2]
if (file === undefined) {
  process.stderr.write('usage: node trial-report.mjs <records.csv>\n')
  process.exitCode = 1
} else {
  try {
    const result = aggregateTrial(parseRecordSheet(readFileSync(file, 'utf8')))
    process.stdout.write(`${renderReport(result)}\n`)
    process.exitCode = result.verdict === 'pass' ? 0 : result.verdict === 'fail' ? 2 : 3
  } catch (error) {
    process.stderr.write(`trial-report failed: ${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  }
}
