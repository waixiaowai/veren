#!/usr/bin/env node
/**
 * Plugin-facts probe against the running stable node.
 *
 * It answers one question the economy needs: what is really installed and active in
 * the host right now, read through official surfaces only (never by listing
 * node_modules ourselves):
 *
 * - the live Loader inventory through the host's own Remote method
 *   `pluginInventory/list` (the `@deepseek-ai/dsh-host-plugin-inventory` service),
 *   which reports each entry's module name, effective enabled state, fiber phase and
 *   display metadata;
 * - the exact installed version of each reported package, resolved from the profile's
 *   own Node resolution and read from that package's `package.json` (the same data
 *   `ctx.pluginPackages.packageOf()` exposes in-process);
 * - the profile directory's declared bundles, for cross-checking.
 *
 * 对运行中稳定节点的插件事实探针。
 *
 * 它回答经济系统需要的一个问题：此刻宿主里真正安装并激活了什么——只走官方面（绝不自己扫描 node_modules）：
 * - 经宿主自己的 Remote 方法 `pluginInventory/list`（`@deepseek-ai/dsh-host-plugin-inventory` 服务）读取
 *   实时 Loader 清单：每项的模块名、生效的 enabled、fiber 阶段与展示元数据；
 * - 每项的确切已装版本：从 profile 自己的 Node 解析定位该包，读其 package.json（与进程内
 *   `ctx.pluginPackages.packageOf()` 暴露的是同一份数据）；
 * - profile 目录声明的 bundles，用于交叉核对。
 *
 * Usage:
 *   node scripts/game/plugin-facts-probe.mjs [--base http://127.0.0.1:3080]
 *     [--home deepseek/.dsh] [--profile web] [--json] [--limit 40]
 */

import { createHash, createHmac } from 'node:crypto'
import { createRequire } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const args = process.argv.slice(2)
const argOf = (name, fallback) => {
  const at = args.indexOf(`--${name}`)
  return at === -1 ? fallback : args[at + 1]
}
const flag = name => args.includes(`--${name}`)

const BASE = argOf('base', 'http://127.0.0.1:3080')
const HOME = resolve(argOf('home', 'deepseek/.dsh'))
const REPO = resolve(argOf('repo', '.'))
const PROFILE = argOf('profile', 'web')
const LIMIT = Number(argOf('limit', '40'))
const AUTHORITY = new URL(BASE).host

/** Read the dev home's browser-session signing secret (read-only copy). 读取 dev home 的浏览器会话签名密钥（只读副本）。 */
function browserSecret() {
  const lines = readFileSync(join(HOME, '.credentials.yaml'), 'utf8').split(/\r?\n/u)
  const start = lines.findIndex(line => line.trim() === 'client-connection/browser-session:')
  if (start === -1) throw new Error('no client-connection/browser-session record in the dev home')
  for (let index = start; index < lines.length; index += 1) {
    const match = /^\s+secret:\s*(\S+)\s*$/u.exec(lines[index] ?? '')
    if (match?.[1] !== undefined) return Buffer.from(match[1].replaceAll('-', '+').replaceAll('_', '/'), 'base64')
  }
  throw new Error('no secret inside the browser-session record')
}

/** Encode one value as unpadded base64url. 把值编码为无填充 base64url。 */
const b64 = value => Buffer.from(value).toString('base64').replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '')

/** Mint the host browser cookie exactly as the shell signs it. 按外壳同样规则铸造宿主浏览器 Cookie。 */
function cookieOf(secret) {
  const now = Date.now()
  const body = b64(JSON.stringify({ version: 1, authority: AUTHORITY, issuedAt: now, expiresAt: now + 3_600_000 }))
  const signature = b64(createHmac('sha256', secret).update(body).digest())
  return `dsh-auth-${b64(createHash('sha256').update(AUTHORITY).digest())}=v1.${body}.${signature}`
}

/** Call one Remote endpoint over the host's official HTTP RPC bridge. 经宿主官方 HTTP RPC 桥调用一个 Remote 端点。 */
async function remoteCall(endpoint, payload, cookie = cookieOf(browserSecret())) {
  const rpcId = `probe-${String(Date.now())}-${Math.random().toString(16).slice(2)}`
  const response = await fetch(`${BASE}/api/${endpoint}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    // The gateway decodes exactly one plain-object `args` field. 网关只解码单一纯对象 args 字段。
    body: JSON.stringify({ type: 'client-request', rpcId, method: endpoint, payload: { args: payload } }),
  })
  const text = await response.text()
  let parsed
  try { parsed = JSON.parse(text) } catch { parsed = undefined }
  return { status: response.status, text, parsed }
}

/**
 * Resolve one module's package.json through the official Node lookup of a known
 * install root. The install fact itself came from the host inventory; this step only
 * reads the manifest of an already-known module, exactly as the Host's own
 * `ctx.pluginPackages.packageOf(moduleName, parentUrl)` does in-process.
 * 经某个已知安装根的官方 Node 查找定位某模块的 package.json。安装事实本身来自宿主 inventory；这一步只读取
 * 已装模块的清单，与宿主进程内 `ctx.pluginPackages.packageOf(moduleName, parentUrl)` 完全一致。
 */
function manifestOf(moduleName, roots) {
  const bare = barePackageName(moduleName)
  for (const root of roots) {
    try {
      const require = createRequire(join(root, 'package.json'))
      for (const directory of require.resolve.paths(bare) ?? []) {
        const manifestPath = join(directory, bare, 'package.json')
        if (!existsSync(manifestPath)) continue
        const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
        return {
          name: typeof manifest.name === 'string' ? manifest.name : bare,
          version: typeof manifest.version === 'string' ? manifest.version : undefined,
          manifestPath,
        }
      }
    } catch {
      // A root without a package.json is simply not a resolution root. 没有清单的根不是解析根。
    }
  }
  return { error: 'version unresolved from the known install roots' }
}

/** The bare package name of a module specifier, including its scope. 模块说明符的裸包名（含 scope）。 */
function barePackageName(specifier) {
  const parts = specifier.split('/')
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]
}

/** The profile's declared bundles, from its own manifest. profile 自己在清单里声明的 bundles。 */
function profileBundles(profileDir) {
  try {
    const manifest = JSON.parse(readFileSync(join(profileDir, 'package.json'), 'utf8'))
    const bundles = manifest?.dsh?.profile?.bundles
    return Array.isArray(bundles) ? bundles : []
  } catch {
    return []
  }
}

async function main() {
  const profileDir = join(HOME, 'profiles', PROFILE)
  const entryName = argOf('entry', '')
  if (entryName !== '') {
    await entryReport(profileDir, entryName)
    return
  }
  /** The install roots a source-run Host resolves its bundle patches from. 源码运行宿主解析 bundle patch 的安装根。 */
  const installRoots = [
    profileDir,
    join(REPO, 'deepseek/deepseek-harness/packages/bundle/base'),
    join(REPO, 'deepseek/deepseek-harness/packages/bundle/web-app'),
    join(REPO, 'deepseek/deepseek-harness'),
    REPO,
  ]
  const cookie = cookieOf(browserSecret())
  const bundles = await remoteCall('pluginManager/listBundles', {}, cookie)
  const answer = await remoteCall('pluginInventory/list', {}, cookie)
  if (answer.status !== 200 || answer.parsed === undefined || answer.parsed?.result?.ok !== true) {
    console.error(`pluginInventory/list failed: HTTP ${String(answer.status)}`)
    console.error(answer.text.slice(0, 800))
    process.exitCode = 1
    return
  }
  const snapshot = answer.parsed.result.value
  const allRows = snapshot.entries.map(entry => {
    const bare = barePackageName(entry.moduleName)
    const manifest = manifestOf(entry.moduleName, installRoots)
    return {
      entryId: entry.entryId,
      moduleName: entry.moduleName,
      packageName: manifest.name === undefined ? bare : manifest.name,
      version: manifest.version ?? manifest.error ?? 'unknown',
      enabled: entry.enabled,
      fiberPhase: entry.fiberPhase,
      title: typeof entry.meta?.title === 'string' ? entry.meta.title : undefined,
    }
  })
  const rows = allRows.slice(0, LIMIT)
  const resolved = allRows.filter(row => row.version !== 'version unresolved from the known install roots').length
  const report = {
    base: BASE,
    profile: PROFILE,
    profileDir,
    managementAvailable: snapshot.managementAvailable === true,
    profileBundles: profileBundles(profileDir),
    remoteBundles: bundles.parsed?.result?.ok === true
      ? bundles.parsed.result.value.map(bundle => ({ name: bundle.name, version: bundle.version ?? null, installed: bundle.installed === true }))
      : { error: `pluginManager/listBundles failed: HTTP ${String(bundles.status)}` },
    agentPresets: (snapshot.agentPresets ?? []).map(preset => ({
      id: preset.id, isDefault: preset.isDefault, rows: preset.rows.map(row => row.moduleName),
    })),
    entries: rows,
    totals: { entries: snapshot.entries.length, shown: rows.length, versionResolved: resolved },
  }
  if (flag('json')) {
    console.log(JSON.stringify(report, null, 2))
    return
  }
  console.log(`host ${BASE}  profile=${PROFILE}  bundles=${report.profileBundles.join(', ') || '(none)'}  management=${String(report.managementAvailable)}`)
  console.log('bundle versions (remote pluginManager/listBundles):')
  if (Array.isArray(report.remoteBundles)) {
    for (const bundle of report.remoteBundles) console.log(`  ${bundle.name.padEnd(52)} ${String(bundle.version)}`)
  } else {
    console.log(`  ${report.remoteBundles.error}`)
  }
  console.log('')
  console.log(`${'moduleName'.padEnd(48)} ${'version'.padEnd(24)} enabled fiber`)
  for (const row of rows) {
    console.log(`${row.moduleName.padEnd(48)} ${row.version.padEnd(24)} ${String(row.enabled).padEnd(7)} ${String(row.fiberPhase)}`)
  }
  console.log(`entries=${String(report.totals.entries)} shown=${String(report.totals.shown)} versionResolved=${String(report.totals.versionResolved)}`)
}

await main()

/**
 * Print everything the runner's install-fact adapter needs for one package: the Loader
 * entry as the inventory reports it, the profile's own resolution of that package, the
 * capability declaration the module exports, and therefore the version/name the adapter
 * can derive. The host's in-process options.name/baseUrl are not exposed by the Remote
 * API; the inventory's moduleName is that same options.name value.
 * 打印运行器安装事实适配器所需的单包全部事实：inventory 报告的 Loader entry、profile 自身对该包的解析、
 * 模块导出的能力声明，以及适配器因此能推导出的版本/包名。运行时进程内的 options.name/baseUrl 不经 Remote
 * 暴露；inventory 的 moduleName 就是同一个 options.name。
 */
async function entryReport(profileDir, packageName) {
  const inventory = await remoteCall('pluginInventory/list', {})
  const entries = inventory.parsed?.result?.ok === true ? inventory.parsed.result.value.entries : []
  const matched = entries.filter(entry => entry.moduleName === packageName
    || entry.moduleName.endsWith('/' + packageName)
    || entry.moduleName.endsWith('/' + packageName.replace(/^@?[^/]+\//, '')))
  console.log('inventory matches for', packageName, JSON.stringify(matched, null, 2))

  const require = createRequire(join(profileDir, 'package.json'))
  let manifestPath
  try { manifestPath = require.resolve(packageName + '/package.json') } catch { manifestPath = undefined }
  console.log('profile require.resolve(' + packageName + '/package.json) =', manifestPath ?? '(unresolved)')

  let mainPath
  try { mainPath = require.resolve(packageName) } catch (error) { mainPath = undefined; console.log('profile require.resolve(' + packageName + ') failed:', String(error).split('\n')[0]) }
  console.log('profile require.resolve(' + packageName + ') =', mainPath ?? '(unresolved)')

  let manifestName = ''
  let manifestVersion = ''
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    manifestName = typeof manifest.name === 'string' ? manifest.name : ''
    manifestVersion = typeof manifest.version === 'string' ? manifest.version : ''
  } catch { /* unresolved manifest is a fact, not an error. 无法解析的清单本身就是事实。 */ }
  console.log('manifest name/version =', manifestName, manifestVersion)

  let declared
  if (mainPath !== undefined) {
    try {
      const module = await import(pathToFileURL(mainPath).href)
      declared = module.metadata
    } catch (error) { console.log('import failed:', String(error).split('\n')[0]) }
  }
  console.log('declared metadata =', JSON.stringify(declared === undefined ? null : {
    moduleName: declared.moduleName, version: declared.version, tools: declared.tools,
  }))

  const entryNameCandidates = matched.map(entry => entry.moduleName)
  const adapterName = declared?.moduleName ?? manifestName ?? entryNameCandidates[0] ?? ''
  const adapterVersion = manifestVersion !== '' ? manifestVersion : declared?.version ?? ''
  console.log('=> adapter sees packageName=' + adapterName + ' version=' + adapterVersion)
  console.log('=> installed(' + packageName + ') would be', adapterName === packageName && adapterVersion !== '' ? 'INSTALLED' : 'NOT INSTALLED')
}
