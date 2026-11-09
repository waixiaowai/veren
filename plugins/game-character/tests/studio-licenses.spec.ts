/**
 * Studio licence sharing, end to end on the public commands the routes call: a member
 * shares an exact version they own, every current member sees it with its provenance,
 * and revoking or leaving removes it from new runs while the history row stays. Sharing
 * is idempotent per combination, a revoked combination refuses a silent rebirth, and the
 * audit journal records one row per accepted request.
 *
 * 工作室授权共享，走路由调用的同一批公开命令：成员共享自己拥有的精确版本，每位在岗成员都能看到它及其来源；
 * 撤销或离开后它从新运行中消失，而历史行保留。共享按组合幂等，已撤销组合拒绝悄悄复活，审计日志每次被接受的
 * 请求一行。
 *
 * @module @veren/game-character/tests/studio-licenses
 */

import { describe, expect, it } from 'vitest'
import { DEFAULT_SQLITE_PRAGMAS } from '@veren/orm/driver/sqlite'
import '@veren/orm/driver/sqlite'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DataSource } from '@veren/orm'
import { CHARACTER_ENTITIES, PluginLicenseSchema, StudioLicenseSchema } from '../src/entities.ts'
import { ROUTES } from '../src/routes.ts'
import { repairLegacySchema } from '../src/schema-migration.ts'
import { bootPlugin, pluginEntry, publishPlugin, type PluginFixture } from './plugin-fixture.ts'
import { StudioBook } from '../src/studio.ts'
import { AtomicWriter } from '../src/tx.ts'
import { GameWallet } from '../src/wallet.ts'
import {
  revokeStudioLicense, shareStudioLicense, studioLicensesOf, type StudioLicenseDeps,
} from '../src/studio-licenses.ts'
import { leaveStudio, removeStudioMember } from '../src/studio-membership.ts'

/** One booted studio-licence case. 一个已启动的工作室授权用例环境。 */
interface Harness {
  readonly fixture: PluginFixture
  readonly studios: StudioBook
  readonly studioId: string
  readonly deps: StudioLicenseDeps
}

/** Boot one published plugin, three characters, one studio with a member. 启动一个已发布插件、三个角色、一个带成员的工作室。 */
async function harness(): Promise<Harness> {
  const fixture = await bootPlugin([pluginEntry('demo/plugin')])
  await publishPlugin(fixture, 'demo/plugin', 'author')
  for (const person of ['owner', 'member', 'outsider']) await fixture.createCharacter(person)
  await fixture.fund('owner', 100)
  await fixture.fund('member', 100)
  await fixture.book.purchase('owner', 'demo/plugin', '1.0.0', 'buy:owner')
  const studios = new StudioBook(fixture.source, fixture.wallet)
  const studio = await studios.createStudio('owner', 'Builders', 'studio:1')
  await studios.addMember(studio.studio.id, 'owner', 'member', 'member')
  return { fixture, studios, studioId: studio.studio.id, deps: { writer: fixture.writer } }
}

/** Count the audit journal rows of one kind. 统计某一类审计日志行数。 */
async function journalRows(harness: Harness, kind: string): Promise<number> {
  const result = await harness.fixture.source.query('SELECT id FROM game_write_journal WHERE kind = ?', [kind])
  return result.rows.length
}

/** One writer over one independent connection. 一个建在独立连接上的写入器。 */
function raceWriter(source: DataSource): AtomicWriter {
  return new AtomicWriter(source, new GameWallet(source))
}

/** The shared licence keys one person's runs see. 某人的运行看到的共享授权键. */
async function sharedKeys(harness: Harness, personId: string): Promise<readonly string[]> {
  const licenses = await harness.fixture.book.licensesOf(personId)
  return licenses.filter(license => license.sharedFrom !== undefined).map(license => `${license.offerName}@${license.version}`)
}

describe('studio licence sharing', () => {
  it('shares one owned exact version idempotently and lists it as a member grant', async () => {
    const h = await harness()
    const first = await shareStudioLicense(h.deps, 'owner', h.studioId, 'demo/plugin', '1.0.0', 'share:1')
    const sameRequest = await shareStudioLicense(h.deps, 'owner', h.studioId, 'demo/plugin', '1.0.0', 'share:1')
    const otherRequest = await shareStudioLicense(h.deps, 'owner', h.studioId, 'demo/plugin', '1.0.0', 'share:2')
    expect(sameRequest.id).toBe(first.id)
    expect(otherRequest.id).toBe(first.id)
    expect(first.status).toBe('active')
    expect(await studioLicensesOf(h.deps, h.studioId)).toHaveLength(1)
    expect(await journalRows(h, 'studio-license-share')).toBe(2)
  })

  it('refuses a share by somebody who owns no such version or does not belong', async () => {
    const h = await harness()
    await expect(shareStudioLicense(h.deps, 'member', h.studioId, 'demo/plugin', '1.0.0', 'share:no-license'))
      .rejects.toMatchObject({ code: 'GAME_NOT_OWNER' })
    await h.fixture.fund('outsider', 100)
    await h.fixture.book.purchase('outsider', 'demo/plugin', '1.0.0', 'buy:outsider')
    await expect(shareStudioLicense(h.deps, 'outsider', h.studioId, 'demo/plugin', '1.0.0', 'share:not-member'))
      .rejects.toMatchObject({ code: 'GAME_FORBIDDEN' })
  })

  it('refuses to re-share a revoked combination with a conflict instead of reviving it', async () => {
    const h = await harness()
    const grant = await shareStudioLicense(h.deps, 'owner', h.studioId, 'demo/plugin', '1.0.0', 'share:1')
    await revokeStudioLicense(h.deps, 'owner', h.studioId, grant.id, 'revoke:1')
    await expect(shareStudioLicense(h.deps, 'owner', h.studioId, 'demo/plugin', '1.0.0', 'share:again'))
      .rejects.toMatchObject({ code: 'GAME_CONFLICT', details: { grantId: grant.id } })
    expect((await studioLicensesOf(h.deps, h.studioId))[0]?.status).toBe('revoked')
  })

  it('revokes only as the grant owner or the studio owner, and only flips the status', async () => {
    const h = await harness()
    await h.fixture.book.purchase('member', 'demo/plugin', '1.0.0', 'buy:member')
    const byMember = await shareStudioLicense(h.deps, 'member', h.studioId, 'demo/plugin', '1.0.0', 'share:member')
    await expect(revokeStudioLicense(h.deps, 'outsider', h.studioId, byMember.id, 'revoke:outsider'))
      .rejects.toMatchObject({ code: 'GAME_NOT_OWNER' })
    const revoked = await revokeStudioLicense(h.deps, 'owner', h.studioId, byMember.id, 'revoke:owner')
    expect(revoked.status).toBe('revoked')
    expect(revoked.createTime).toBe(byMember.createTime)
    expect(revoked.sourceLicenseId).toBe(byMember.sourceLicenseId)
    const again = await revokeStudioLicense(h.deps, 'owner', h.studioId, byMember.id, 'revoke:owner')
    expect(again.status).toBe('revoked')
    expect(await journalRows(h, 'studio-license-revoke')).toBe(1)
  })
})

describe('shared licences reach members and leave with them', () => {
  it('appends active shared versions with provenance and drops them on revoke, keeping history', async () => {
    const h = await harness()
    const grant = await shareStudioLicense(h.deps, 'owner', h.studioId, 'demo/plugin', '1.0.0', 'share:1')
    const licenses = await h.fixture.book.licensesOf('member')
    const shared = licenses.find(license => license.sharedFrom !== undefined)
    expect(shared?.offerName).toBe('demo/plugin')
    expect(shared?.sharedFrom).toEqual({ studioId: h.studioId, grantId: grant.id, sourceLicenseId: shared?.licenseId })
    const history = [...licenses]
    await revokeStudioLicense(h.deps, 'owner', h.studioId, grant.id, 'revoke:1')
    expect(await sharedKeys(h, 'member')).toEqual([])
    expect(history).toHaveLength(1)
    expect(history[0]?.sharedFrom?.grantId).toBe(grant.id)
  })

  it('drops shared versions when a member leaves and restores them after rejoining', async () => {
    const h = await harness()
    await shareStudioLicense(h.deps, 'owner', h.studioId, 'demo/plugin', '1.0.0', 'share:1')
    expect(await sharedKeys(h, 'member')).toEqual(['demo/plugin@1.0.0'])
    const left = await leaveStudio(h.deps, h.studioId, 'member', 'leave:1')
    expect(left.left).toBe(true)
    expect(await sharedKeys(h, 'member')).toEqual([])
    expect((await leaveStudio(h.deps, h.studioId, 'member', 'leave:2')).left).toBe(false)
    await h.studios.addMember(h.studioId, 'owner', 'member', 'member')
    expect(await sharedKeys(h, 'member')).toEqual(['demo/plugin@1.0.0'])
  })

  it('lets the owner remove a member idempotently and keeps the owner from leaving', async () => {
    const h = await harness()
    await shareStudioLicense(h.deps, 'owner', h.studioId, 'demo/plugin', '1.0.0', 'share:1')
    await expect(removeStudioMember(h.deps, h.studioId, 'member', 'owner', 'remove:1'))
      .rejects.toMatchObject({ code: 'GAME_FORBIDDEN' })
    expect((await removeStudioMember(h.deps, h.studioId, 'owner', 'member', 'remove:1')).removed).toBe(true)
    expect((await removeStudioMember(h.deps, h.studioId, 'owner', 'member', 'remove:2')).removed).toBe(false)
    expect(await sharedKeys(h, 'member')).toEqual([])
    await expect(leaveStudio(h.deps, h.studioId, 'owner', 'leave:owner')).rejects.toMatchObject({ code: 'GAME_CONFLICT' })
  })
})

describe('studio licence table and routes', () => {
  it('exposes the five licence and membership routes', () => {
    const live = new Set(ROUTES.map(route => `${route.method} ${route.pattern}`))
    for (const route of [
      'GET /studios/:id/licenses', 'POST /studios/:id/licenses', 'POST /studios/:id/licenses/:grantId/revoke',
      'POST /studios/:id/leave', 'POST /studios/:id/members/:personId/remove',
    ]) expect(live.has(route), route).toBe(true)
  })

  it('lets members read the list and refuses an outsider on the route', async () => {
    const h = await harness()
    await shareStudioLicense(h.deps, 'owner', h.studioId, 'demo/plugin', '1.0.0', 'share:1')
    const route = ROUTES.find(candidate => candidate.method === 'GET' && candidate.pattern === '/studios/:id/licenses')
    if (route === undefined) throw new Error('the GET /studios/:id/licenses route is missing')
    const service = { writer: h.fixture.writer, studios: h.studios } as unknown as Parameters<typeof route.handle>[0]
    const read = (personId: string, canActForAny: boolean) => route.handle(service, {
      method: 'GET', params: { id: h.studioId }, body: undefined, query: new URLSearchParams(),
      principal: { source: canActForAny ? 'operator' : 'browser', personId, canActForAny },
    })
    await expect(read('outsider', false)).rejects.toMatchObject({ code: 'GAME_NOT_OWNER' })
    expect(await read('member', false)).toHaveLength(1)
    expect(await read('operator', true)).toHaveLength(1)
  })

  it('creates the licence table when a database predates sharing', async () => {
    const source = new DataSource({ type: 'sqlite', entities: [...CHARACTER_ENTITIES], synchronize: true })
    await source.initialize()
    try {
      await source.query('DROP TABLE game_studio_license')
      await repairLegacySchema(source)
      const rows = await source.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'game_studio_license'")
      expect(rows.rows).toHaveLength(1)
      const created = await repairLegacySchema(source)
      expect(created.length).toBeGreaterThan(0)
    } finally {
      await source.destroy()
    }
  })

  it('shares one row when two independent connections race the same combination', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'game-studio-license-race-'))
    const filename = join(dir, 'license.sqlite')
    const sourceA = new DataSource({ type: 'sqlite', filename, entities: [...CHARACTER_ENTITIES], synchronize: true, sqlitePragmas: DEFAULT_SQLITE_PRAGMAS })
    await sourceA.initialize()
    const sourceB = new DataSource({ type: 'sqlite', filename, entities: [...CHARACTER_ENTITIES], synchronize: false, sqlitePragmas: DEFAULT_SQLITE_PRAGMAS })
    await sourceB.initialize()
    try {
      await sourceA.manager.getRepository(PluginLicenseSchema).insert({
        id: 'license_owner_demo', person_id: 'owner', offer_name: 'demo/plugin', version: '1.0.0',
        order_id: '', scope_json: '{"tools":[],"skills":[]}', create_time: 1,
      })
      const studio = await new StudioBook(sourceA, new GameWallet(sourceA)).createStudio('owner', 'Builders', 'studio:race')
      const race = await Promise.allSettled([
        shareStudioLicense({ writer: raceWriter(sourceA) }, 'owner', studio.studio.id, 'demo/plugin', '1.0.0', 'race:a'),
        shareStudioLicense({ writer: raceWriter(sourceB) }, 'owner', studio.studio.id, 'demo/plugin', '1.0.0', 'race:b'),
      ])
      const fulfilled = race.filter(result => result.status === 'fulfilled')
      expect(fulfilled.length).toBeGreaterThanOrEqual(1)
      const rows = await sourceA.manager.getRepository(StudioLicenseSchema).findBy({ studio_id: studio.studio.id })
      expect(rows).toHaveLength(1)
    } finally {
      await sourceA.destroy()
      await sourceB.destroy()
      await rm(dir, { recursive: true, force: true })
    }
  })
})
