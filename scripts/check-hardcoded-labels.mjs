/**
 * Count the visible labels that are hard-coded instead of read from the dictionary.
 *
 * SYS-19 asks that switching language leaves no label behind. The dictionaries are complete and
 * equal (46 keys each), so every remaining hard-coded label is a place the switch cannot reach. This
 * counts them and names them, so the gap is a number rather than an impression.
 *
 * 数出那些写死而不是从词典读取的可见标签。
 *
 * SYS-19 要求切换语言之后没有标签被落下。词典是完整且对等的（各 46 个键），因此每一处仍写死的标签都是切换到不了的
 * 地方。本脚本数出它们并逐一点名，使缺口是一个数字而不是一种印象。
 *
 * Usage: node scripts/check-hardcoded-labels.mjs
 * @module @veren/scripts/check-hardcoded-labels
 */

import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** The files whose rendered text is shown to a reader. 其渲染文字会被读者看到的文件。 */
const FILES = [
  'plugins/forum-ui/src/client/pages.tsx',
  'plugins/forum-ui/src/client/business.tsx',
  'plugins/forum-ui/src/client/composite.tsx',
]

/**
 * Read the Chinese labels that sit directly between JSX tags.
 *
 * Only text a reader sees counts. A Chinese string inside a comment, a `title=` attribute on an
 * element that also has a dictionary lookup, or a `??` fallback is not a hard-coded label in the
 * sense that matters here — the last one only appears when the translator is absent.
 * 读取直接夹在 JSX 标签之间的中文标签。
 *
 * 只算读者看得见的文字。注释里的中文、已经配有词典查询的元素上的 `title=`，以及 `??` 回退值，都不是此处意义上的
 * 写死标签——最后一种只在没有翻译函数时才出现。
 * @returns one entry per hard-coded label, with its file and line.
 */
function hardcodedLabels() {
  const found = []
  for (const relative of FILES) {
    const lines = readFileSync(join(ROOT, relative), 'utf8').split('\n')
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index]
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) continue
      // `>中文<` 或 `>中文</Tag>`：标签之间的可见文字。
      // `>Chinese<` or `>Chinese</Tag>`: visible text between tags.
      for (const match of line.matchAll(/>([^<>{}=]*[\u4e00-\u9fff][^<>{}=]*)</g)) {
        found.push({ file: relative, line: index + 1, text: match[1].trim() })
      }
    }
  }
  return found
}

const labels = hardcodedLabels()
process.stdout.write(`hard-coded labels still rendered: ${String(labels.length)}\n`)
for (const label of labels) process.stdout.write(`  ${label.file.replace('plugins/forum-ui/src/client/', '')}:${String(label.line)}  ${label.text}\n`)
process.exit(labels.length === 0 ? 0 : 1)
