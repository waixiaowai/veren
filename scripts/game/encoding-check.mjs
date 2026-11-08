/** Report which game source files are not valid UTF-8. */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const roots = ['plugins/game-character/src', 'plugins/game-runner/src', 'plugins/game-kernel/src', 'plugins/game-ui/src', 'packages/game-domain/src', 'packages/game-auth/src']
const decoder = new TextDecoder('utf-8', { fatal: true })
let bad = 0
for (const root of roots) walk(root)

function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry)
    if (statSync(path).isDirectory()) { walk(path); continue }
    if (!/\.(ts|tsx|css|json)$/u.test(entry)) continue
    try {
      decoder.decode(readFileSync(path))
    } catch {
      bad += 1
      console.log('not-utf8:', path)
    }
  }
}
console.log('checked, invalid files:', bad)
