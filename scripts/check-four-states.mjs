/**
 * Check that each screen can render all four states.
 *
 * `pages.md §5` names four states every screen has — loading, empty, failed, ready — and SYS-17 asks
 * that each be visible and operable. A screen that loses one of them is not obviously broken: it
 * simply has no branch for that case, so the reader sees a blank area where a message should be.
 *
 * The check reads the container that renders them (`PageState`) rather than each caller: the states
 * exist once, in one component, and a caller opts in by giving it data.
 *
 * 检查每个屏都能渲染全部四态。
 *
 * `pages.md §5` 列出每个屏都有的四个状态——加载、空、失败、正常——SYS-17 要求每个都可见且可操作。丢了一个状态的屏
 * 并不明显坏掉：它只是没有那个分支，于是读者在本该有提示的地方看到一片空白。
 *
 * 本检查读渲染它们的容器（`PageState`），而不是每个调用方：状态只有一份、在一个组件里，调用方通过给它数据来选择。
 *
 * Usage: node scripts/check-four-states.mjs
 * @module @veren/scripts/check-four-states
 */

import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** The file that declares the state container. 声明状态容器的文件。 */
const COMPOSITE = 'plugins/forum-ui/src/client/composite.tsx'

/**
 * The screens that render a list, each of which needs somewhere for an empty result to appear.
 * 渲染列表的屏，每一个都需要一个让空结果显示出来的地方。
 */
const LIST_SCREENS = [
  { file: 'plugins/forum-ui/src/client/composite.tsx', name: 'TopicList' },
  { file: 'plugins/forum-ui/src/client/business.tsx', name: 'ReplyList' },
  { file: 'plugins/forum-ui/src/client/business.tsx', name: 'InboxSection' },
]

/**
 * Read the state container's body.
 * @returns the text between its opening brace and its closing one.
 */
function container() {
  const text = readFileSync(join(ROOT, COMPOSITE), 'utf8')
  const start = text.indexOf('export function PageState')
  if (start < 0) throw new Error('PageState was not found')
  const end = text.indexOf('\n}\n', start)
  return end < 0 ? text.slice(start) : text.slice(start, end)
}

const pageState = container()
const problems = []

// 1. 加载态：一个 spinner 或等价的加载指示。`n// 1. Loading: a spinner or its equivalent.
if (!/role="progressbar"|Spinner/.test(pageState)) problems.push('the container renders no loading indicator')

// 2. 失败态：必须能被辅助技术读出，并且必须给出重试。`n// 2. Failed: assistive technology must announce it, and a retry must be offered.
if (!/role="alert"/.test(pageState)) problems.push('the error state is not announced (`role="alert"` is missing)')
if (!/onRetry/.test(pageState)) problems.push('the error state offers no retry')

// 3. 空态：本容器不渲染它，由每个列表屏自己给出。一处空态救不了三个屏。`n// 3. Empty: this container does not render it — each list screen does. One empty state cannot`n// cover three screens.
let emptySites = 0
for (const screen of LIST_SCREENS) {
  const text = readFileSync(join(ROOT, screen.file), 'utf8')
  const start = text.indexOf(`function ${screen.name}`)
  const body = start < 0 ? '' : text.slice(start, text.indexOf('\n}\n', start))
  if (/<EmptyState\b/.test(body)) emptySites += 1
  else problems.push(`${screen.name} renders no \`EmptyState\`: an empty result leaves a blank area`)
}

// 4. 四种状态必须都被容器承认，否则某个取值会落进 `ready` 分支。`n// 4. All four states must be recognised by the container, otherwise one value falls into `ready`.
for (const state of ['loading', 'ready', 'error']) {
  if (!pageState.includes(`'${state}'`)) problems.push(`the container does not recognise the \`${state}\` state`)
}

process.stdout.write(`states recognised: ${String(['loading', 'ready', 'error'].filter(state => pageState.includes(`'${state}'`)).length)}, empty-state sites: ${String(emptySites)}\n`)

if (problems.length === 0) {
  process.stdout.write('check-four-states: every screen can render loading, empty, failed and ready / 每个屏都能渲染加载、空、失败与正常\n')
  process.exit(0)
}
process.stdout.write('check-four-states: these states have nowhere to appear / 这些状态无处出现:\n')
for (const problem of problems) process.stdout.write(`  ${problem}\n`)
process.exit(1)
