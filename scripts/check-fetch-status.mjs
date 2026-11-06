/**
 * Check that every `fetch` call site speaks when the server refuses.
 *
 * `fetch` rejects only for network failures: a 401, a 403 or a 500 is a *successful* response, so
 * a call site that only has a `catch` treats every refusal as success. The panel shipped that twice
 * — a reply that was never sent vanished silently, and "mark all read" swallowed its failure — so
 * the rule becomes a check rather than a thing to remember.
 *
 * 检查每个 `fetch` 调用点在服务端拒绝时会说话。
 *
 * `fetch` 只在网络层失败时 reject：401、403、500 都是**成功的响应**，因此只有 `catch` 的调用点会把每一次拒绝都当成
 * 成功。面板交付过两次这种缺陷——一条没发出去的回复静默消失、「全部已读」吞掉了自己的失败——于是这条规则变成一项检查
 * 而不是一件要记住的事。
 *
 * Usage: node scripts/check-fetch-status.mjs
 * @module @veren/scripts/check-fetch-status
 */

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** The client roots whose fetch call sites are checked. 检查其 fetch 调用点的客户端根。 */
const ROOTS = ['plugins/forum-ui/src/client']

/**
 * Collect every `.ts`/`.tsx` file under a root.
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
      else if (/\.(ts|tsx)$/.test(entry)) found.push(full)
    }
  }
  walk(join(ROOT, root))
  return found
}

/** How far after a fetch call the status check may appear. 状态检查可以出现在调用之后多远。 */
const WINDOW = 14

const problems = []
for (const file of ROOTS.flatMap(filesUnder)) {
  const lines = readFileSync(file, 'utf8').split('\n')
  for (let index = 0; index < lines.length; index += 1) {
    // 只看真正等待响应的调用；`void fetchImpl(...)` 这类即发即忘的写操作不在此列。
    // Only calls that wait for the answer; fire-and-forget writes such as `void fetchImpl(...)`
    // are a different shape and are not covered here.
    if (!/await fetchImpl\(|await fetch\(/.test(lines[index])) continue
    // 注释行不参与判断：一条解释「为什么必须检查状态」的注释本身就是好几行。
    // Comment lines take no part: an explanation of why the status must be checked is itself
    // several lines long.
    const window = lines.slice(index, index + WINDOW).filter(line => !/^\s*(\/\/|\*|\/\*)/.test(line)).join('\n')
    // `.ok`、`.status`、或把响应交给 `readResult` 这类会自己判断状态的读取器，都算检查过。
    // `.ok`, `.status`, or handing the response to a reader that judges the status itself all
    // count as checked.
    if (/\.ok\b|\.status\b/.test(window)) continue
    problems.push(`${relative(ROOT, file).replaceAll('\\', '/')}:${String(index + 1)}`)
  }
}

if (problems.length === 0) {
  process.stdout.write('check-fetch-status: every awaited fetch judges the response / 每个等待响应的 fetch 都判断了响应\n')
  process.exit(0)
}
process.stdout.write('check-fetch-status: these awaited fetches never judge the response / 这些等待响应的 fetch 从不判断响应:\n')
for (const problem of problems) process.stdout.write(`  ${problem}\n`)
process.exit(1)
