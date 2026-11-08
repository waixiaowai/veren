/**
 * Repair double-encoded Chinese comments: text that was UTF-8 bytes decoded as GBK
 * and stored again as UTF-8. The repair is exact — encode the line as GBK, decode
 * those bytes as UTF-8 — and it is only attempted on lines that carry mojibake
 * markers and whose repaired form contains ordinary Chinese characters.
 *
 * 修复二次编码的中文注释：UTF-8 字节被当作 GBK 解码后又存成 UTF-8。修复是精确的——把该行按 GBK 编码、
 * 再把这些字节按 UTF-8 解码——且只对带有乱码标记、且修复后含常用汉字的行尝试。
 *
 * Usage: node scripts/game/repair-encoding.mjs [--apply]
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import iconv from 'iconv-lite'

const APPLY = process.argv.includes('--apply')
const roots = ['packages/game-domain/src', 'packages/game-auth/src', 'plugins/game-character/src', 'plugins/game-character/tests', 'plugins/game-runner/src', 'plugins/game-runner/tests', 'plugins/game-kernel/src', 'plugins/game-kernel/tests', 'plugins/game-ui/src', 'plugins/game-bundle']
const markers = ['锛', '鈥', '銆', '鏄', '鐨', '涓', '缁', '瑁', '彃', '戝', '畾', '琛', '鍒', '版', '浠', '剁', '潵', '鍦', '骞', '茬', '姝', '鏂', '闇', '瑕', '鐢', '寮', '浠', '锟']
const common = ['的', '是', '在', '一', '个', '与', '和', '中', '为', '不', '有', '这', '把', '被', '对', '时', '后', '会', '到', '要', '以', '及', '也', '就', '都', '而', '或', '从', '但']

/** Repair one line, or return undefined when the line is not recoverable mojibake. */
function repairLine(line) {
  if (!markers.some(marker => line.includes(marker))) return undefined
  try {
    const bytes = iconv.encode(line, 'gbk')
    const repaired = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    if (repaired === line) return undefined
    if (!common.some(char => repaired.includes(char))) return undefined
    return repaired
  } catch {
    return undefined
  }
}

let files = 0
let lines = 0
for (const root of roots) walk(root)

function walk(dir) {
  let entries
  try {
    entries = readdirSync(dir)
  } catch {
    return
  }
  for (const entry of entries) {
    const path = join(dir, entry)
    if (statSync(path).isDirectory()) { walk(path); continue }
    if (!/\.(ts|tsx|md|yml)$/u.test(entry)) continue
    let text
    try {
      text = readFileSync(path, 'utf8')
    } catch {
      continue
    }
    const out = text.split('\n').map(line => {
      const repaired = repairLine(line)
      if (repaired === undefined) return line
      lines += 1
      return repaired
    })
    const next = out.join('\n')
    if (next === text) continue
    files += 1
    console.log('repair:', path)
    if (APPLY) writeFileSync(path, next)
  }
}
console.log(`${APPLY ? 'repaired' : 'would repair'} ${String(lines)} line(s) in ${String(files)} file(s)`)
