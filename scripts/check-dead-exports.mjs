/**
 * Find exports that nothing outside their own module calls.
 *
 * A module that is written, typed and unit-tested but never called is dead code that looks alive:
 * it passes every check and delivers nothing. This project shipped exactly that twice — the
 * search index (nobody wrote to the table) and the attachment binding (nothing bound a topic).
 *
 * 找出那些「除了自己的模块之外没有人调用」的导出。
 *
 * 一个写完、有类型、有单测却从未被调用的模块是**看起来活着的死代码**：它通过所有检查，却不交付任何东西。本项目正好
 * 交付过两次这种 —— 搜索索引（没人写表）与附件绑定（没人绑定话题）。
 *
 * Usage: node scripts/check-dead-exports.mjs
 * @module @veren/scripts/check-dead-exports
 */

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** The source roots this check reads. 本检查读取的源码根。 */
const ROOTS = [
  'plugins/forum/src', 'plugins/forum/tests',
  'plugins/forum-app/src', 'plugins/forum-app/tests',
  'plugins/forum-ui/src', 'plugins/forum-ui/tests',
  'plugins/forum-bundle/scripts', 'plugins/forum-bundle/tests',
]

/**
 * Collect every `.ts`/`.tsx`/`.mjs` file under a root.
 * @param root - the root, relative to the repository.
 * @returns the absolute paths.
 */
function filesUnder(root) {
  const found = []
  const walk = directory => {
    for (const entry of readdirSync(directory)) {
      if (entry === 'node_modules' || entry === 'dist' || entry === 'lib') continue
      const full = join(directory, entry)
      if (statSync(full).isDirectory()) walk(full)
      else if (/\.(ts|tsx|mjs)$/.test(entry)) found.push(full)
    }
  }
  walk(join(ROOT, root))
  return found
}

const files = ROOTS.flatMap(filesUnder)
/** The corpus a name must appear in to count as used. 名字必须出现在其中才算被使用的语料。 */
const corpus = new Map(files.map(file => [file, readFileSync(file, 'utf8')]))

/**
 * The text of every test file under the scanned roots.
 *
 * Tests are legitimate consumers: a test referencing a name means the name has a purpose even
 * when nothing in the shipped path calls it directly. They are scanned separately because they
 * live outside the `src` roots this check reads.
 * 被扫描根下每个测试文件的文本。
 *
 * 测试是合法的消费者：测试引用一个名字，说明这个名字有用途，即使发布路径里没有直接调用它。它们单独扫描，因为
 * 它们不在本检查读取的 `src` 根里。
 */
const testCorpus = files
  .filter(file => /[\\/]tests?[\\/]|\.spec\./.test(file))
  .map(file => corpus.get(file))

/** Exports deliberately called only by tests, or only through a string key. 刻意只被测试或只经字符串键调用的导出。 */
const ALLOWED_UNUSED = new Set([
  // 路由处理器经 `HANDLERS`/`*_HANDLERS` 的键间接调用，名字不出现在 `include` 之外。
  // Route handlers are reached through the `HANDLERS` maps by key, not by name.
  'RouteSpec',
  // `compose` 页刻意不注册：表单无法在页面会话里输入，登记它只会在会话列表里留下死胡同（见 pages.ts 的说明）。
  // The `compose` page is deliberately unregistered: a form cannot be typed into from a page
  // session, and registering it would leave a dead end in the session list (see pages.ts).
  'ComposePage',
  // 设计系统组件，供尚未实现的删除确认使用；它有待办归属而不是遗忘。
  // A design-system component awaiting the delete confirmation that will use it; it has an owner
  // rather than being forgotten.
  'ConfirmDialog',
  // 设计令牌：`ui.md §1.4` 定义的四档断点。当前样式用容器查询而不是断点，因此没有调用点，
  // 但它是对外暴露的设计常量，删掉会让设计系统与文档不一致。
  // A design token: the four tiers `ui.md §1.4` defines. Styling currently uses container queries
  // rather than breakpoints, so nothing calls it — but it is a published design constant, and
  // removing it would make the design system disagree with the document.
  'BREAKPOINTS',
])

const dead = []
for (const file of files) {
  const text = corpus.get(file)
  const pattern = /export (?:async )?(?:function|const|class) ([A-Za-z_$][\w$]*)/g
  for (const match of text.matchAll(pattern)) {
    const name = match[1]
    if (ALLOWED_UNUSED.has(name)) continue
    // 三种「算被使用」的情形：别的文件引用了它；自己文件里出现两次以上（声明 + 调用）；
    // 有测试文件引用它（测试是合法的消费者，只是不在扫描根里）。
    // Three ways a name counts as used: another file references it, its own file mentions it
    // twice or more (declaration plus a call), or a test file references it (tests are legitimate
    // consumers, they are simply outside the scanned roots).
    const usedElsewhere = files.some(other => other !== file && corpus.get(other).includes(name))
    const occurrences = text.split(name).length - 1
    const usedByTest = testCorpus.some(text => text.includes(name))
    if (!usedElsewhere && occurrences < 2 && !usedByTest) {
      dead.push(`${relative(ROOT, file).replaceAll('\\', '/')}: ${name}`)
    }
  }
}

// 只在源码树内抽查，不覆盖跨包引用（那些由 typecheck 兜底）；这里的价值是抓「一次都没被调」的极端情形。
// This scans the source tree only and does not cover cross-package use (typecheck owns that);
// its value is catching the extreme case: never called at all.
if (dead.length === 0) {
  process.stdout.write('check-dead-exports: no unused export found / 没有发现未被调用的导出\n')
  process.exit(0)
}
process.stdout.write('check-dead-exports: these exports are never referenced outside their own file / 这些导出从未在文件外被引用:\n')
for (const entry of dead) process.stdout.write(`  ${entry}\n`)
process.exit(1)
