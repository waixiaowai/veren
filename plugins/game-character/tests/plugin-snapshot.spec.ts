/**
 * Version snapshots: a temporary profile package is captured into an immutable copy, its
 * hash is stable across repeated captures, tampering is detected, a changed source is a
 * conflict, an unresolvable package or wrong version is unavailable, publishing captures
 * before it stores a version, the copy's module root can really import its dependencies,
 * and an old database self-heals the snapshot table.
 *
 * 版本快照：临时 profile 中的包被拷进不可变副本；重复抓取哈希稳定；篡改可检出；源变化即冲突；包不可解析或版本
 * 不符即不可用；发布必须先抓取再存储版本；副本的模块根真的能导入依赖；旧数据库启动时自愈补建快照表。
 *
 * @module @veren/game-character/tests/plugin-snapshot
 */

import { lstat, mkdir, readFile, realpath, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { contentHashOf, snapshotMatches } from '@veren/game-domain'
import { DataSource } from '@veren/orm'
import '../../../packages/orm/src/driver/sqlite.ts'
import { CHARACTER_ENTITIES, PluginSnapshotSchema } from '../src/entities.ts'
import type { CharacterConfig } from '../src/index.ts'
import { PluginEconomyBook } from '../src/plugin-economy.ts'
import { StaticPluginFacts } from '../src/plugin-facts.ts'
import { factsOfSnapshot } from '../src/plugin-snapshot-capture.ts'
import { ensureModuleRoot, profileNodeModulesOf } from '../src/plugin-snapshot-modules.ts'
import { PluginSnapshotBook } from '../src/plugin-snapshot-store.ts'
import { snapshotDirOf } from '../src/plugin-snapshot-wiring.ts'
import { repairLegacySchema } from '../src/schema-migration.ts'
import { AtomicWriter } from '../src/tx.ts'
import { failingSnapshotPort } from './fake-snapshot.ts'
import { pluginEntry, versionInputOf } from './plugin-fixture.ts'
import { PACKAGE, SnapshotHosts, VERSION, type CaptureFixture } from './plugin-snapshot-fixture.ts'

const hosts = new SnapshotHosts()

afterEach(async () => {
  await hosts.dispose()
})

describe('capture', () => {
  it('copies the manifest and build output into the snapshot and hashes every file', async () => {
    const fixture = await hosts.capture()
    const snapshot = await fixture.snapshots.ensureSnapshot(PACKAGE, VERSION)
    expect(snapshot.offerName).toBe(PACKAGE)
    expect(snapshot.version).toBe(VERSION)
    expect(snapshot.contentHash).toMatch(/^[0-9a-f]{64}$/u)
    expect(snapshot.files.map(file => file.path)).toEqual(['dist/data.json', 'dist/index.js', 'dist/index.mjs', 'package.json'])
    expect(snapshot.rootDir).toBe(join(fixture.snapshotDir, PACKAGE, VERSION))
    expect(snapshot.entryLocator).toBe(join(snapshot.rootDir, 'dist', 'index.mjs'))
    expect(snapshot.dependencies).toEqual({ '@test/dep': '1.0.0', '@deepseek-ai/cordis': '^4.0.5' })
    expect(await readFile(snapshot.entryLocator, 'utf8')).toBe(await readFile(join(fixture.packageRoot, 'dist', 'index.mjs'), 'utf8'))
    expect(snapshotMatches(snapshot, await factsOfSnapshot(snapshot))).toBe(true)
  })

  it('is idempotent for the same bytes: one row, one stable hash', async () => {
    const fixture = await hosts.capture()
    const first = await fixture.snapshots.ensureSnapshot(PACKAGE, VERSION)
    const second = await fixture.snapshots.ensureSnapshot(PACKAGE, VERSION)
    expect(second.contentHash).toBe(first.contentHash)
    expect(second.rootDir).toBe(first.rootDir)
    const rows = await fixture.source.manager.getRepository(PluginSnapshotSchema).find()
    expect(rows).toHaveLength(1)
    expect(rows[0]?.captured_by).toBe('system')
  })

  it('detects tampering and repairs the copy from identical source bytes', async () => {
    const fixture = await hosts.capture()
    const snapshot = await fixture.snapshots.ensureSnapshot(PACKAGE, VERSION)
    await writeFile(join(snapshot.rootDir, 'dist', 'index.mjs'), 'tampered\n')
    expect(snapshotMatches(snapshot, await factsOfSnapshot(snapshot))).toBe(false)
    const repaired = await fixture.snapshots.ensureSnapshot(PACKAGE, VERSION)
    expect(repaired.contentHash).toBe(snapshot.contentHash)
    expect(await readFile(snapshot.entryLocator, 'utf8')).toBe(await readFile(join(fixture.packageRoot, 'dist', 'index.mjs'), 'utf8'))
  })

  it('refuses the same version when its source content changed', async () => {
    const fixture = await hosts.capture()
    await fixture.snapshots.ensureSnapshot(PACKAGE, VERSION)
    await writeFile(join(fixture.packageRoot, 'dist', 'index.js'), 'export const changed = true\n')
    await expect(fixture.snapshots.ensureSnapshot(PACKAGE, VERSION)).rejects.toMatchObject({ code: 'GAME_SNAPSHOT_CONFLICT' })
  })

  it('refuses a version the installed package does not declare', async () => {
    const fixture = await hosts.capture()
    await expect(fixture.snapshots.ensureSnapshot(PACKAGE, '2.0.0')).rejects.toMatchObject({
      code: 'GAME_SNAPSHOT_UNAVAILABLE', details: expect.objectContaining({ expected: '2.0.0', actual: VERSION }),
    })
  })

  it('refuses a package this host cannot resolve', async () => {
    const fixture = await hosts.capture()
    await expect(fixture.snapshots.ensureSnapshot('@acme/missing-pack', VERSION)).rejects.toMatchObject({
      code: 'GAME_SNAPSHOT_UNAVAILABLE', details: expect.objectContaining({ reason: 'package-not-resolvable' }),
    })
  })

  it('lists a snapshot back by offer and version', async () => {
    const fixture = await hosts.capture()
    const captured = await fixture.snapshots.ensureSnapshot(PACKAGE, VERSION)
    expect((await fixture.snapshots.snapshotOf(PACKAGE, VERSION))?.contentHash).toBe(captured.contentHash)
    expect((await fixture.snapshots.snapshotsOf(PACKAGE)).map(snapshot => snapshot.version)).toEqual([VERSION])
    expect(await fixture.snapshots.snapshotOf(PACKAGE, '9.9.9')).toBeUndefined()
  })
})

describe('module root', () => {
  it('links the snapshot to the profile node_modules so its entry imports by name', async () => {
    const fixture = await hosts.capture()
    const snapshot = await fixture.snapshots.ensureSnapshot(PACKAGE, VERSION)
    const link = join(snapshot.rootDir, 'node_modules')
    expect((await lstat(link)).isSymbolicLink()).toBe(true)
    expect(await realpath(link)).toBe(await realpath(join(fixture.profile, 'node_modules')))
    const imported: { readonly metadata: { readonly version: string; readonly marker: string } } =
      await import(pathToFileURL(snapshot.entryLocator).href)
    expect(imported.metadata).toEqual({ version: VERSION, marker: 'dep-ok' })
    expect(snapshot.files.some(file => file.path.startsWith('node_modules'))).toBe(false)
    expect(contentHashOf(snapshot.files)).toBe(snapshot.contentHash)
  })

  it('keeps an existing correct link and recreates a removed one', async () => {
    const fixture = await hosts.capture()
    const snapshot = await fixture.snapshots.ensureSnapshot(PACKAGE, VERSION)
    expect((await fixture.snapshots.ensureSnapshot(PACKAGE, VERSION)).contentHash).toBe(snapshot.contentHash)
    const link = join(snapshot.rootDir, 'node_modules')
    await unlink(link)
    expect(await lstat(link).catch(() => undefined)).toBeUndefined()
    await fixture.snapshots.ensureSnapshot(PACKAGE, VERSION)
    expect(await realpath(link)).toBe(await realpath(join(fixture.profile, 'node_modules')))
  })

  it('mirrors a link-installed package dependencies so its entry imports by name', async () => {
    const fixture = await hosts.linkedCapture()
    const snapshot = await fixture.snapshots.ensureSnapshot(PACKAGE, VERSION)
    const link = join(snapshot.rootDir, 'node_modules')
    expect((await lstat(link)).isDirectory()).toBe(true)
    expect((await lstat(join(link, '@test', 'dep'))).isSymbolicLink()).toBe(true)
    const imported: { readonly metadata: { readonly version: string; readonly marker: string } } =
      await import(pathToFileURL(snapshot.entryLocator).href)
    expect(imported.metadata).toEqual({ version: VERSION, marker: 'dep-ok' })
  })

  it('refuses a deployment without a usable profile node_modules', async () => {
    expect(() => profileNodeModulesOf(undefined)).toThrow(/host base URL/u)
    const bare = await hosts.tempRoot('game-snapshot-bare-')
    await expect(ensureModuleRoot(join(bare, 'copy'), pathToFileURL(bare).href, [], bare))
      .rejects.toMatchObject({ code: 'GAME_SNAPSHOT_UNAVAILABLE', details: expect.objectContaining({ reason: 'module-root-unavailable' }) })
  })
})

describe('publishing', () => {
  /** The economy book over the real snapshot store. 建在真实快照存储上的经济簿。 */
  function bookOf(fixture: CaptureFixture, snapshots = fixture.snapshots): PluginEconomyBook {
    return new PluginEconomyBook(fixture.writer, { facts: new StaticPluginFacts([pluginEntry(PACKAGE)]), snapshots })
  }

  it('captures the snapshot before the version row and exposes its hash in views', async () => {
    const fixture = await hosts.capture()
    const book = bookOf(fixture)
    await book.refreshDrafts()
    await book.declareClaim('alice', PACKAGE, 'claim-1', 'mine')
    await book.verifyClaim('operator', PACKAGE, 'verify-1')
    const published = await book.publishVersion('alice', PACKAGE, 'version-1', versionInputOf(PACKAGE, VERSION))
    const snapshot = await fixture.snapshots.ensureSnapshot(PACKAGE, VERSION)
    expect(published.contentHash).toBe(snapshot.contentHash)
    const rows = await fixture.source.manager.getRepository(PluginSnapshotSchema).find()
    expect(rows[0]?.captured_by).toBe('alice')
    await book.publishOffer('alice', PACKAGE, VERSION, 'publish-1', {
      priceVc: 20, trialTokens: 5_000, trialMinutes: 10, upgradeNotes: 'same major free',
    })
    const detail = await book.offerDetail(PACKAGE)
    expect(detail.versions[0]?.contentHash).toBe(snapshot.contentHash)
    const workbench = await book.workbenchOf('alice')
    expect(workbench.versions[0]?.contentHash).toBe(snapshot.contentHash)
  })

  it('fails the publication and writes no version row when capture fails', async () => {
    const fixture = await hosts.capture()
    const book = bookOf(fixture, failingSnapshotPort())
    await book.refreshDrafts()
    await book.declareClaim('alice', PACKAGE, 'claim-1', 'mine')
    await book.verifyClaim('operator', PACKAGE, 'verify-1')
    await expect(book.publishVersion('alice', PACKAGE, 'version-1', versionInputOf(PACKAGE, VERSION)))
      .rejects.toMatchObject({ code: 'GAME_SNAPSHOT_UNAVAILABLE' })
    const versions = await fixture.source.query<{ readonly rows: readonly Record<string, unknown>[] }>('SELECT * FROM game_plugin_version')
    expect(versions.rows).toHaveLength(0)
    const offers = await fixture.source.query<{ readonly rows: readonly Record<string, unknown>[] }>('SELECT * FROM game_plugin_offer')
    expect(offers.rows[0]?.['current_version']).toBe('')
  })
})

describe('snapshot directory', () => {
  /** One configuration with honest defaults. 一份带诚实默认值的配置。 */
  function configOf(over: Partial<CharacterConfig>): CharacterConfig {
    return {
      databaseFile: 'game-character.sqlite', autoSync: true, profileDir: '', operatorToken: '',
      browserSessionAuth: false, kernelDatabaseFile: '', snapshotDir: '', ...over,
    }
  }

  it('defaults next to the database file and absolutizes a relative override', () => {
    const absoluteDatabase = join(tmpdir(), 'game', 'character.sqlite')
    expect(snapshotDirOf(configOf({ databaseFile: absoluteDatabase }))).toBe(join(dirname(absoluteDatabase), 'plugin-snapshots'))
    const relative = snapshotDirOf(configOf({ databaseFile: absoluteDatabase, snapshotDir: 'snaps' }))
    expect(isAbsolute(relative)).toBe(true)
    if (process.env['DSH_HOME'] !== undefined) expect(relative).toBe(join(resolve(process.env['DSH_HOME']), 'snaps'))
  })
})

describe('startup migration', () => {
  it('creates the snapshot table on an old database and refuses any update', async () => {
    const source = hosts.trackSource(new DataSource({
      type: 'sqlite', synchronize: true,
      entities: [...CHARACTER_ENTITIES].filter(schema => schema !== PluginSnapshotSchema),
    }))
    await source.initialize()
    const first = await repairLegacySchema(source)
    expect(first).toContain('create table game_plugin_snapshot')
    const second = await repairLegacySchema(source)
    expect(second).not.toContain('create table game_plugin_snapshot')
    const table = await source.query<{ readonly rows: readonly Record<string, unknown>[] }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'game_plugin_snapshot'",
    )
    expect(table.rows).toHaveLength(1)
    await source.query("INSERT INTO game_plugin_snapshot (offer_name, version, content_hash) VALUES ('p', '1', 'h')")
    await expect(source.query("UPDATE game_plugin_snapshot SET content_hash = 'x' WHERE offer_name = 'p'"))
      .rejects.toThrow(/append-only/u)
  })
})
