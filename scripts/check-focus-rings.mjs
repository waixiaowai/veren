/**
 * Check that every focusable control has a visible focus ring.
 *
 * SYS-18 asks that the whole path be walkable by keyboard with the focus order visible. A control
 * with no `:focus-visible` rule still receives focus — it just shows the browser's default ring,
 * which differs in shape, colour and offset from every other control on the same screen.
 *
 * 检查每个可聚焦控件都有可见的焦点环。
 *
 * SYS-18 要求整条路径可用键盘走通且焦点顺序可见。一个没有 `:focus-visible` 规则的控件仍然会获得焦点——它只是显示
 * 浏览器默认焦点环，其形状、颜色与偏移与同屏其他控件都不同。
 *
 * Usage: node scripts/check-focus-rings.mjs
 * @module @veren/scripts/check-focus-rings
 */

import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** The files that render focusable elements. 渲染可聚焦元素的文件。 */
const COMPONENTS = [
  'plugins/forum-ui/src/client/basic.tsx',
  'plugins/forum-ui/src/client/business.tsx',
  'plugins/forum-ui/src/client/composite.tsx',
  'plugins/forum-ui/src/client/pages.tsx',
]

/** The stylesheet that must carry the rings. 必须承载焦点环的样式表。 */
const STYLES = 'plugins/forum-ui/src/client/styles.ts'

/**
 * Read every native focusable element together with all of its static class names.
 *
 * The element is judged as a whole: a `<button className="forum-button is-secondary">` is ringed
 * because one of its classes has a ring, and judging each class separately would report modifier
 * classes such as `is-secondary` as defects of their own.
 * 读取每个原生可聚焦元素及它的全部静态类名。
 *
 * 元素作为整体判断：`<button className="forum-button is-secondary">` 有环，因为它的一个类名带环；逐类判断会把
 * `is-secondary` 这类修饰类报成它自己的缺陷。
 * @returns one entry per element.
 */
function nativeControls() {
  const found = []
  for (const relative of COMPONENTS) {
    const text = readFileSync(join(ROOT, relative), 'utf8')
    // 每个开标签取到它自己的 `>` 为止。模板字符串里的表达式不求值也不猜。`n    // Each opening tag is read up to its own `>`. Expressions inside a template are neither`n    // evaluated nor guessed.
    for (const tag of text.matchAll(/<(button|a|textarea|input|select)\s[^>]*>/g)) {
      const className = /\bclassName="([^"]*)"/.exec(tag[0])
      if (className === null) continue
      found.push({ tag: tag[1], classes: className[1].split(/\s+/).filter(Boolean), file: relative })
    }
  }
  return found
}

/**
 * Read the class names the stylesheet gives a focus ring.
 * @returns the class names.
 */
function ringedClasses() {
  const text = readFileSync(join(ROOT, STYLES), 'utf8')
  const names = []
  for (const match of text.matchAll(/\.([\w-]+):focus-visible/g)) names.push(match[1])
  return new Set(names)
}

const controls = nativeControls()
const ringed = ringedClasses()

// 一个都没识别到说明解析坏了，与「全部合规」在输出上一样，因此分开报告。
// Recognising nothing means the parser broke, which reads the same as "all compliant", so the two
// are reported apart.
if (controls.length === 0) {
  process.stdout.write('check-focus-rings: found no focusable controls — the parser is broken, not the panel\n')
  process.exit(1)
}

const missing = controls.filter(control => !control.classes.some(name => ringed.has(name)))

process.stdout.write(`focusable elements: ${String(controls.length)}, ringed classes: ${String(ringed.size)}\n`)

if (missing.length === 0) {
  process.stdout.write('check-focus-rings: every focusable control has a ring / 每个可聚焦控件都有焦点环\n')
  process.exit(0)
}
process.stdout.write('check-focus-rings: these controls fall back to the browser ring / 这些控件落到浏览器默认焦点环:\n')
for (const control of missing) {
  process.stdout.write(`  ${control.file.replace('plugins/forum-ui/src/client/', '')}: <${control.tag} className="${control.classes.join(' ')}">\n`)
}
process.exit(1)
