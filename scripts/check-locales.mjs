/**
 * Check that every locale carries the same keys, and that no label is left in the wrong language.
 *
 * SYS-19 asks that switching language leaves no label missing and no key truncated. Half of that is
 * not a visual question at all: a key present in Chinese and absent in English renders as the key's
 * own name — `forum.console.refresh` where a button caption should be — and that is a string
 * comparison, not a screenshot.
 *
 * 检查每个语言的键完全一致，且没有标签留在错误的语言里。
 *
 * SYS-19 要求切换语言之后没有标签缺失、没有键被截断。其中一半根本不是视觉问题：一个在中文里有、英文里没有的键，
 * 渲染出来是键名本身——本该是按钮文字的地方出现 `forum.console.refresh`——而这是一次字符串比较，不是截图。
 *
 * Usage: node scripts/check-locales.mjs
 * @module @veren/scripts/check-locales
 */

import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** The file that declares the panel's dictionaries. 声明面板词典的文件。 */
const LOCALES = 'plugins/forum-ui/src/client/locales.ts'

/**
 * Read the keys each locale declares.
 *
 * The dictionaries are typed `Record<ForumKey, string>`, so TypeScript already guarantees the two
 * have the same keys — this check exists to catch the case where someone widens that type or adds a
 * locale without the type.
 * 读取每个语言声明的键。
 *
 * 词典的类型是 `Record<ForumKey, string>`，因此 TypeScript 已经保证两者键相同——本检查存在，是为了catch
 * 有人放宽了那个类型、或新增了一个不带类型的语言的情况。
 * @param text - the file contents.
 * @param name - the locale's identifier.
 * @returns the keys it declares.
 */
function keysOf(text, name) {
  const start = text.indexOf(`export const ${name}`)
  if (start < 0) return []
  const end = text.indexOf('\nexport const ', start + 10)
  const body = end < 0 ? text.slice(start) : text.slice(start, end)
  return [...body.matchAll(/^\s{2}(\w+):/gm)].map(match => match[1])
}

const text = readFileSync(join(ROOT, LOCALES), 'utf8')
const english = keysOf(text, 'en')
const chinese = keysOf(text, 'zh')

process.stdout.write(`en keys: ${String(english.length)}, zh keys: ${String(chinese.length)}\n`)

const problems = []
// 一个空词典会让「两边一样」无条件成立，因此先排除这种情形。
// An empty dictionary makes "both sides agree" vacuously true, so that case is ruled out first.
if (english.length === 0 || chinese.length === 0) problems.push('a locale declares no keys — the comparison would prove nothing')

for (const key of english) if (!chinese.includes(key)) problems.push(`zh is missing \`${key}\``)
for (const key of chinese) if (!english.includes(key)) problems.push(`en is missing \`${key}\``)

// 漏翻的形态是「英文词典里留着一串中文」：键在、值是源语言，读者看到的是没翻译的文字。
// 只扫英文词典那一段——中文词典里当然全是中文。
// The shape of an untranslated line is a Chinese string inside the English dictionary: the key is
// there, the value is the source language, and the reader sees text nobody translated. Only the
// English block is scanned — the Chinese block is Chinese by definition.
const englishStart = text.indexOf('export const en')
const englishEnd = text.indexOf('\nexport const ', englishStart + 10)
const englishBlock = englishEnd < 0 ? text.slice(englishStart) : text.slice(englishStart, englishEnd)
for (const match of englishBlock.matchAll(/^\s{2}(\w+): '([^']*)'/gm)) {
  if (/[\u4e00-\u9fff]/.test(match[2])) problems.push(`the English value of \`${match[1]}\` is Chinese: ${match[2].slice(0, 24)}`)
}

if (problems.length === 0) {
  process.stdout.write(`check-locales: both locales carry the same ${String(english.length)} keys / 两个语言的键完全一致\n`)
  process.exit(0)
}
process.stdout.write('check-locales: these keys do not agree / 这些键不一致:\n')
for (const problem of problems) process.stdout.write(`  ${problem}\n`)
process.exit(1)
