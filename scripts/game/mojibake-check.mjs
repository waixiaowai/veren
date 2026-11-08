/** Report files whose text carries classic double-encoded Chinese markers. */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const roots = ['plugins/game-character/src', 'plugins/game-runner/src', 'plugins/game-kernel/src', 'plugins/game-ui/src', 'packages/game-domain/src', 'packages/game-auth/src']
const markers = ['锛', '鈥', '鐨', '涓', '鏄', '寮', '鐢', '浠']
let hits = 0
for (const root of roots) walk(root)

function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry)
    if (statSync(path).isDirectory()) { walk(path); continue }
    if (!/\.(ts|tsx|css)$/u.test(entry)) continue
    let text
    try {
      text = readFileSync(path, 'utf8')
    } catch {
      continue
    }
    const found = markers.filter(marker => text.includes(marker))
    if (found.length > 0) {
      hits += 1
      console.log('mojibake:', path, '::', found.join(''))
    }
  }
}
console.log('files with mojibake:', hits)
