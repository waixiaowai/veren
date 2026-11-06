#!/usr/bin/env node
/**
 * 真实 Loader 探针的可复现运行器：隔离 home、源码零构建、用完即删。
 * 它不写 `deepseek/.dsh`，不装插件，不碰 `~/.dsh`；唯一产物是 -o 指定的 JSON。
 *
 * Reproducible runner for the real-Loader probe: isolated home, no build, cleaned
 * up afterwards. It never writes `deepseek/.dsh`, installs nothing and never
 * touches `~/.dsh`; the only output is the JSON named by -o.
 *
 * Usage:
 *   node research/agent-identity/loader/run.mjs
 *   node research/agent-identity/loader/run.mjs -Overlay overlay-broken.patch.yml -o out/loader-broken.json
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const flag = (name, fallback) => {
  const index = process.argv.indexOf(name)
  return index === -1 ? fallback : process.argv[index + 1]
}

const harness = resolve(here, '../../../deepseek/deepseek-harness')
const probe = join(here, 'probe.mts')
const broken = process.argv.includes('-Broken')
const out = resolve(here, flag('-o', broken ? 'out/loader-broken.json' : 'out/loader-result.json'))

for (const [label, path] of [['harness', harness], ['probe', probe]]) {
  if (!existsSync(path)) {
    console.error(`missing ${label}: ${path}`)
    process.exit(2)
  }
}

mkdirSync(dirname(out), { recursive: true })
const scratch = mkdtempSync(join(tmpdir(), 'agent-identity-'))

/**
 * 生成"坏 preset"overlay：外层行用 file: URL 指向真实包，避免依赖 node_modules 解析；
 * 内层行指向一个不存在的文件，制造 never-started 诊断。
 * The broken overlay names the real package by file: URL so no node_modules resolution is
 * involved, and its child row points at a file that does not exist.
 */
function writeBrokenOverlay() {
  const presetEntry = pathToFileURL(join(harness, 'packages/preset/agent-preset/lib/index.js')).href
  const ghostEntry = pathToFileURL(join(harness, 'packages/preset/agent-preset/lib/does-not-exist.mjs')).href
  const text = [
    '- insert:',
    '    - id: preset-broken-probe',
    `      name: '${presetEntry}'`,
    '      config:',
    '        id: brokenprobe',
    '        order: 99',
    '        plugins:',
    '          - id: ghost',
    `            name: '${ghostEntry}'`,
    '',
  ].join('\n')
  const path = join(scratch, 'overlay-broken.patch.yml')
  writeFileSync(path, text)
  return path
}

const overlay = broken ? writeBrokenOverlay() : resolve(here, flag('-Overlay', 'overlay.patch.yml'))
if (!existsSync(overlay)) {
  console.error(`missing overlay: ${overlay}`)
  process.exit(2)
}

const env = {
  ...process.env,
  DSH_HOME: join(scratch, 'home'),
  DSH_AGENTS_HOME: join(scratch, 'agents'),
  TSX_TSCONFIG_PATH: join(harness, 'tsconfig.json'),
  PROBE_OUT: out,
  PROBE_OVERLAY: overlay,
}
mkdirSync(env.DSH_HOME, { recursive: true })
mkdirSync(env.DSH_AGENTS_HOME, { recursive: true })

let status = 1
try {
  // cwd = 源码仓，让 `tsx` 从它的 node_modules 解析；源码零构建。/
  // cwd is the source repo so `tsx` resolves from its node_modules; no build.
  const run = spawnSync(process.execPath, ['--import', 'tsx/esm', probe], {
    cwd: harness, env, stdio: 'inherit',
  })
  status = run.status ?? 1
} finally {
  rmSync(scratch, { recursive: true, force: true })
}

if (!existsSync(out)) {
  console.error(`probe produced no output (exit ${status})`)
  process.exit(status === 0 ? 1 : status)
}

const result = JSON.parse(readFileSync(out, 'utf8'))
const list = (result.list ?? []).map(row => `${row.id}(order=${row.order})`).join(', ')
console.log(`\nlist        = ${list}`)
console.log(`defaultId   = ${result.defaultId}`)
console.log(`broken      = ${JSON.stringify((result.list ?? []).filter(row => row.broken !== undefined))}`)
console.log(`revisions   = ${(result.compositionInventory ?? []).length}`)
console.log(`-> ${out}`)
process.exit(status)
