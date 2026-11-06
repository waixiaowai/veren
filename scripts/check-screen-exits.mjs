/**
 * Check that every screen a reader can enter from the feed also lets them leave.
 *
 * This defect has now shipped three times: the topic page, the inbox, and the permission refusal
 * inside the console. Each looked complete on its own — title, body, actions — because "how do I
 * leave" is not part of "what does this screen show". Three repetitions is where a rule becomes a
 * check.
 *
 * 检查每个能从流进入的屏也能离开。
 *
 * 这个缺陷已经交付三次：话题页、收件箱、以及运营台里那个「无权限」提示。每一个单独看都完整——标题、正文、操作都在
 * ——因为「我怎么离开」不属于「这个屏显示什么」。重复三次，正是规则变成检查的地方。
 *
 * Usage: node scripts/check-screen-exits.mjs
 * @module @veren/scripts/check-screen-exits
 */

import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** The files that declare screens. 声明屏的文件。 */
const SCREEN_FILES = [
  'plugins/forum-ui/src/client/pages.tsx',
  'plugins/forum-ui/src/client/business.tsx',
]

/**
 * Screens the reader reaches from the feed and must be able to leave.
 *
 * The feed itself is the root: there is nowhere to go back to, so it is exempt by construction
 * rather than by oversight.
 * 读者从流进入、且必须能离开的屏。
 *
 * 流本身是根：它没有「回去」的地方，因此是构造上豁免而不是疏忽。
 */
const NEEDS_EXIT = ['TopicPage', 'InboxPage', 'ConsolePage', 'ConsoleDataPage']

/** The shapes that put a back action on screen. 会把返回动作放上屏的写法。 */
const EXIT_SHAPES = /onBack=\{|onPress=\{props\.onBack\}|\{\.\.\.props\}/

/**
 * Read the rendered part of one component.
 *
 * Two bounds matter. The declaration must not count — `onBack?:` in the props interface is a
 * declaration, and declaring without rendering is exactly the defect. Neither may the next
 * component, because the function below this one certainly has its own back button.
 * 读取一个组件真正渲染的部分。
 *
 * 两个边界都要紧。声明不能算——props 接口里的 `onBack?:` 只是声明，而「只声明不渲染」正是这个缺陷本身。下一个
 * 组件也不能算，因为它当然有自己的返回按钮。
 * @param text - the file contents.
 * @param name - the component name.
 * @returns the rendered slice, or `undefined` when the component is absent.
 */
function renderedOf(text, name) {
  const start = text.indexOf(`export function ${name}`)
  if (start < 0) return undefined
  const opening = text.slice(start).search(/return\s*\(/)
  if (opening < 0) return undefined
  const after = text.slice(start + opening)
  const nextExport = after.indexOf('export ')
  return nextExport < 0 ? after : after.slice(0, nextExport)
}

const problems = []
for (const relative of SCREEN_FILES) {
  const text = readFileSync(join(ROOT, relative), 'utf8')
  for (const name of NEEDS_EXIT) {
    const rendered = renderedOf(text, name)
    if (rendered === undefined) continue
    if (EXIT_SHAPES.test(rendered)) continue
    problems.push(`${relative.replaceAll('\\', '/')}: ${name} has no way back to the feed`)
  }
}

if (problems.length === 0) {
  process.stdout.write(`check-screen-exits: every entered screen can be left (${String(NEEDS_EXIT.length)} screens) / 每个进入的屏都能离开\n`)
  process.exit(0)
}
process.stdout.write('check-screen-exits: these screens are dead ends / 这些屏是死胡同:\n')
for (const problem of problems) process.stdout.write(`  ${problem}\n`)
process.exit(1)
