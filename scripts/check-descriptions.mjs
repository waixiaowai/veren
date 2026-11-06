/**
 * Check that every package description says when to use it, not what it contains.
 *
 * AGENTS.md asks for a description that answers "should I use this package" — the judgement, not an
 * inventory. "Provides forum domain rules" is an inventory: it is true of every rules package and
 * helps nobody decide. "Use when you need the pure rules every module shares; skip it if you only
 * need the HTTP surface" is a judgement.
 *
 * The check is a search for the words that carry a judgement. It cannot prove the judgement is good,
 * only that one was attempted — which is exactly the failure mode worth catching, because a missing
 * judgement is invisible while a wrong one can be argued with.
 *
 * 检查每个包的 description 说的是「什么时候该用它」，而不是「它里面有什么」。
 *
 * AGENTS.md 要求 description 回答「我该不该用这个包」——判断，而不是清单。「提供论坛领域规则」是清单：它对每个规则包
 * 都成立，帮不了任何人做决定。「当你需要每个模块共用的纯规则时使用；只需要 HTTP 面时跳过」才是判断。
 *
 * 本检查搜索那些承载判断的词。它证明不了判断写得好，只证明有人尝试过——而那正是值得抓的失败形态，因为缺失的判断是
 * 看不见的，而错误的判断可以被反驳。
 *
 * Usage: node scripts/check-descriptions.mjs
 * @module @veren/scripts/check-descriptions
 */

import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** Where the packages live. 包所在的位置。 */
const ROOTS = ['packages', 'plugins']

/** A description must contain at least one of these to count as a judgement. 承载判断的词。 */
const JUDGEMENT = /\b(use when|use it when|skip|prefer|instead of|only when|reach for)\b|当.*(需要|只)|跳过|改用|仅当/i

/** A description shorter than this cannot carry both a scope and a judgement. 太短的描述装不下范围与判断。 */
const MIN_LENGTH = 80

/**
 * Read every package manifest under the roots, keeping the forum ones.
 * @returns one entry per package.
 */
function manifests() {
  const found = []
  for (const root of ROOTS) {
    for (const name of readdirSync(join(ROOT, root))) {
      const manifestPath = join(ROOT, root, name, 'package.json')
      let manifest
      try {
        manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      } catch {
        continue
      }
      if (typeof manifest.name !== 'string') continue
      if (!/forum|auth-core/.test(manifest.name)) continue
      found.push({ name: manifest.name, description: manifest.description ?? '' })
    }
  }
  return found
}

const packages = manifests()
const problems = []

for (const pkg of packages) {
  if (pkg.description.length < MIN_LENGTH) {
    problems.push(`${pkg.name}: description is ${String(pkg.description.length)} chars — too short to state a scope and a judgement`)
    continue
  }
  if (!JUDGEMENT.test(pkg.description)) {
    problems.push(`${pkg.name}: description states no judgement ("use when…" / "skip it when…")`)
  }
}

// 空集合会让上面两条无条件成立。
// An empty set makes both rules above vacuously true.
process.stdout.write(`packages checked: ${String(packages.length)}\n`)
if (packages.length === 0) {
  process.stdout.write('check-descriptions: found no packages — the scan is broken, not the manifests\n')
  process.exit(1)
}

if (problems.length === 0) {
  process.stdout.write('check-descriptions: every description states when to use the package / 每条描述都说明了何时使用该包\n')
  process.exit(0)
}
process.stdout.write('check-descriptions: these descriptions do not help a reader decide / 这些描述帮不了读者做决定:\n')
for (const problem of problems) process.stdout.write(`  ${problem}\n`)
process.exit(1)
