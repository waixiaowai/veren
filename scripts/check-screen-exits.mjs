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

/**
 * The files that declare screens.
 *
 * Every screen a reader can enter lives in one of these. A screen that moves to a new
 * file must be added here in the same change: this list is the gate's whole memory, and
 * a screen that leaves it is a screen that stops being checked — silently, because the
 * gate reports the number of screens it looked at rather than the number it should have.
 * 声明屏的文件。
 *
 * 读者能进入的每一个屏都在这些文件之一里。屏一旦搬进新文件，就必须在同一次改动里加到这里：这份清单就是这道门禁全部的
 * 记忆，而一个离开它的屏会静默地不再被检查——因为门禁报告的是它看过的屏数，而不是它本该看的屏数。
 */
const SCREEN_FILES = [
  'plugins/forum-ui/src/client/pages.tsx',
  'plugins/forum-ui/src/client/business.tsx',
  'plugins/forum-ui/src/client/console.tsx',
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

/**
 * The shapes that put a back action on screen.
 *
 * A screen may render the exit itself, delegate it to a helper component, or hand the
 * whole prop bag to a child that owns the button. All three are real exits, so all
 * three must be recognised — a gate that only knows one spelling of "there is a way
 * back" reports a dead end where there is none, and the fix is then to delete a
 * working button rather than to teach the gate a second spelling.
 *
 * A spread is only an exit when the component it spreads into really offers one, so
 * the spread is resolved: the child's own body is read, and the answer is whatever
 * that body says. Treating every spread as an exit is the opposite error — it lets a
 * screen that hands its props to a child with no button pass as if it had one.
 * 会把返回动作放上屏的写法。
 *
 * 一个屏可以自己渲染出口、把出口交给一个助手组件、或把整包属性交给拥有按钮的子组件。三者都是真的出口，因此都必须被认出来
 * ——只认得一种「有办法回去」写法的门禁，会把并没有死胡同的地方报成死胡同，于是修法变成删掉一个能用的按钮，而不是教门禁
 * 认第二种写法。
 *
 * 但「摊开属性」只有在被摊进去的那个组件真的提供出口时才算出口，因此要解引用：读那个组件自己的函数体，答案就是它的函数体说的
 * 什么。把每次摊开都当出口是反过来的错——它会让一个把属性摊给没有按钮的子组件的屏，像有按钮一样通过。
 */
const DIRECT_EXIT = /onBack=\{|onPress=\{props\.onBack\}|<BackLink/

/**
 * Every client source file, so a spread can be resolved to the component it names.
 * 全部客户端源文件，好让一次摊开能解引用到它点名的那个组件。
 */
const CLIENT_FILES = [
  'plugins/forum-ui/src/client/pages.tsx',
  'plugins/forum-ui/src/client/business.tsx',
  'plugins/forum-ui/src/client/console.tsx',
  'plugins/forum-ui/src/client/page-feed.tsx',
  'plugins/forum-ui/src/client/page-topic.tsx',
  'plugins/forum-ui/src/client/topic-card.tsx',
  'plugins/forum-ui/src/client/reply-thread.tsx',
  'plugins/forum-ui/src/client/reply-controls.tsx',
  'plugins/forum-ui/src/client/composite.tsx',
  'plugins/forum-ui/src/client/basic.tsx',
  'plugins/forum-ui/src/client/display.tsx',
]

/**
 * Read one component's own body, wherever it is declared.
 * 读出一个组件自己的函数体，不管它声明在哪个文件里。
 * @param sources - every client file's text, keyed by path.
 * @param name - the component name.
 * @returns the body, or `undefined` when the component does not exist.
 */
function bodyOf(sources, name) {
  for (const text of Object.values(sources)) {
    const body = renderedOf(text, name)
    if (body !== undefined) return body
  }
  return undefined
}

/**
 * Whether a component's body offers a way back, following the spreads it makes.
 *
 * A component that spreads its props into a child is only an exit when that child is
 * one, so the answer is the child's answer — read once, with the names already on the
 * path kept out of the way so a cycle cannot loop forever.
 * 一个组件的函数体是否提供回去的路，并跟着它做的那些摊开走。
 *
 * 把属性摊给子组件的组件，只有在那个子组件是出口时才算出口，因此答案就是子组件的答案——只读一次，并把已经在路上的名字挡在外面，
 * 这样一个环就不会永远循环。
 * @param body - the component's body.
 * @param sources - every client file's text.
 * @param seen - the component names already on this path.
 * @returns whether the exit exists.
 */
function offersExit(body, sources, seen) {
  if (body === undefined) return false
  if (DIRECT_EXIT.test(body)) return true
  for (const match of body.matchAll(/<([A-Z][A-Za-z0-9]*)\b[^>]*\{\.\.\.props\}/g)) {
    const child = match[1]
    if (seen.has(child)) continue
    seen.add(child)
    if (offersExit(bodyOf(sources, child), sources, seen)) return true
  }
  return false
}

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
const found = new Set()

/** Every client file's text, so a spread can be resolved to the component it names. 全部客户端文件的文本，好解引用摊开的那个组件。 */
const sources = {}
for (const relative of CLIENT_FILES) {
  sources[relative] = readFileSync(join(ROOT, relative), 'utf8')
}

for (const relative of SCREEN_FILES) {
  const text = sources[relative]
  for (const name of NEEDS_EXIT) {
    const rendered = renderedOf(text, name)
    if (rendered === undefined) continue
    found.add(name)
    if (offersExit(rendered, sources, new Set([name]))) continue
    problems.push(`${relative.replaceAll('\\', '/')}: ${name} has no way back to the feed`)
  }
}

// A screen that is expected but no longer declared is itself a finding: the component
// was renamed, moved or deleted, and until someone updates this list the gate would
// report "every entered screen can be left" while checking one screen fewer.
// 预期存在却不再被声明的屏本身就是一条问题：这个组件被改名、搬走或删掉了，而在有人更新这份清单之前，
// 门禁会一边少查一个屏，一边报告「每个进入的屏都能离开」。
for (const name of NEEDS_EXIT) {
  if (found.has(name)) continue
  problems.push(`no screen named ${name} was found / 找不到名为 ${name} 的屏`)
}

if (problems.length === 0) {
  process.stdout.write(`check-screen-exits: every entered screen can be left (${String(NEEDS_EXIT.length)} screens) / 每个进入的屏都能离开\n`)
  process.exit(0)
}
process.stdout.write('check-screen-exits: these screens are dead ends / 这些屏是死胡同:\n')
for (const problem of problems) process.stdout.write(`  ${problem}\n`)
process.exit(1)
