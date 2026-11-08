/**
 * Author binding, draft projection and storefront tests: an installed plugin becomes a
 * draft only after an operator verifies somebody's explicit claim, a manifest's author
 * text and the installer never count as identity, host base packages never become goods,
 * publish validates price/trial/upgrade/version and stays draft on failure, versions are
 * append-only, and two connections racing for one claim end with exactly one claim.
 *
 * 作者绑定、草稿投影与商店测试：已安装插件只有在 operator 认证了某人的显式声明后才成为草稿；包清单的 author 文本
 * 与安装者从不算身份；宿主基础包永不成为商品；发布校验价格/试用/升级/版本，失败留在草稿；版本只追加；
 * 两个连接争抢同一声明时恰好一条声明。
 *
 * @module @veren/game-character/tests/plugin-economy
 */

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DataSource } from '@veren/orm'
import '../../../packages/orm/src/driver/sqlite.ts'
import { AuthorClaimSchema, CHARACTER_ENTITIES, PluginOfferSchema } from '../src/entities.ts'
import { bootPlugin, openPluginFixture, pluginEntry, publishPlugin, versionInputOf, type PluginFixture } from './plugin-fixture.ts'

const PACKAGE = '@acme/pdf-pack'
const fixtures: PluginFixture[] = []
const directories: string[] = []

afterEach(async () => {
  for (const fixture of fixtures.splice(0)) await fixture.dispose()
  for (const directory of directories.splice(0)) await rm(directory, { recursive: true, force: true })
})

/** Boot one fixture carrying the standard publishable package. 启动一个带标准可发布包的夹具。 */
async function boot(): Promise<PluginFixture> {
  const fixture = await bootPlugin([pluginEntry(PACKAGE)])
  fixtures.push(fixture)
  return fixture
}

/** Read the offer row of the standard package. 读标准包的商品行。 */
async function offerRow(fixture: PluginFixture) {
  return await fixture.source.manager.getRepository(PluginOfferSchema).findOneBy({ name: PACKAGE })
}

describe('author binding', () => {
  it('keeps a plugin without an author claim at pending-owner and out of the public store', async () => {
    const fixture = await boot()
    const report = await fixture.book.refreshDrafts()
    expect(report.observed).toBe(1)
    expect(report.draftsCreated).toBe(1)
    expect(report.pendingOwner).toEqual([PACKAGE])
    expect((await offerRow(fixture))?.status).toBe('pending-owner')
    expect(await fixture.book.publicOffers()).toHaveLength(0)
    await expect(fixture.book.offerDetail(PACKAGE)).rejects.toMatchObject({ code: 'GAME_NOT_FOUND' })
  })

  it('never turns a host base tool package into a good', async () => {
    const fixture = await bootPlugin([pluginEntry('@deepseek-ai/dsh-tool-fs')])
    fixtures.push(fixture)
    const report = await fixture.book.refreshDrafts()
    expect(report.skippedBase).toEqual(['@deepseek-ai/dsh-tool-fs'])
    expect(report.draftsCreated).toBe(0)
    const rows = await fixture.source.manager.getRepository(PluginOfferSchema).find()
    expect(rows).toHaveLength(0)
  })

  it('keeps a declared claim pending until the operator verifies it, then promotes the offer to draft only', async () => {
    const fixture = await boot()
    await fixture.book.refreshDrafts()
    const pending = await fixture.book.declareClaim('alice', PACKAGE, 'claim-1', 'I maintain this package')
    expect(pending.status).toBe('pending')
    await fixture.book.refreshDrafts()
    expect((await offerRow(fixture))?.status).toBe('pending-owner')
    const verified = await fixture.book.verifyClaim('operator', PACKAGE, 'verify-1')
    expect(verified.claim.status).toBe('verified')
    expect(verified.offerStatus).toBe('draft')
    expect(await fixture.book.publicOffers()).toHaveLength(0)
  })

  it('never makes the installer the author and never reads identity from manifest text', async () => {
    const fixture = await bootPlugin([pluginEntry(PACKAGE, {
      description: `${PACKAGE} by Bob, install ref @acme/pdf-pack`,
    })])
    fixtures.push(fixture)
    await fixture.book.refreshDrafts()
    expect((await offerRow(fixture))?.author_person).toBe('')
    const claim = await fixture.book.declareClaim('bob', PACKAGE, 'claim-bob', 'declared by the installer')
    await fixture.book.verifyClaim('operator', PACKAGE, 'verify-bob')
    expect(claim.status).toBe('pending')
    expect((await offerRow(fixture))?.author_person).toBe('bob')
    expect((await offerRow(fixture))?.status).toBe('draft')
  })

  it('refuses a second person claiming a package whose author is already verified', async () => {
    const fixture = await boot()
    await publishPlugin(fixture, PACKAGE, 'alice')
    await expect(fixture.book.declareClaim('bob', PACKAGE, 'claim-bob', 'mine now'))
      .rejects.toMatchObject({ code: 'GAME_CONFLICT' })
  })

  it('enforces one claim per package across two connections', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'game-plugin-race-'))
    directories.push(directory)
    const filename = join(directory, 'plugin.sqlite')
    const sourceA = new DataSource({ type: 'sqlite', filename, entities: [...CHARACTER_ENTITIES], synchronize: true })
    await sourceA.initialize()
    const sourceB = new DataSource({ type: 'sqlite', filename, entities: [...CHARACTER_ENTITIES], synchronize: false })
    await sourceB.initialize()
    for (const source of [sourceA, sourceB]) {
      await source.query('PRAGMA journal_mode = WAL')
      await source.query('PRAGMA busy_timeout = 5000')
    }
    const fixtureA = await openPluginFixture([pluginEntry(PACKAGE)], sourceA)
    const fixtureB = await openPluginFixture([pluginEntry(PACKAGE)], sourceB)
    try {
      await fixtureA.book.refreshDrafts()
      const results = await Promise.allSettled([
        fixtureA.book.declareClaim('alice', PACKAGE, 'claim-a', 'mine'),
        fixtureB.book.declareClaim('bob', PACKAGE, 'claim-b', 'mine'),
      ])
      expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
      const claims = await sourceA.manager.getRepository(AuthorClaimSchema).find()
      expect(claims).toHaveLength(1)
    } finally {
      await fixtureA.dispose()
      await fixtureB.dispose()
    }
  })
})

describe('publish and versions', () => {
  it('refuses to go public on a bad price, trial, upgrade policy or missing version and stays draft', async () => {
    const fixture = await boot()
    await fixture.book.refreshDrafts()
    await fixture.book.declareClaim('alice', PACKAGE, 'claim-1', 'mine')
    await fixture.book.verifyClaim('operator', PACKAGE, 'verify-1')
    await fixture.book.publishVersion('alice', PACKAGE, 'v-1', versionInputOf(PACKAGE, '1.0.0'))
    const badPolicies = [
      { priceVc: 0, trialTokens: 5_000, trialMinutes: 10, upgradeNotes: 'free same major' },
      { priceVc: 20, trialTokens: 0, trialMinutes: 10, upgradeNotes: 'free same major' },
      { priceVc: 20, trialTokens: 5_000, trialMinutes: 0, upgradeNotes: 'free same major' },
      { priceVc: 20, trialTokens: 5_000, trialMinutes: 10, upgradeNotes: '' },
    ]
    for (const [index, policy] of badPolicies.entries()) {
      await expect(fixture.book.publishOffer('alice', PACKAGE, '1.0.0', `publish-bad-${String(index)}`, policy))
        .rejects.toMatchObject({ code: 'GAME_RULE_REFUSED' })
      expect((await offerRow(fixture))?.status).toBe('draft')
    }
    await expect(fixture.book.publishOffer('alice', PACKAGE, '9.9.9', 'publish-missing-version', {
      priceVc: 20, trialTokens: 5_000, trialMinutes: 10, upgradeNotes: 'free same major',
    })).rejects.toMatchObject({ code: 'GAME_RULE_REFUSED' })
    expect((await offerRow(fixture))?.status).toBe('draft')
  })

  it('publishes a validated offer with its policy and makes it the only public good', async () => {
    const fixture = await boot()
    await publishPlugin(fixture, PACKAGE, 'alice', { price: 30 })
    const row = await offerRow(fixture)
    expect(row?.status).toBe('public')
    expect(row?.current_version).toBe('1.0.0')
    expect(Number(row?.price_vc)).toBe(30)
    const store = await fixture.book.publicOffers()
    expect(store.map(card => card.name)).toEqual([PACKAGE])
    expect(store[0]?.trialTokens).toBe(5_000)
    const detail = await fixture.book.offerDetail(PACKAGE)
    expect(detail.versions.map(version => version.version)).toEqual(['1.0.0'])
    expect(detail.passingTests).toBe(0)
  })

  it('refuses versions and the offer itself to everyone but the verified author', async () => {
    const fixture = await boot()
    await fixture.book.refreshDrafts()
    await expect(fixture.book.publishVersion('bob', PACKAGE, 'v-bob', versionInputOf(PACKAGE, '1.0.0')))
      .rejects.toMatchObject({ code: 'GAME_NOT_OWNER' })
    await fixture.book.declareClaim('alice', PACKAGE, 'claim-1', 'mine')
    await fixture.book.verifyClaim('operator', PACKAGE, 'verify-1')
    await fixture.book.publishVersion('alice', PACKAGE, 'v-1', versionInputOf(PACKAGE, '1.0.0'))
    await expect(fixture.book.publishOffer('bob', PACKAGE, '1.0.0', 'publish-bob', {
      priceVc: 10, trialTokens: 1_000, trialMinutes: 5, upgradeNotes: 'same major free',
    })).rejects.toMatchObject({ code: 'GAME_NOT_OWNER' })
  })

  it('keeps versions append-only and refuses a duplicate version', async () => {
    const fixture = await boot()
    await publishPlugin(fixture, PACKAGE, 'alice')
    await fixture.book.publishVersion('alice', PACKAGE, 'v-2', versionInputOf(PACKAGE, '1.1.0'))
    await expect(fixture.book.publishVersion('alice', PACKAGE, 'v-1-again', versionInputOf(PACKAGE, '1.0.0')))
      .rejects.toMatchObject({ code: 'GAME_CONFLICT' })
    const detail = await fixture.book.offerDetail(PACKAGE)
    expect(detail.versions.map(version => version.version).sort()).toEqual(['1.0.0', '1.1.0'])
  })

  it('lists drafts for their author and the operator but not for strangers', async () => {
    const fixture = await boot()
    await fixture.book.refreshDrafts()
    await fixture.book.declareClaim('alice', PACKAGE, 'claim-1', 'mine')
    await fixture.book.verifyClaim('operator', PACKAGE, 'verify-1')
    const asAlice = await fixture.book.draftsFor({ personId: 'alice', canActForAny: false })
    expect(asAlice.map(card => card.name)).toEqual([PACKAGE])
    expect(await fixture.book.draftsFor({ personId: 'bob', canActForAny: false })).toHaveLength(0)
    expect((await fixture.book.draftsFor({ personId: 'operator', canActForAny: true })).map(card => card.name)).toEqual([PACKAGE])
  })

  it('advances the storefront version only to a higher published version', async () => {
    const fixture = await boot()
    await publishPlugin(fixture, PACKAGE, 'alice')
    expect((await offerRow(fixture))?.current_version).toBe('1.0.0')
    await fixture.book.publishVersion('alice', PACKAGE, 'v-1-1', versionInputOf(PACKAGE, '1.1.0'))
    expect((await offerRow(fixture))?.current_version).toBe('1.1.0')
    await expect(fixture.book.publishVersion('alice', PACKAGE, 'v-1-1-again', versionInputOf(PACKAGE, '1.1.0')))
      .rejects.toMatchObject({ code: 'GAME_CONFLICT' })
    expect((await offerRow(fixture))?.current_version).toBe('1.1.0')
    await fixture.book.publishVersion('alice', PACKAGE, 'v-1-0-5', versionInputOf(PACKAGE, '1.0.5'))
    expect((await offerRow(fixture))?.current_version).toBe('1.1.0')
  })


  it('delists a public offer idempotently and stops it appearing in the store', async () => {
    const fixture = await boot()
    await publishPlugin(fixture, PACKAGE, 'alice')
    const delisted = await fixture.book.delistOffer('alice', PACKAGE, 'delist-1')
    expect(delisted.status).toBe('delisted')
    expect(await fixture.book.publicOffers()).toHaveLength(0)
    expect((await fixture.book.delistOffer('alice', PACKAGE, 'delist-2')).status).toBe('delisted')
    await expect(fixture.book.offerDetail(PACKAGE)).rejects.toMatchObject({ code: 'GAME_NOT_FOUND' })
  })
})
