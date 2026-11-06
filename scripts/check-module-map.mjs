/**
 * Check that the design's module map names every package that exists.
 *
 * A module map is how a reader learns what the system is made of. When a package exists and the map
 * does not name it, the document quietly stops describing the system — and the three that went
 * unlisted here (domain, http, store) were the ones carrying the rules every other module depends on.
 *
 * The check is one-directional on purpose: the map may group several packages under one row (the
 * console family does), so a row without a matching package is not an error.
 *
 * 检查设计的模块表是否指名了每一个实际存在的包。
 *
 * 模块表是读者了解系统由什么组成的方式。一个包存在而表里没有它，文档就悄悄停止描述这个系统了——而这里漏掉的那三个
 * （domain、http、store）恰恰承载着其他每个模块都依赖的规则。
 *
 * 本检查刻意是单向的：表可以把几个包归在一行（运营台那一族就是），因此一行没有对应的包不是错误。
 *
 * Usage: node scripts/check-module-map.mjs
 * @module @veren/scripts/check-module-map
 */

import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** The document whose module map is checked. 检查其模块表的文档。 */
const DESIGN = 'plugins/forum/design/architecture.md'

/** Where the domain packages live. 领域包所在的位置。 */
const PACKAGES = 'packages'

/**
 * Read the module names the design's map lists.
 * @returns the names.
 */
function mappedModules() {
  const text = readFileSync(join(ROOT, DESIGN), 'utf8')
  // 模块表的每一行以 `| <模块名> |` 开头；其余表格的键（参与者、数据、事件、失败点）不在此列。
  // Each module-map row starts with `| <module> |`; the keys of the other tables (actors, data,
  // events, failure points) are not included.
  const names = []
  for (const line of text.split('\n')) {
    const match = /^\| ([a-z][a-z-]*) \|/.exec(line)
    if (match === null) continue
    if (/^(account|publish|discuss|trust|access|growth|engage|notify|discover|config|media|console|bootstrap|domain|http|store)$/.test(match[1])) names.push(match[1])
  }
  return new Set(names)
}

/**
 * Read the forum domain packages that exist.
 * @returns the package names without the `forum-` prefix.
 */
function existingPackages() {
  return readdirSync(join(ROOT, PACKAGES))
    .filter(name => name.startsWith('forum-'))
    .map(name => name.slice('forum-'.length))
}

const mapped = mappedModules()
const existing = existingPackages()
const unmapped = existing.filter(name => !mapped.has(name))

process.stdout.write(`domain packages: ${String(existing.length)}, named in the module map: ${String(existing.length - unmapped.length)}\n`)

// 表为空会让「全部都被指名」无条件成立。
// An empty map makes "everything is named" vacuously true.
if (mapped.size === 0) {
  process.stdout.write('check-module-map: the module map lists nothing — the parser is broken, not the design\n')
  process.exit(1)
}

if (unmapped.length === 0) {
  process.stdout.write('check-module-map: every package appears in the module map / 每个包都出现在模块表里\n')
  process.exit(0)
}
process.stdout.write('check-module-map: these packages exist but the map does not name them / 这些包存在但模块表没有指名:\n')
for (const name of unmapped) process.stdout.write(`  forum-${name}\n`)
process.exit(1)
