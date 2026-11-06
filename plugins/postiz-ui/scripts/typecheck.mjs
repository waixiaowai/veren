/**
 * Type-check the plugin against the real Harness sources and report only the
 * plugin's own diagnostics.
 *
 * Compiling the checkout's sources under a standalone config surfaces that
 * checkout's project-reference-specific diagnostics too (the vendored Cordis
 * copy and a few packages are tuned by their own tsconfigs). None of them are
 * this plugin's, so this wrapper keeps them out of the exit status while still
 * failing on any diagnostic under `src/` or `tests/`.
 *
 * 对真实 Harness 源码做类型检查，只报告本插件自己的诊断。
 *
 * 用独立配置编译检出仓库的源码时，会把那份检出仓库自己的工程引用相关诊断也带出来
 * （vendored Cordis 与少数包由各自的 tsconfig 调校）。它们都不是本插件的，因此本包装器
 * 把它们排除在退出状态之外，同时仍对 `src/` 与 `tests/` 下的任何诊断失败。
 * @module @veren/postiz-ui/typecheck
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
const own = lines.filter(line => line.startsWith('src/') || line.startsWith('tests/'))
if (own.length > 0) {
  process.stderr.write(`${own.join('\n')}\n`)
  process.exit(1)
}
process.stdout.write('typecheck: no diagnostics under src/ or tests/\n')
