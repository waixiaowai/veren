/**
 * Check that every prop a page declares is actually fed by its caller.
 *
 * A page that declares `errorText?: string` and a caller that never passes it produces a screen
 * with no error state — the value is computed, typed, and dropped. This project shipped that
 * exact defect twice: the feed and the topic page both computed a failure message and neither
 * caller passed it on, so the four states SYS-17 asks for could never appear.
 *
 * 检查每个页面声明的属性都由调用方真正喂进去。
 *
 * 页面声明 `errorText?: string` 而调用方从不传它，得到一个没有错误态的屏——值被算出、被类型化，然后被丢掉。本项目
 * 正好交付过两次这个缺陷：流与话题页都算出了失败文案，而两个调用方都没传下去，于是 SYS-17 要的四态永远不可能出现。
 *
 * Usage: node scripts/check-page-props.mjs
 * @module @veren/scripts/check-page-props
 */

import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** The files that declare components with optional props. 声明带可选属性组件的文件。 */
const COMPONENT_FILES = [
  'plugins/forum-ui/src/client/pages.tsx',
  'plugins/forum-ui/src/client/composite.tsx',
  'plugins/forum-ui/src/client/business.tsx',
]

/**
 * The files whose callers must feed those props.
 *
 * `panel-branches.tsx` is here because the screen switch moved there: `index.tsx`
 * now only registers the slots, so a page is rendered from the branch table.
 * 其调用方必须喂这些属性的文件。
 *
 * `panel-branches.tsx` 在这里，因为屏幕分发搬到了那里：`index.tsx` 现在只做槽位注册，页面由分支表渲染。
 */
const CALLERS = [
  'plugins/forum-ui/src/client/index.tsx',
  'plugins/forum-ui/src/client/panel-branches.tsx',
  'plugins/forum-ui/src/client/pages.tsx',
  'plugins/forum-ui/src/client/business.tsx',
]

/** Props a page declares but a caller may legitimately omit. 页面声明但调用方可以合法省略的属性。 */
const OPTIONAL_BY_DESIGN = new Set([
  'children',
  'className',
  'key',
  // 侧栏插槽：页面把它的 children 渲染进外壳时可选地提供一个 aside；调用方不提供就没有侧栏，这是一种布局选择。
  // A sidebar slot: the page offers an optional aside to the shell it renders into; a caller that
  // omits it simply gets no sidebar, which is a layout choice rather than a dropped value.
  'aside',
  // 侧栏宽度带 `?? '320'` 的默认值：省略它得到设计的默认宽度，而这不是丢失了什么。
  // The sidebar width carries a `?? '320'` default: omitting it yields the designed default, so
  // nothing is lost.
  'sideSize',
])

/**
 * Read the optional props each exported page declares.
 *
 * The props are named interfaces (`FeedPageProps`) or inline literals (`PageState`), so both
 * shapes are read: a component that declares `onRetry?` and a caller that never passes it loses
 * its retry button, and that is the same defect whether the component is a page or a part of one.
 * 读取每个导出页面声明的可选属性。
 *
 * 属性既可能具名（`FeedPageProps`）也可能是内联字面量（`PageState`），两种形状都读：一个组件声明了 `onRetry?`
 * 而调用方从不传，它就丢掉了重试按钮——无论这个组件是整页还是页的一部分，都是同一个缺陷。
 * @returns one entry per component, with its optional prop names.
 */
function optionalPropsOf() {
  const pages = []
  for (const relative of COMPONENT_FILES) {
    const text = readFileSync(join(ROOT, relative), 'utf8')
    // 具名接口形式：`export function X(props: XProps)` + `interface XProps {…}`。
    // Named interface form.
    for (const match of text.matchAll(/export function (\w+)\(props: (\w+)\)/g)) {
      const interfaceMatch = new RegExp(`interface ${match[2]} \\{([\\s\\S]*?)\\n\\}`).exec(text)
      if (interfaceMatch === null) continue
      const optional = [...interfaceMatch[1].matchAll(/^\s*(?:readonly )?(\w+)\?:/gm)].map(entry => entry[1])
      if (optional.length > 0) pages.push({ name: match[1], optional })
    }
    // 内联字面量形式：`export function X(props: { … })`。
    // Inline literal form.
    for (const match of text.matchAll(/export function (\w+)\(props: \{([\s\S]*?)\n\}\)/g)) {
      const optional = [...match[2].matchAll(/^\s*(?:readonly )?(\w+)\??:/gm)]
        .filter((entry, index, all) => all.length > 0 && match[2].includes(`${entry[1]}?:`))
        .map(entry => entry[1])
      if (optional.length > 0) pages.push({ name: match[1], optional })
    }
  }
  return pages
}

/**
 * Read the caller sources, joined, for one membership test.
 * @returns the concatenated caller text.
 */
function callerText() {
  return CALLERS.map(relative => readFileSync(join(ROOT, relative), 'utf8')).join('\n')
}

const pages = optionalPropsOf()
const callers = callerText()
const problems = []

/**
 * Slice out the JSX block that renders one page.
 *
 * Searching the whole caller text would let one page's prop satisfy another's: both `FeedPage`
 * and `TopicPage` take `errorText`, so a global membership test passes even when only one of them
 * is really fed. That is exactly the bug the first version of this check had.
 * 切出渲染某个页面的那段 JSX。
 *
 * 在整份调用方文本里搜索，会让一个页面的属性满足另一个页面：`FeedPage` 与 `TopicPage` 都接受 `errorText`，于是
 * 全局成员判断在只有其中一个被真正喂入时也会通过。这正是本检查第一版的 bug。
 * @param pageName - the page component name.
 * @returns its JSX block, or `undefined` when it is not rendered.
 */
function blockOf(pageName) {
  const start = callers.indexOf(`<${pageName}`)
  if (start < 0) return undefined
  const end = callers.indexOf('/>', start)
  return end < 0 ? callers.slice(start) : callers.slice(start, end)
}

for (const page of pages) {
  const block = blockOf(page.name)
  // 只检查真正被调用的页面：一个没人调用的页面没有「调用方漏传」这回事。
  // Only pages that are really rendered: an uncalled page has no caller to under-feed it.
  if (block === undefined) continue
  // `{...props}` 把整个属性对象透传，于是每个声明的属性都算被喂——这是合法的写法，不是遗漏。
  // `{...props}` forwards the whole props object, so every declared prop counts as fed — that is
  // a legitimate way to write it, not an omission.
  if (/\{\.\.\.\w+\}/.test(block)) continue
  for (const prop of page.optional) {
    if (OPTIONAL_BY_DESIGN.has(prop)) continue
    if (new RegExp(`\\b${prop}\\b`).test(block)) continue
    problems.push(`${page.name} declares \`${prop}\` but its caller does not pass it`)
  }
}

if (problems.length === 0) {
  process.stdout.write(`check-page-props: every declared prop is fed (${String(pages.length)} pages) / 每个声明的属性都被喂入\n`)
  process.exit(0)
}
process.stdout.write('check-page-props: these declared props are never fed / 这些声明的属性从未被喂入:\n')
for (const problem of problems) process.stdout.write(`  ${problem}\n`)
process.exit(1)
