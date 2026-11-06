/**
 * Check that the panel can be read in either theme and that motion degrades.
 *
 * SYS-20 asks for two things a screenshot would show and a source file can also prove:
 *   · every colour token carries a dark value, so the dark media query has something to switch to;
 *   · every colour in the panel comes from a token, so nothing stays at its light value in the dark.
 *
 * The visual half — whether the result is readable, whether the switch flickers — still needs a
 * browser. This covers the half that does not, and refuses to pretend it covers the rest.
 *
 * 检查面板在两个主题下都可以读、且动效会降级。
 *
 * SYS-20 要求两件截图能看出来、源文件也能证明的事：
 *   · 每个颜色令牌都带暗色值，因此暗色媒体查询有东西可切；
 *   · 面板里每个颜色都来自令牌，因此暗色下没有东西停在浅色值上。
 *
 * 视觉那一半——结果是否可读、切换是否闪烁——仍然需要浏览器。本检查覆盖不需要的那一半，并且不假装覆盖其余。
 *
 * Usage: node scripts/check-theme-tokens.mjs
 * @module @veren/scripts/check-theme-tokens
 */

import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** The client directory whose theme readiness is checked. 检查主题就绪度的客户端目录。 */
const CLIENT = 'plugins/forum-ui/src/client'

/** The tokens file that declares the palettes. 声明调色板的令牌文件。 */
const TOKENS = join(CLIENT, 'tokens.ts')

/**
 * Read the colour tokens together with whether each has a dark value.
 * @returns one entry per token.
 */
function colourTokens() {
  const text = readFileSync(join(ROOT, TOKENS), 'utf8')
  const found = []
  // 令牌声明形如 `background: { light: '…', dark: '…' }`。`n  // A token reads `background: { light: '…', dark: '…' }`.
  for (const match of text.matchAll(/^\s{2}(\w+): \{ light: '([^']*)', dark: '([^']*)'/gm)) {
    found.push({ name: match[1], light: match[2], dark: match[3] })
  }
  return found
}

/**
 * Read every source file in the client directory.
 * @returns the file names and their contents.
 */
function clientSources() {
  return readdirSync(join(ROOT, CLIENT))
    .filter(name => /\.(ts|tsx)$/.test(name) && !name.endsWith('.spec.ts'))
    .map(name => ({ name, text: readFileSync(join(ROOT, CLIENT, name), 'utf8') }))
}

const tokens = colourTokens()
const problems = []

// 1. 每个令牌都要有暗色值，且与浅色值不同——相同意味着「暗色主题下这一项没变」。`n// 1. Every token needs a dark value that differs from its light one — an equal pair means the
// token does not change in the dark.
for (const token of tokens) {
  if (token.dark === '') problems.push(`token \`${token.name}\` has no dark value`)
  else if (token.dark === token.light) problems.push(`token \`${token.name}\` has the same value in both themes`)
}

// 2. 面板自己的源码里不能出现字面颜色：它会在暗色下停住不动。`n// 2. The panel's own sources must not carry literal colours: they would stay put in the dark.
for (const source of clientSources()) {
  if (source.name === 'tokens.ts') continue
  for (const match of source.text.matchAll(/(^|[^\w-])#[0-9a-fA-F]{3,8}\b/g)) {
    const line = source.text.slice(0, match.index).split('\n').length
    problems.push(`${source.name}:${String(line)} uses a literal colour, which cannot follow the theme`)
  }
}

// 3. 减少动态效果必须被处理——设计要求降级为直接切换或透明度跳变，两种都要有媒体查询。`n// 3. Reduced motion must be handled — the design allows a jump or a transparency change, and
// either way the media query has to be there.
const tokenText = readFileSync(join(ROOT, TOKENS), 'utf8')
if (!tokenText.includes('prefers-reduced-motion')) problems.push('no `prefers-reduced-motion` rule: motion would keep playing')
if (!tokenText.includes('prefers-color-scheme')) problems.push('no `prefers-color-scheme` rule: the dark palette would never apply')

process.stdout.write(`colour tokens: ${String(tokens.length)}, all with a dark value: ${String(tokens.every(token => token.dark !== '' && token.dark !== token.light))}\n`)

if (problems.length === 0) {
  process.stdout.write('check-theme-tokens: every colour follows the theme, and motion degrades / 每个颜色都跟随主题，动效会降级\n')
  process.exit(0)
}
process.stdout.write('check-theme-tokens: these would not survive a theme switch / 这些在主题切换下会出问题:\n')
for (const problem of problems) process.stdout.write(`  ${problem}\n`)
process.exit(1)
