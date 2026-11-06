/**
 * Check that every acceptance entry points at evidence that exists.
 *
 * A ledger is only worth its least-verified line. An entry naming a spec file that was renamed, or
 * a document section that was renumbered, reads exactly like a proven scenario — the entry says
 * what it proves, the reference looks plausible, and nothing checks that the two still meet.
 *
 * Two kinds of evidence are recognised today:
 *   · `kind: 'spec'` — a spec file that must exist and contain at least one test;
 *   · `kind: 'real-host'` — a note naming a section of the design document, which must exist.
 *
 * 检查每条验收记录都指向存在的证据。
 *
 * 账本的价值等于它最不可靠的那一行。一条记录指着一个被改名的 spec 文件、或被重新编号的文档章节，读起来与一条已验证
 * 的场景一模一样——记录写着它证明了什么，引用看着也合理，而没有东西去核对这两者是否还对得上。
 *
 * 目前识别两类证据：
 *   · `kind: 'spec'`——一个必须存在且含至少一条用例的 spec 文件；
 *   · `kind: 'real-host'`——一个指名设计文档章节的注记，该章节必须存在。
 *
 * Usage: node scripts/check-acceptance-evidence.mjs
 * @module @veren/scripts/check-acceptance-evidence
 */

import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** The ledger that maps a scenario to its evidence. 把场景映射到证据的账本。 */
const LEDGER = 'plugins/forum-bundle/tests/acceptance.spec.ts'

/** The document a `real-host` note points into. `real-host` 注记所指向的文档。 */
const RECORD = 'plugins/forum/design/refactor-plan.md'

/**
 * Read the ledger's entries, one per line.
 *
 * Each entry is a single line of the shape
 * `{ id: 'SYS-03', summary: '…', evidence: { kind: 'spec', file: '…' } },`.
 * 逐行读取账本的记录。
 *
 * 每条记录是一行，形状为
 * `{ id: 'SYS-03', summary: '…', evidence: { kind: 'spec', file: '…' } },`。
 * @returns one entry per scenario.
 */
function entries() {
  const found = []
  for (const line of readFileSync(join(ROOT, LEDGER), 'utf8').split('\n')) {
    const id = /\{ id: '(SYS-\d+)'/.exec(line)
    if (id === null) continue
    const file = /\bfile: '([^']+)'/.exec(line)
    const section = /note: '[^']*?(§[\d.]+)/.exec(line)
    found.push({ id: id[1], file: file === null ? undefined : file[1], section: section === null ? undefined : section[1] })
  }
  return found
}

/**
 * Check a spec-file entry.
 * @param entry - the ledger entry.
 * @returns a problem description, or `undefined` when the evidence holds.
 */
function checkSpec(entry) {
  const absolute = join(ROOT, entry.file)
  if (!existsSync(absolute)) return `${entry.id}: evidence file does not exist → ${entry.file}`
  // 文件里必须有一条用例，否则「证据」只是一个空文件。
  // The file must contain at least one test, otherwise the "evidence" is an empty file.
  if (!/\b(it|test)\s*\(/.test(readFileSync(absolute, 'utf8'))) return `${entry.id}: evidence file has no test → ${entry.file}`
  return undefined
}

/**
 * Check a `real-host` entry.
 * @param entry - the ledger entry.
 * @returns a problem description, or `undefined` when the evidence holds.
 */
function checkSection(entry) {
  if (entry.section === undefined) return undefined
  const text = readFileSync(join(ROOT, RECORD), 'utf8')
  // 章节号必须作为标题出现，否则引用指向一个不存在的段落。
  // The section number must appear as a heading, otherwise the reference points at nothing.
  // 注记写 `§8.4`，文档标题写 `### 8.4`：两者指向同一节，因此去掉符号再比。
  // The note writes `§8.4` and the heading writes `### 8.4`: they name the same section, so the
  // symbol is dropped before comparing.
  const number = entry.section.replace('§', '')
  if (!new RegExp(`(^|\\s)${number.replaceAll('.', '\\.')}(\\s|:)`, 'm').test(text)) {
    return `${entry.id}: the record has no section ${entry.section}`
  }
  return undefined
}

const all = entries()
const problems = []
for (const entry of all) {
  const problem = entry.file !== undefined ? checkSpec(entry) : checkSection(entry)
  if (problem !== undefined) problems.push(problem)
}

const withFile = all.filter(entry => entry.file !== undefined).length
process.stdout.write(`ledger entries: ${String(all.length)} (spec-backed ${String(withFile)}, record-backed ${String(all.length - withFile)})\n`)

if (problems.length === 0) {
  process.stdout.write('check-acceptance-evidence: every entry points at evidence that exists / 每条记录都指向存在的证据\n')
  process.exit(0)
}
process.stdout.write('check-acceptance-evidence: these entries point at nothing / 这些记录指向空处:\n')
for (const problem of problems) process.stdout.write(`  ${problem}\n`)
process.exit(1)
