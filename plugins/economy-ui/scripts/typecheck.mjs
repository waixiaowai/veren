/**
 * Type-check the panel against the installed Harness client packages and report
 * only this package's own diagnostics.
 * 对已安装的 Harness 客户端包做类型检查，只报本包自己的诊断。
 *
 * @module @veren/economy-ui/typecheck
 */

import { spawnSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const tsc = resolve(root, '../../deepseek/deepseek-harness/node_modules/typescript/bin/tsc')

const result = spawnSync(process.execPath, [tsc, '-p', join(root, 'tsconfig.json'), '--pretty', 'false'], {
  cwd: root,
  encoding: 'utf8',
})

const lines = `${result.stdout ?? ''}${result.stderr ?? ''}`.split(/\r?\n/)
const own = lines.filter(line => line.startsWith('src/'))
if (own.length > 0) {
  process.stderr.write(`${own.join('\n')}\n`)
  process.exit(1)
}
process.stdout.write('typecheck: no diagnostics under src/\n')
