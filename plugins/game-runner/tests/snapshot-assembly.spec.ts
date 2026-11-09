/**
 * Snapshot-driven assembly: a licensed run loads the published bytes of its exact version,
 * verified by content hash and declared module version, even when the host has already
 * moved to a newer version. Missing snapshots refuse with an upgrade hint, tampered bytes
 * and wrong declared versions refuse with a mismatch, and one agent scope never mixes two
 * versions of the same package.
 *
 * 快照驱动装配：已授权运行加载确切版本的已发布字节，经内容哈希与声明模块版本校验——即使宿主已升级到新版本。
 * 快照缺失以升级提示拒绝，被篡改的字节与错误声明版本以不匹配拒绝，同一个 agent 作用域绝不混装同一包的两个版本。
 *
 * @module @veren/game-runner/tests/snapshot-assembly
 */

import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { contentHashOf, type PackageFileFact, type PackageSnapshot } from '@veren/game-domain'
import { applyLicenseScope, type LicenseSnapshot, type PluginFactsPort, type SnapshotPort } from '../src/license-scope.ts'
import type { RunnerLicense } from '../src/license-plan.ts'
import { highestLicenseVersions } from '../src/economy-license-view.ts'
import { fakeAgentOf } from './host.ts'

/** One licence for the fake probe package. 假 probe 包的一份授权。 */
function licenseOf(version: string): RunnerLicense {
  return { packageName: '@test/probe', version, tools: [{ name: 'license_probe' }], skills: [] }
}

/** One licence snapshot for the assembly cases. 装配用例使用的授权快照。 */
function snapshotOf(versions: readonly string[]): LicenseSnapshot {
  return {
    personId: 'person-a', preset: 'standard', profession: 'researcher', focus: 500,
    licenses: versions.map(licenseOf), skills: [],
  }
}

/** The live agent scope one assembly targets, plus the tool names it currently exposes. 一次装配的目标 agent 作用域及其当前工具名。 */
function scopeOf(): { readonly target: ReturnType<typeof fakeAgentOf>['agent']; readonly visible: () => readonly string[] } {
  const fake = fakeAgentOf('session-1')
  return { target: fake.agent, visible: fake.visible }
}

/** Build one published snapshot copy on disk and return its record. 在磁盘上建一份已发布快照副本并返回其记录。 */
function snapshotPackage(version: string, moduleSource: string): PackageSnapshot {
  const rootDir = mkdtempSync(join(tmpdir(), `snapshot-${version}-`))
  mkdirSync(join(rootDir, 'dist'), { recursive: true })
  writeFileSync(join(rootDir, 'package.json'), JSON.stringify({ name: '@test/probe', version, type: 'module', main: 'dist/index.js' }))
  writeFileSync(join(rootDir, 'dist', 'index.js'), moduleSource)
  const files: PackageFileFact[] = [
    factOf(rootDir, 'package.json'),
    factOf(rootDir, 'dist/index.js'),
  ]
  return {
    offerName: '@test/probe', version, contentHash: contentHashOf(files),
    entryLocator: join(rootDir, 'dist', 'index.js'), rootDir, files,
    dependencies: {}, capturedAt: 1,
  }
}

/** One file fact with a fresh sha256. 一条带新 sha256 的文件事实。 */
function factOf(rootDir: string, path: string): PackageFileFact {
  const bytes = readFileSync(join(rootDir, path))
  return { path, sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.byteLength }
}

/** A snapshot port over fixed records; a version with no record answers undefined. 基于固定记录的快照端口；无记录的版本回答 undefined。 */
function portOf(records: ReadonlyMap<string, PackageSnapshot>): SnapshotPort {
  return {
    snapshotOf: async (_offer, version) => records.get(version),
    ensureSnapshot: async (_offer, version) => {
      const found = records.get(version)
      if (found === undefined) throw Object.assign(new Error('no package on this host'), { code: 'GAME_SNAPSHOT_UNAVAILABLE' })
      return found
    },
  }
}

/** A facts port that reports the host installed one other version. 报告宿主安装了另一个版本的事实端口。 */
function hostAt(version: string): PluginFactsPort {
  const module = { name: 'host-module', apply: (): void => {} }
  return { installed: async () => ({ version, module }) }
}

/** A facts port that installs nothing. 未安装任何东西的事实端口。 */
const noHost: PluginFactsPort = { installed: async () => undefined }

/** A probe module that registers its tool and declares the given metadata version. 注册其工具并声明给定元数据版本的 probe 模块。 */
function probeSource(metadataVersion: string): string {
  return [
    'export const name = "probe"',
    `export const metadata = { moduleName: "@test/probe", version: "${metadataVersion}" }`,
    'export function apply(ctx) { ctx.tools.register({ name: "license_probe" }) }',
  ].join('\n')
}

/** Run one assembly and collect the facts it recorded. 执行一次装配并收集它落盘的事实。 */
async function assemble(
  versions: readonly string[], facts: PluginFactsPort, port: SnapshotPort | undefined,
): Promise<{ readonly visible: readonly string[]; readonly facts: readonly { readonly kind: string; readonly payload: string }[]; readonly dispose: () => void }> {
  const scope = scopeOf()
  const recorded: { readonly kind: string; readonly payload: string }[] = []
  const applied = await applyLicenseScope(
    scope.target, snapshotOf(versions), facts, 'run-1', 100,
    async (_runId, kind, payload) => { recorded.push({ kind, payload }) }, port,
  )
  return { visible: scope.visible(), facts: recorded, dispose: applied.dispose }
}

describe('snapshot-driven assembly', () => {
  it('loads the published old version even when the host has already upgraded', async () => {
    const snapshot = snapshotPackage('1.0.0', probeSource('1.0.0'))
    const result = await assemble(['1.0.0'], hostAt('2.0.0'), portOf(new Map([['1.0.0', snapshot]])))
    expect(result.visible).toContain('license_probe')
    expect(result.facts.find(item => item.kind === 'run.pluginSnapshot')).toBeDefined()
    expect(JSON.parse(result.facts.find(item => item.kind === 'run.pluginSnapshot')?.payload ?? '{}')).toMatchObject({
      packageName: '@test/probe', version: '1.0.0', contentHash: snapshot.contentHash, entryLocator: snapshot.entryLocator, verified: true,
    })
    const attemptFact = result.facts.find(item => item.kind === 'run.pluginFacts')
    expect(JSON.parse(attemptFact?.payload ?? '{}')).toMatchObject({
      packageName: '@test/probe', version: '1.0.0', verified: true, entryLocator: snapshot.entryLocator,
    })
    result.dispose()
  })

  it('refuses with an upgrade hint when the licensed version has no snapshot and the host moved on', async () => {
    await expect(assemble(['1.0.0'], hostAt('2.0.0'), portOf(new Map()))).rejects.toMatchObject({
      code: 'PLUGIN_VERSION_UNAVAILABLE',
      details: { licensed: '1.0.0', hostVersion: '2.0.0', upgradeAvailable: 'true' },
    })
  })

  it('refuses a tampered snapshot copy that no longer matches its content hash', async () => {
    const snapshot = snapshotPackage('1.0.0', probeSource('1.0.0'))
    writeFileSync(join(snapshot.rootDir, 'dist', 'index.js'), probeSource('1.0.0').replace('license_probe', 'tampered_probe'))
    await expect(assemble(['1.0.0'], noHost, portOf(new Map([['1.0.0', snapshot]])))).rejects.toMatchObject({
      code: 'PLUGIN_VERSION_MISMATCH', details: { licensed: '1.0.0' },
    })
  })

  it('refuses a snapshot whose module declares another version than the licence', async () => {
    const snapshot = snapshotPackage('1.0.0', probeSource('9.9.9'))
    await expect(assemble(['1.0.0'], noHost, portOf(new Map([['1.0.0', snapshot]])))).rejects.toMatchObject({
      code: 'PLUGIN_VERSION_MISMATCH', details: { licensed: '1.0.0', declared: '9.9.9' },
    })
  })

  it('assembles the folded highest version when the buyer holds several licences of one package', async () => {
    const old = snapshotPackage('0.1.0', probeSource('0.1.0'))
    const middle = snapshotPackage('0.2.0', probeSource('0.2.0'))
    const highest = snapshotPackage('0.3.0', probeSource('0.3.0'))
    const port = portOf(new Map([['0.1.0', old], ['0.2.0', middle], ['0.3.0', highest]]))
    const folded = highestLicenseVersions(snapshotOf(['0.1.0', '0.2.0', '0.3.0']).licenses)
    expect(folded.map(item => item.version)).toEqual(['0.3.0'])
    const fake = fakeAgentOf('session-1')
    const recorded: { readonly kind: string; readonly payload: string }[] = []
    const applied = await applyLicenseScope(
      fake.agent, snapshotOf(folded.map(item => item.version)), noHost, 'run-1', 100,
      async (_runId, kind, payload) => { recorded.push({ kind, payload }) }, port,
    )
    expect(fake.visible()).toContain('license_probe')
    expect(JSON.parse(recorded.find(item => item.kind === 'run.pluginSnapshot')?.payload ?? '{}')).toMatchObject({
      packageName: '@test/probe', version: '0.3.0', verified: true,
    })
    applied.dispose()
  })

  it('refuses a second version of one package inside the same agent scope', async () => {
    const first = snapshotPackage('1.0.0', probeSource('1.0.0'))
    const second = snapshotPackage('2.0.0', probeSource('2.0.0'))
    const port = portOf(new Map([['1.0.0', first], ['2.0.0', second]]))
    const fake = fakeAgentOf('session-1')
    const applied = await applyLicenseScope(fake.agent, snapshotOf(['1.0.0']), noHost, 'run-1', 100, undefined, port)
    applied.dispose()
    await expect(applyLicenseScope(fake.agent, snapshotOf(['2.0.0']), noHost, 'run-2', 100, undefined, port))
      .rejects.toMatchObject({ code: 'PLUGIN_VERSION_CONFLICT', details: { packageName: '@test/probe', assembled: '1.0.0', licensed: '2.0.0' } })
  })
})
