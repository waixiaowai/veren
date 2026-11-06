/**
 * Check that a typed command is never re-shaped by a cast.
 *
 * The project has shipped six field-misalignment defects, every one of them through `as`: a reaction
 * request cast to a shape it did not have, a `principal` read as `{ id }` when its field is
 * `memberId`, a session read as `{ user }` when the authority answers a bare principal. TypeScript
 * cannot help once a cast is in place — the cast is precisely the instruction to stop checking.
 *
 * The rule is narrow on purpose. A cast of a *database row* or a *configuration snapshot* is
 * legitimate, because those shapes are not in the type system; a cast of a *command* — a principal,
 * a request body — is not, because the type is right there and the cast replaces it with a guess.
 *
 * 检查带类型的命令从不被断言重新塑形。
 *
 * 本项目交付过六次字段错位缺陷，每一次都经由 `as`：一个反应请求被断言成它并不具备的形状、一个 `principal` 被按
 * `{ id }` 读而它的字段是 `memberId`、一个会话被按 `{ user }` 读而权威返回的是裸主体。类型断言一旦写下，TypeScript
 * 就帮不上忙了——断言正是「停止检查」那条指令。
 *
 * 这条规则刻意收窄。对**数据库行**或**配置快照**的断言是合法的，因为那些形状不在类型系统里；对**命令**的断言不合法，
 * 因为类型就在手边，而断言用一次猜测替换了它。
 *
 * Usage: node scripts/check-command-casts.mjs
 * @module @veren/scripts/check-command-casts
 */

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** The roots whose command handling is checked. 检查其命令处理的根。 */
const ROOTS = ['plugins/forum/src', 'plugins/forum-app/src', 'plugins/forum-ui/src']

/**
 * Names that hold a row, a snapshot or a caught error rather than a command.
 *
 * These are the only values a cast may reshape: the driver and the configuration service hand back
 * shapes that are not in the type system, so reading one as `{ field?: unknown }` is how the field
 * gets a type at all.
 * 持有数据库行、快照或捕获到的错误而不是命令的名字。
 *
 * 这是断言唯一可以重塑的值：驱动与配置服务交回的形状不在类型系统里，因此按 `{ field?: unknown }` 读它，正是那个
 * 字段获得类型的方式。
 */
const ROW_NAMES = new Set([
  'row', 'rows', 'record', 'stored', 'found', 'entity', 'document',
  'session', 'link', 'pair', 'permission', 'role', 'topic', 'parent',
  'existing', 'created', 'option', 'vote', 'node', 'tag',
  'error', 'outcome', 'snapshot', 'envelope',
])

/**
 * Whether a line reads a command rather than a row.
 *
 * A command is always checked, even when a row name also appears on the same line: a line that
 * reads `principal.id` is reading a command, and the presence of `row` somewhere else on it does
 * not make the cast safe. This is the exact confusion that produced the `memberId` defect.
 * 判断一行读的是命令而不是数据库行。
 *
 * 命令总是被检查，即使同一行里也出现数据库行的名字：读 `principal.id` 的那一行读的是命令，而「这行里另外还有个
 * `row`」并不能让断言安全。这正是产生 `memberId` 缺陷的那次混淆。
 * @param line - the source line.
 * @returns whether the line reads a command field.
 */
function readsCommand(line) {
  return /\b(principal|request|body|input)\s*[.)]/.test(line)
}

/**
 * Whether every cast on a line only widens.
 *
 * `as never` and `as unknown` check nothing in either direction, so they cannot hide a field
 * mismatch — they are the honest way to say "this is deliberately untyped".
 * 判断一行上的断言是否都只是拓宽。
 *
 * `as never` 与 `as unknown` 两个方向都不检查，因此藏不住字段错位——它们是「这里有意不类型化」的诚实写法。
 * @param line - the source line.
 * @returns whether every cast on it is a widening.
 */
function onlyWidens(line) {
  const casts = [...line.matchAll(/\bas\s+(\{[^}]*\}|never|unknown)/g)].map(match => match[1])
  return casts.every(cast => cast === 'never' || cast === 'unknown')
}

/**
 * Collect every source file under a root.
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

const problems = []
for (const file of ROOTS.flatMap(filesUnder)) {
  const lines = readFileSync(file, 'utf8').split('\n')
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    // 只关心「造出一个对象形状」的断言：`as { … }`。标量断言与联合收窄不在此列。
    // Only casts that invent an object shape matter: `as { … }`. Scalar casts and union
    // narrowing are a different question.
    if (!/\bas\s*\{/.test(line)) continue
    if (onlyWidens(line)) continue
    if (readsCommand(line)) {
      problems.push(`${relative(ROOT, file).replaceAll('\\', '/')}:${String(index + 1)}  ${line.trim().slice(0, 90)}`)
      continue
    }
    const words = line.match(/\b[A-Za-z_$][\w$]*\b/g) ?? []
    if (words.some(word => ROW_NAMES.has(word))) continue
    problems.push(`${relative(ROOT, file).replaceAll('\\', '/')}:${String(index + 1)}  ${line.trim().slice(0, 90)}`)
  }
}

if (problems.length === 0) {
  process.stdout.write('check-command-casts: no command is re-shaped by a cast / 没有命令被断言重新塑形\n')
  process.exit(0)
}
process.stdout.write('check-command-casts: these casts invent a shape for a typed command / 这些断言为带类型的命令发明了形状:\n')
for (const problem of problems) process.stdout.write(`  ${problem}\n`)
process.exit(1)
