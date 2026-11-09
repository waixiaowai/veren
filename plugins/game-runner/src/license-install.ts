/**
 * One package's install decision for the licence economy. A licensed run must assemble the
 * authored bytes, not whatever the host happens to have installed: the decision first asks
 * the character snapshot port for the exact published version, verifies every file hash and
 * the declared `metadata.version`, and only then imports the snapshot's entry module. The
 * host install facts stay the fallback for a deployment without the snapshot port (tests),
 * and every attempt is persisted as `run.pluginFacts` before a refusal.
 *
 * 授权经济中的一个包安装判定。已授权运行必须装配作者发布的字节，而不是宿主碰巧装了什么：判定先向角色快照端口
 * 要确切发布版本，校验每个文件哈希与声明的 `metadata.version`，然后才 import 快照入口模块。没有快照端口的部署
 * （单测）回退宿主安装事实；每次拒绝前都把尝试落盘为 `run.pluginFacts`。
 *
 * @module @veren/game-runner/license-install
 */

import { createHash } from 'node:crypto'
import { readFile, symlink } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type { Plugin } from '@deepseek-ai/cordis'
import { snapshotMatches, type PackageFileFact, type PackageSnapshot } from '@veren/game-domain'
import type { RunnerLicense } from './license-plan.ts'
import { PluginScopeError } from './license-codes.ts'
import { pluginValueOf } from './plugin-snapshot.ts'

/** One package the host really has installed. 宿主真正已安装的一个包。 */
export interface InstalledPlugin {
  readonly version: string
  readonly module: Plugin
}

/** One install attempt with the load failure's reason, so a refusal is diagnosable instead of silent. 一次安装尝试及其加载失败原因，拒绝因此可诊断而非静默。 */
export interface PluginInstallAttempt {
  readonly found: boolean
  readonly version?: string
  readonly moduleLoaded: boolean
  readonly moduleError?: string
  readonly entry?: { readonly moduleName: string; readonly baseUrl?: string; readonly version?: string }
  readonly module?: Plugin
}

/** The host's formal install lookup; the deployment adapter reads Loader facts, tests stub it. 宿主的正式安装查询；部署适配器读 Loader 事实，测试用替身。 */
export interface PluginFactsPort {
  installed(packageName: string): Promise<InstalledPlugin | undefined>
  attempt?(packageName: string): Promise<PluginInstallAttempt>
}

/** The character side's immutable package snapshots. 角色侧的不可变包快照端口。 */
export interface SnapshotPort {
  ensureSnapshot(offer: string, version: string): Promise<PackageSnapshot>
  snapshotOf(offer: string, version: string): Promise<PackageSnapshot | undefined>
}

/** The verified module, version and snapshot one licence may assemble. 一份授权可装配的已校验模块、版本与快照。 */
export interface VerifiedInstall {
  readonly version: string
  readonly module: Plugin
  readonly snapshot?: PackageSnapshot
}

/**
 * Assemble exactly the licensed version, from its published snapshot when the deployment
 * has the snapshot port, otherwise from the host install facts.
 * 在部署有快照端口时按已发布快照装配确切授权版本，否则用宿主安装事实。
 * @param license - the exact licensed package and version.
 * @param facts - the host install facts.
 * @param runId - the run being assembled.
 * @param record - where attempt and snapshot facts go.
 * @param snapshots - the character snapshot port, when composed.
 * @returns the verified module.
 */
export async function requireInstalled(
  license: RunnerLicense, facts: PluginFactsPort, runId: string,
  record?: RecordFacts, snapshots?: SnapshotPort,
): Promise<VerifiedInstall> {
  const attempt = facts.attempt === undefined ? undefined : await facts.attempt(license.packageName)
  const hostVersion = attempt?.moduleLoaded === true
    ? attempt.version
    : (await facts.installed(license.packageName))?.version
  if (snapshots === undefined) return await fromHost(license, facts, attempt, record)
  const found = await snapshotOfSafe(snapshots, license, record, runId)
  if (found !== undefined) return await fromSnapshot(found, license, record, runId, attempt)
  if (hostVersion !== license.version) {
    await recordRefusal(record, runId, license, 'PLUGIN_VERSION_UNAVAILABLE', `host has ${hostVersion ?? 'unknown'}, licensed ${license.version}`)
    throw new PluginScopeError('PLUGIN_VERSION_UNAVAILABLE', `${license.packageName}@${license.version} has no published snapshot; this host has ${hostVersion ?? 'no version'}`, {
      packageName: license.packageName, licensed: license.version, hostVersion: hostVersion ?? 'unknown', upgradeAvailable: 'true',
    })
  }
  const ensured = await ensureSnapshotSafe(snapshots, license, record, runId)
  return await fromSnapshot(ensured, license, record, runId, attempt)
}

/** Where the attempt and snapshot facts go. 尝试与快照事实的落盘位置。 */
export type RecordFacts = (runId: string, kind: string, payload: string) => Promise<void>

/** The legacy host-fact decision, kept for a deployment without the snapshot port. 无快照端口部署保留的宿主事实判定。 */
async function fromHost(
  license: RunnerLicense, facts: PluginFactsPort, attempt: PluginInstallAttempt | undefined, record: RecordFacts | undefined,
): Promise<VerifiedInstall> {
  if (attempt !== undefined && record !== undefined) await recordAttempt(record, 'run', attempt, license)
  const fact = attempt?.moduleLoaded === true && attempt.version !== undefined && attempt.module !== undefined
    ? { version: attempt.version, module: attempt.module }
    : await facts.installed(license.packageName)
  if (fact === undefined) {
    await recordRefusal(record, undefined, license, 'PLUGIN_NOT_INSTALLED', attempt?.moduleError ?? 'not installed')
    throw new PluginScopeError('PLUGIN_NOT_INSTALLED', `${license.packageName} is not installed in this host${attempt?.moduleError === undefined ? '' : `: ${attempt.moduleError}`}`, {
      packageName: license.packageName, ...attempt?.moduleError === undefined ? {} : { moduleError: attempt.moduleError },
    })
  }
  if (fact.version !== license.version) {
    await recordRefusal(record, undefined, license, 'PLUGIN_VERSION_INCOMPATIBLE', `host has ${fact.version}`)
    throw new PluginScopeError('PLUGIN_VERSION_INCOMPATIBLE', `${license.packageName}@${license.version} is not installed; this host has ${fact.version}`, {
      packageName: license.packageName, licensed: license.version, installed: fact.version,
    })
  }
  return fact
}

/** Verify one snapshot's bytes and declared module version, then load its entry. 校验快照字节与声明模块版本，然后加载其入口。 */
async function fromSnapshot(
  snapshot: PackageSnapshot, license: RunnerLicense, record: RecordFacts | undefined, runId: string,
  attempt: PluginInstallAttempt | undefined,
): Promise<VerifiedInstall> {
  await linkSnapshotDependencies(snapshot, attempt, record, runId, license)
  const files = await filesOf(snapshot)
  if (!snapshotMatches(snapshot, files)) {
    await recordRefusal(record, runId, license, 'PLUGIN_VERSION_MISMATCH', 'content hash does not match the snapshot')
    throw new PluginScopeError('PLUGIN_VERSION_MISMATCH', `${license.packageName}@${license.version} snapshot content changed`, {
      packageName: license.packageName, licensed: license.version, contentHash: snapshot.contentHash,
    })
  }
  const module = await importEntry(snapshot, license, record, runId)
  const declared = declaredVersionOf(module)
  if (declared !== undefined && declared !== license.version) {
    await recordRefusal(record, runId, license, 'PLUGIN_VERSION_MISMATCH', `module declares ${declared}`)
    throw new PluginScopeError('PLUGIN_VERSION_MISMATCH', `${license.packageName}@${license.version} module declares ${declared}`, {
      packageName: license.packageName, licensed: license.version, declared,
    })
  }
  await recordSafely(record, runId, 'run.pluginFacts', {
    packageName: license.packageName, version: license.version, moduleLoaded: true, verified: true,
    contentHash: snapshot.contentHash, entryLocator: snapshot.entryLocator,
  })
  return { version: license.version, module, snapshot }
}

/** Read one snapshot entry module through its absolute locator, never a bare specifier. 经绝对定位器读取快照入口模块，绝不用裸说明符。 */
async function importEntry(
  snapshot: PackageSnapshot, license: RunnerLicense, record: RecordFacts | undefined, runId: string,
): Promise<Plugin> {
  try {
    const loaded = await import(pathToFileURL(snapshot.entryLocator).href) as unknown
    const plugin = pluginValueOf(loaded)
    if (plugin === undefined) throw new Error('the snapshot entry exports no plugin value')
    return plugin
  } catch (error: unknown) {
    await recordRefusal(record, runId, license, 'PLUGIN_NOT_INSTALLED', `snapshot entry failed to load: ${String(error)}`)
    throw new PluginScopeError('PLUGIN_NOT_INSTALLED', `${license.packageName}@${license.version} snapshot entry failed to load: ${String(error)}`, {
      packageName: license.packageName, entryLocator: snapshot.entryLocator,
    })
  }
}

/** The version the module itself declares through its metadata export, when it declares one. 模块经 metadata 导出声明的版本（若声明）。 */
function declaredVersionOf(plugin: Plugin): string | undefined {
  const record = plugin as unknown as Readonly<Record<string, unknown>>
  const metadata = typeof record['metadata'] === 'object' && record['metadata'] !== null
    ? record['metadata'] as Readonly<Record<string, unknown>> : undefined
  const version = metadata?.['version']
  return typeof version === 'string' && version !== '' ? version : undefined
}

/**
 * Make the snapshot copy importable. A snapshot only holds package.json plus dist/lib, so a
 * module with bare imports would fail to resolve; a node_modules junction to the host's own
 * resolution root fixes that without touching the hashed file set.
 * 让快照副本可被 import。快照只含 package.json 与 dist/lib，模块的裸 import 会解析失败；指向宿主解析根的
 * node_modules junction 解决它，且不进入被哈希的文件集合。
 */
async function linkSnapshotDependencies(
  snapshot: PackageSnapshot, attempt: PluginInstallAttempt | undefined,
  record: RecordFacts | undefined, runId: string, license: RunnerLicense,
): Promise<void> {
  if (attempt?.entry?.baseUrl === undefined) return
  const root = nodeModulesRootOf(attempt.entry.baseUrl, attempt.entry.moduleName)
  if (root === undefined) return
  try {
    await symlink(root, join(snapshot.rootDir, 'node_modules'), 'junction')
  } catch (error: unknown) {
    const code = (error as { readonly code?: unknown }).code
    if (code !== 'EEXIST') await recordRefusal(record, runId, license, 'PLUGIN_NOT_INSTALLED', `linking snapshot dependencies failed: ${String(error)}`)
  }
}

/** The host node_modules directory one Loader entry resolves from, when it can be derived. 从 Loader entry 推导出的宿主 node_modules 目录（可推导时）。 */
function nodeModulesRootOf(baseUrl: string, moduleName: string): string | undefined {
  try {
    const anchor = fileURLToPath(baseUrl)
    const require = createRequire(anchor.endsWith(sep) ? join(anchor, 'noop.js') : join(dirname(anchor), 'noop.js'))
    const resolved = require.resolve(moduleName).replaceAll('\\', '/')
    const marker = '/node_modules/'
    const at = resolved.lastIndexOf(marker)
    if (at < 0) return undefined
    return resolved.slice(0, at + marker.length - 1).replaceAll('/', sep)
  } catch (error: unknown) {
    void error
    return undefined
  }
}

/** Recompute the file facts of one snapshot copy, so a tampered byte is detectable. 重算一份快照副本的文件事实，被动过的字节因此可被发现。 */
async function filesOf(snapshot: PackageSnapshot): Promise<readonly PackageFileFact[]> {
  const facts: PackageFileFact[] = []
  for (const file of snapshot.files) {
    try {
      const bytes = await readFile(join(snapshot.rootDir, file.path))
      facts.push({ path: file.path, sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.byteLength })
    } catch (error: unknown) {
      void error
      facts.push({ path: file.path, sha256: 'missing', bytes: 0 })
    }
  }
  return facts
}

/** Read one published snapshot; a missing one is not a failure yet. 读取已发布快照；缺失还不算失败。 */
async function snapshotOfSafe(
  port: SnapshotPort, license: RunnerLicense, record: RecordFacts | undefined, runId: string,
): Promise<PackageSnapshot | undefined> {
  try {
    return await port.snapshotOf(license.packageName, license.version)
  } catch (error: unknown) {
    await recordRefusal(record, runId, license, 'PLUGIN_VERSION_UNAVAILABLE', `snapshot read failed: ${String(error)}`)
    throw new PluginScopeError('PLUGIN_VERSION_UNAVAILABLE', `${license.packageName}@${license.version} snapshot is unavailable: ${String(error)}`, {
      packageName: license.packageName, licensed: license.version, reason: 'snapshot-read-failed',
    })
  }
}

/** Ask the character side to capture the licensed version, mapping its stable codes. 请求角色侧抓取授权版本，并映射其稳定错误码。 */
async function ensureSnapshotSafe(
  port: SnapshotPort, license: RunnerLicense, record: RecordFacts | undefined, runId: string,
): Promise<PackageSnapshot> {
  try {
    return await port.ensureSnapshot(license.packageName, license.version)
  } catch (error: unknown) {
    const code = (error as { readonly code?: unknown }).code
    if (code === 'GAME_SNAPSHOT_CONFLICT') {
      await recordRefusal(record, runId, license, 'PLUGIN_VERSION_CONFLICT', String(error))
      throw new PluginScopeError('PLUGIN_VERSION_CONFLICT', `${license.packageName}@${license.version} content changed`, {
        packageName: license.packageName, licensed: license.version,
      })
    }
    await recordRefusal(record, runId, license, 'PLUGIN_VERSION_UNAVAILABLE', String(error))
    throw new PluginScopeError('PLUGIN_VERSION_UNAVAILABLE', `${license.packageName}@${license.version} snapshot could not be captured: ${String(error)}`, {
      packageName: license.packageName, licensed: license.version, reason: 'snapshot-capture-failed', upgradeAvailable: 'true',
    })
  }
}

/** Persist one refusal so the run can be diagnosed from the kernel. 落盘一次拒绝，运行因此可从内核诊断。 */
async function recordRefusal(
  record: RecordFacts | undefined, runId: string | undefined, license: RunnerLicense,
  errorCode: string, reason: string,
): Promise<void> {
  if (runId === undefined) return
  await recordSafely(record, runId, 'run.pluginFacts', {
    packageName: license.packageName, version: license.version, verified: false, errorCode, reason,
  })
}

/** Persist one host attempt fact. 落盘一次宿主尝试事实。 */
async function recordAttempt(record: RecordFacts, runId: string, attempt: PluginInstallAttempt, license: RunnerLicense): Promise<void> {
  await recordSafely(record, runId, 'run.pluginFacts', {
    packageName: license.packageName, found: attempt.found, version: attempt.version ?? '',
    moduleLoaded: attempt.moduleLoaded, ...attempt.moduleError === undefined ? {} : { moduleError: attempt.moduleError },
  })
}

/** Persist one fact; a storage refusal must not hide the assembly decision. 落盘一条事实；存储拒绝不得掩盖装配判定。 */
async function recordSafely(
  record: RecordFacts | undefined, runId: string, kind: string, payload: Readonly<Record<string, unknown>>,
): Promise<void> {
  if (record === undefined) return
  try {
    await record(runId, kind, JSON.stringify(payload))
  } catch (error: unknown) {
    void error
  }
}
