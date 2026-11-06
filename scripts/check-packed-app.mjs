/**
 * Check that the packed application still carries every page.
 *
 * `files` and `prepack` decide what a tarball contains, and a page can be present, tested and
 * registered in the workspace while missing from the artefact. This gate asks the packed copy the
 * same question the workspace test asks: does the catalogue's every entry end up registered, or
 * explicitly explained?
 *
 * It skips itself when no packed copy is installed, because not every checkout has one — but when a
 * copy IS installed, it is checked, and a missing page fails the gate rather than passing silently on
 * an absent input.
 *
 * 检查打出来的应用仍然带着每一个页面。
 *
 * `files` 与 `prepack` 决定 tarball 里有什么，而一个页面可以在工作区里存在、被测过、注册过，却不在产物里。本门禁
 * 对打出来的那份副本问与工作区用例相同的问题：目录里每一条最终都注册了，或者被明确说明了吗？
 *
 * 没有安装副本时它跳过自己，因为并非每个检出都有——但**当副本存在时它就会被检查**，缺失的页面会让门禁失败，而不是
 * 因输入缺席而静默通过。
 *
 * Usage: node scripts/check-packed-app.mjs
 * @module @veren/scripts/check-packed-app
 */

import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** Where an installed profile keeps the packed application. 已安装 profile 保存打出来的应用的位置。 */
const INSTALLED = 'deepseek/.dsh/profiles/web/node_modules/@veren/forum-app/dist'

/**
 * Load one module from the installed package.
 * @param file - the file name inside `dist`.
 * @returns the module, or `undefined` when it is absent.
 */
async function installed(file) {
  const path = join(ROOT, INSTALLED, file)
  if (!existsSync(path)) return undefined
  return await import(`file://${path.replaceAll('\\', '/')}`)
}

const catalog = await installed('catalog.js')
const pages = await installed('pages.js')

if (catalog === undefined || pages === undefined) {
  // 跳过也是一个真实的结论，写清它，免得一行绿字被当成「检查过」。
  // A skip is a real outcome too; naming it keeps one green line from reading as "checked".
  process.stdout.write('check-packed-app: SKIPPED — no packed copy installed / 跳过：未安装产物副本（这不是「通过」）\n')
  process.exit(0)
}

const named = catalog.FORUM_PAGES.map(entry => entry.key)
const registered = pages.ALL_PAGES.map(pair => pair.meta.name)
const explained = pages.UNREGISTERED_EXPLICITLY ?? []
const entryKey = catalog.FORUM_ENTRY_KEY

const problems = []
for (const key of named) {
  if (!registered.includes(key) && !explained.includes(key)) problems.push(`catalogue names "${String(key)}" but the packed copy neither registers nor explains it`)
}
for (const name of registered) {
  if (!named.includes(name)) problems.push(`the packed copy registers "${String(name)}", which the catalogue does not name`)
}
if (!registered.includes(entryKey)) problems.push(`the entry page "${String(entryKey)}" is not registered in the packed copy`)
// 空集合会让上面每一条都无条件成立：一个「什么都没有」的产物与一个完整的产物在输出上一样。
// An empty set makes every check above vacuously true: a packed copy with nothing in it reads like a
// complete one.
if (named.length === 0 || registered.length === 0) problems.push('the packed copy carries no pages at all — the check would prove nothing')

process.stdout.write(`packed copy: ${String(named.length)} named, ${String(registered.length)} registered, ${String(explained.length)} explained\n`)

if (problems.length === 0) {
  process.stdout.write('check-packed-app: the packed application carries every page / 打出来的应用带着每一个页面\n')
  process.exit(0)
}
process.stdout.write('check-packed-app: the packed application is incomplete / 打出来的应用不完整:\n')
for (const problem of problems) process.stdout.write(`  ${problem}\n`)
process.exit(1)
