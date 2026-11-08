#!/usr/bin/env node
/**
 * Publish switch for the demo author plugin.
 *
 * Author A publishes the next version by running this script: it rewrites the one
 * behavior constant in `src/index.ts`, aligns `package.json`'s version, and rebuilds
 * `dist/`. Both edits are explicit and verified, so a typo cannot leave a package
 * whose tool claims one version while its manifest says another.
 *
 * 示范作者插件的发布开关。作者 A 用本脚本发布下一版：它改写 `src/index.ts` 中唯一的行为常量、对齐
 * `package.json` 的 version，并重建 `dist/`。两处写入都是显式且被校验的，因此打字错误不会留下"工具声称
 * 一个版本、清单声称另一个版本"的包。
 *
 * Usage / 用法:
 *   node scripts/game/demo-tool-version.mjs 0.2.0
 *   node scripts/game/demo-tool-version.mjs 0.1.0
 *
 * @module @veren/scripts/game/demo-tool-version
 */

import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const PACKAGE_DIR = join(ROOT, 'plugins', 'game-demo-tool')
const INDEX_FILE = join(PACKAGE_DIR, 'src', 'index.ts')
const MANIFEST_FILE = join(PACKAGE_DIR, 'package.json')

/** The behavior versions this demo publishes, with the answer prefix each ships. 本示范发布的行为版本及其答案前缀。 */
const VERSIONS = new Map([
  ['0.1.0', 'v1'],
  ['0.2.0', 'v2'],
  ['0.3.0', 'v3'],
  ['0.4.0', 'v4'],
])

/** The one line the switch owns; the rest of `index.ts` is never rewritten. 开关拥有的唯一一行；`index.ts` 其余部分永不改写。 */
const BEHAVIOR_LINE = /^export const BEHAVIOR_VERSION = '[^']+'$/mu

/**
 * Copy the process environment without credentials or harness session secrets, so a
 * child build never inherits tokens this script does not need.
 * 复制进程环境但剥掉凭据与 harness 会话密钥，使子构建不会继承本脚本不需要的 token。
 * @returns a sanitized environment.
 */
function cleanEnv() {
  const env = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined) continue
    if (/(?:KEY|PASSWORD|SECRET|TOKEN)/iu.test(key) || /^DSH_/iu.test(key)) continue
    env[key] = value
  }
  return env
}

/** Fail with a usage line and a non-zero exit. 以用法行与非零退出失败。 */
function fail(message) {
  console.error(`demo-tool-version: ${message}`)
  console.error(`usage: node scripts/game/demo-tool-version.mjs <${[...VERSIONS.keys()].join('|')}>`)
  process.exit(1)
}

/** Rewrite the behavior constant in `src/index.ts`. 改写 `src/index.ts` 的行为常量。 */
function writeBehavior(version) {
  const source = readFileSync(INDEX_FILE, 'utf8')
  if (!BEHAVIOR_LINE.test(source)) fail(`behavior marker missing in ${INDEX_FILE}`)
  writeFileSync(INDEX_FILE, source.replace(BEHAVIOR_LINE, `export const BEHAVIOR_VERSION = '${version}'`))
  if (!BEHAVIOR_LINE.test(readFileSync(INDEX_FILE, 'utf8'))) fail('behavior rewrite did not persist')
  const written = readFileSync(INDEX_FILE, 'utf8').match(BEHAVIOR_LINE)?.[0] ?? ''
  if (!written.includes(`'${version}'`)) fail(`behavior rewrite kept the old version: ${written}`)
}

/** Align `package.json`'s version with the behavior version. 让 `package.json` 的 version 对齐行为版本。 */
function writeManifest(version) {
  const manifest = JSON.parse(readFileSync(MANIFEST_FILE, 'utf8'))
  if (manifest.name !== '@veren/game-demo-tool') fail(`unexpected package name ${String(manifest.name)}`)
  manifest.version = version
  writeFileSync(MANIFEST_FILE, `${JSON.stringify(manifest, null, 2)}\n`)
  if (JSON.parse(readFileSync(MANIFEST_FILE, 'utf8')).version !== version) fail('manifest rewrite did not persist')
}

/** Rebuild dist so a source-path install ships the switched behavior. 重建 dist，使源码路径安装交付切换后的行为。 */
function build() {
  const args = ['--dir', 'plugins/game-demo-tool', 'build']
  const result = process.platform === 'win32'
    ? spawnSync(process.env['ComSpec'] ?? 'cmd.exe', ['/d', '/s', '/c', `pnpm ${args.join(' ')}`], {
      cwd: ROOT, env: cleanEnv(), stdio: 'inherit',
    })
    : spawnSync('pnpm', args, { cwd: ROOT, env: cleanEnv(), stdio: 'inherit' })
  if (result.status !== 0) process.exit(result.status ?? 1)
}

const target = process.argv[2] ?? ''
const prefix = VERSIONS.get(target)
if (prefix === undefined) fail(`unsupported version "${target}"`)

writeBehavior(target)
writeManifest(target)
build()
console.log(`demo-tool-version: game-demo-tool@${target} built; demo_assemble now answers ${prefix}:<topic>`)
