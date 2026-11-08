/**
 * The host install-fact adapter: the Loader entry is the install fact, the profile package
 * lookup is the version fact, and an entry that is disabled, unversioned or unloadable is
 * reported as not installed so the licence fails loud instead of guessing.
 *
 * 宿主安装事实适配器：Loader entry 是安装事实，profile 包查询是版本事实；禁用、无版本或无法加载的 entry 一律
 * 报告为未安装，因此授权会大声失败而不是猜测。
 *
 * @module @veren/game-runner/tests/plugin-facts
 */

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Plugin } from '@deepseek-ai/cordis'
import { describe, expect, it } from 'vitest'
import { barePackageName, HostPluginFacts, pathPackageName, type EntryFact, type FactsReads } from '../src/plugin-facts.ts'
import { pluginValueOf, SnapshotPluginFacts } from '../src/plugin-snapshot.ts'

/** A loadable plugin marker. 一个可加载的插件标记。 */
const MODULE = { name: 'fixture-module', apply: (): void => {} } as unknown as Plugin

/** Reads over fixed entries and one import answer. 基于固定 entry 与单一导入答案的读取。 */
function readsOf(entries: readonly EntryFact[], module: Plugin = MODULE): FactsReads {
  return {
    entries: () => entries,
    importModule: async () => module,
  }
}

/** Reads whose module import fails, as an unresolvable specifier would. 模块导入失败的读取，如同无法解析的说明符。 */
function unloadableReads(entries: readonly EntryFact[]): FactsReads {
  return { entries: () => entries, importModule: async () => undefined }
}

describe('host install facts', () => {
  it('reports the exact version of an enabled Loader entry', async () => {
    const facts = new HostPluginFacts(readsOf([
      { moduleName: '@deepseek-ai/dsh-tool-web', enabled: true, version: '0.2.2-rc.1' },
    ]))
    await expect(facts.installed('@deepseek-ai/dsh-tool-web')).resolves.toEqual({ version: '0.2.2-rc.1', module: MODULE })
  })

  it('reports a disabled entry as not installed', async () => {
    const facts = new HostPluginFacts(readsOf([
      { moduleName: '@deepseek-ai/dsh-tool-web', enabled: false, version: '0.2.2-rc.1' },
    ]))
    await expect(facts.installed('@deepseek-ai/dsh-tool-web')).resolves.toBeUndefined()
  })

  it('reports an unversioned entry as not installed', async () => {
    const facts = new HostPluginFacts(readsOf([{ moduleName: 'cordis:include', enabled: true, version: undefined }]))
    await expect(facts.installed('cordis:include')).resolves.toBeUndefined()
  })

  it('reports a module that cannot be imported as not installed', async () => {
    const facts = new HostPluginFacts(unloadableReads([
      { moduleName: '@deepseek-ai/dsh-tool-web', enabled: true, version: '0.2.2-rc.1' },
    ]))
    await expect(facts.installed('@deepseek-ai/dsh-tool-web')).resolves.toBeUndefined()
  })

  it('matches a subpath entry by its bare package name', async () => {
    const facts = new HostPluginFacts(readsOf([
      { moduleName: '@deepseek-ai/dsh-plugin-manager/tools', enabled: true, version: '0.2.2-rc.1' },
    ]))
    await expect(facts.installed('@deepseek-ai/dsh-plugin-manager')).resolves.toMatchObject({ version: '0.2.2-rc.1' })
  })

  it('treats a local-path install as the package its manifest names', async () => {
    const facts = new HostPluginFacts(readsOf([{
      moduleName: 'C:\\repo\\plugins\\game-demo-tool', enabled: true, version: undefined,
      packageName: '@veren/game-demo-tool', declaredVersion: '0.1.0',
    }]))
    await expect(facts.installed('@veren/game-demo-tool')).resolves.toMatchObject({ version: '0.1.0', module: MODULE })
  })

  it('treats a file URL entry as the package it resolves to', async () => {
    const facts = new HostPluginFacts(readsOf([{
      moduleName: 'file:///C:/repo/plugins/@veren/game-demo-tool/dist/index.js', enabled: true,
      version: undefined, packageName: '@veren/game-demo-tool', declaredVersion: '0.2.0',
    }]))
    await expect(facts.installed('@veren/game-demo-tool')).resolves.toMatchObject({ version: '0.2.0' })
  })

  it('still reports an unknown package as not installed', async () => {
    const facts = new HostPluginFacts(readsOf([
      { moduleName: '@veren/game-demo-tool', enabled: true, version: '0.1.0' },
    ]))
    await expect(facts.installed('@veren/other-tool')).resolves.toBeUndefined()
  })

  it('reads a package name out of a local path or file URL', () => {
    expect(pathPackageName('C:\\repo\\plugins\\@veren\\game-demo-tool')).toBe('@veren/game-demo-tool')
    expect(pathPackageName('/repo/plugins/lodash')).toBe('lodash')
    expect(pathPackageName('file:///C:/repo/plugins/@veren/game-demo-tool/dist/index.js')).toBe('@veren/game-demo-tool')
    expect(pathPackageName('@veren/game-demo-tool')).toBeUndefined()
  })

  it('resolves a bare package from the Loader entry base URL, as a profile-linked install needs', async () => {
    const root = mkdtempSync(join(tmpdir(), 'facts-base-'))
    const profile = join(root, 'profiles', 'web')
    const packageDir = join(root, 'node_modules', '@test', 'linked')
    mkdirSync(profile, { recursive: true })
    mkdirSync(packageDir, { recursive: true })
    writeFileSync(join(root, 'package.json'), '{"name":"facts-root"}')
    writeFileSync(join(profile, 'cordis.yml'), '')
    writeFileSync(join(packageDir, 'package.json'), JSON.stringify({ name: '@test/linked', version: '2.3.4', type: 'module', main: 'index.js' }))
    writeFileSync(join(packageDir, 'index.js'), 'export default { name: "linked", apply() {} }')
    const baseUrl = pathToFileURL(join(profile, 'cordis.yml')).href
    const facts = new SnapshotPluginFacts(snapshotOfEntry({
      packageName: '@test/linked', moduleName: '@test/linked', version: '2.3.4', baseUrl,
    }))
    const installed = await facts.installed('@test/linked')
    expect(installed).toMatchObject({ version: '2.3.4' })
    expect(installed?.module).toMatchObject({ name: 'linked' })
  })

  it('keeps absolute paths working and refuses a bare package with no base URL', async () => {
    const root = mkdtempSync(join(tmpdir(), 'facts-abs-'))
    const modulePath = join(root, 'linked.mjs')
    writeFileSync(modulePath, 'export default { name: "abs", apply() {} }')
    const absolute = new SnapshotPluginFacts(snapshotOfEntry({
      packageName: '@test/abs', moduleName: modulePath, version: '1.0.0',
    }))
    await expect(absolute.installed('@test/abs')).resolves.toMatchObject({ version: '1.0.0' })
    const unresolved = new SnapshotPluginFacts(snapshotOfEntry({
      packageName: '@test/linked', moduleName: '@test/linked', version: '2.3.4',
    }))
    await expect(unresolved.installed('@test/linked')).resolves.toBeUndefined()
  })

  it('accepts a named-export plugin namespace with no default export, as this repo ships', async () => {
    const root = mkdtempSync(join(tmpdir(), 'facts-named-'))
    const profile = join(root, 'profiles', 'web')
    const packageDir = join(root, 'node_modules', '@test', 'named')
    mkdirSync(profile, { recursive: true })
    mkdirSync(packageDir, { recursive: true })
    writeFileSync(join(profile, 'cordis.yml'), '')
    writeFileSync(join(packageDir, 'package.json'), JSON.stringify({ name: '@test/named', version: '3.1.4', type: 'module', main: 'index.js' }))
    writeFileSync(join(packageDir, 'index.js'), [
      'export const name = "named"',
      'export const Config = {}',
      'export function apply() {}',
    ].join('\n'))
    const facts = new SnapshotPluginFacts(snapshotOfEntry({
      packageName: '@test/named', moduleName: '@test/named', version: '3.1.4',
      baseUrl: pathToFileURL(join(profile, 'cordis.yml')).href,
    }))
    const installed = await facts.installed('@test/named')
    expect(installed).toMatchObject({ version: '3.1.4' })
    expect(typeof (installed?.module as { apply?: unknown }).apply).toBe('function')
  })

  it('accepts a default export, a namespace with apply and a bare function; refuses none of them', () => {
    expect(pluginValueOf({ default: { name: 'defaulted', apply: (): void => {} } })).toBeDefined()
    expect(pluginValueOf({ name: 'named', apply: (): void => {} })).toBeDefined()
    const bare = (): void => {}
    expect(pluginValueOf(bare)).toBe(bare)
    expect(pluginValueOf({ name: 'empty' })).toBeUndefined()
    expect(pluginValueOf('not a module')).toBeUndefined()
  })

  it('reports a module without any plugin value as a clear load failure', async () => {
    const facts = new SnapshotPluginFacts({
      snapshot: async () => ({
        entries: [{
          packageName: '@test/empty', moduleName: '@test/empty', version: '1.0.0', enabled: true,
          fiberPhase: 'active', description: '', tools: [], skills: [],
          permissions: { declared: false }, compatibility: { dsh: '' }, draftProblems: [],
        }],
        unknown: {},
      }),
    }, async () => ({ name: 'empty' }))
    const attempt = await facts.attempt('@test/empty')
    expect(attempt).toMatchObject({ found: true, moduleLoaded: false })
    expect(attempt.moduleError).toContain('no plugin value')
  })

  it('reads install facts from the same snapshot the draft refresh consumes', async () => {
    const facts = new SnapshotPluginFacts({
      snapshot: async () => ({
        entries: [{
          packageName: '@veren/game-demo-tool', moduleName: '@veren/game-demo-tool', version: '0.1.0',
          enabled: true, fiberPhase: 'active', description: '', tools: [], skills: [],
          permissions: { declared: false }, compatibility: { dsh: '' }, draftProblems: [],
        }],
        unknown: {},
      }),
    }, async () => MODULE)
    await expect(facts.installed('@veren/game-demo-tool')).resolves.toMatchObject({ version: '0.1.0', module: MODULE })
    await expect(facts.installed('@veren/other-tool')).resolves.toBeUndefined()
  })

  it('reduces specifiers to their bare package name', () => {
    expect(barePackageName('@deepseek-ai/dsh-tool-web')).toBe('@deepseek-ai/dsh-tool-web')
    expect(barePackageName('@deepseek-ai/dsh-plugin-manager/tools')).toBe('@deepseek-ai/dsh-plugin-manager')
    expect(barePackageName('lodash/fp')).toBe('lodash')
  })
})

/** One snapshot with a single declared entry; the tests vary only the fields they need. 只含一条声明 entry 的快照；用例只改需要变化的字段。 */
function snapshotOfEntry(over: { readonly packageName: string; readonly moduleName: string; readonly version: string; readonly baseUrl?: string }) {
  return {
    snapshot: async () => ({
      entries: [{
        packageName: over.packageName, moduleName: over.moduleName, version: over.version,
        enabled: true, fiberPhase: 'active', description: '', tools: [], skills: [],
        permissions: { declared: false }, compatibility: { dsh: '' }, draftProblems: [],
        ...over.baseUrl === undefined ? {} : { baseUrl: over.baseUrl },
      }],
      unknown: {},
    }),
  }
}
