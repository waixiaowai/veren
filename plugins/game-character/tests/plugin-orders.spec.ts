/**
 * Order, license and upgrade tests: one purchase snapshots the order, moves the buyer's VC
 * through the plugin revenue account, pays the verified author and grants one exact version
 * in one transaction. Replayed request ids and second requests for an owned version never
 * charge twice; insufficient funds writes nothing; free same-major upgrades keep the old
 * license; a paid major upgrade goes through an order; a delisted offer stops new sales but
 * never revokes a bought license; two connections racing for the same license end with one.
 *
 * 订单、授权与升级测试：一次购买在同一事务内快照订单、经插件收入账户移动买方 VC、支付已认证作者并授予一个精确
 * 版本。重放的请求 id 与对已拥有版本的第二个请求绝不二次扣费；余额不足不写任何东西；同 major 免费升级保留旧
 * 授权；付费 major 升级走订单；下架停止新销售但绝不撤销已购授权；两个连接争抢同一授权只留一条。
 *
 * @module @veren/game-character/tests/plugin-orders
 */

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DataSource } from '@veren/orm'
import '../../../packages/orm/src/driver/sqlite.ts'
import { CHARACTER_ENTITIES, PluginLicenseSchema, PluginOrderSchema } from '../src/entities.ts'
import { PLUGIN_REVENUE_ACCOUNT } from '../src/plugin-orders.ts'
import { PendingMigration } from '../src/plugin-migration.ts'
import { bootPlugin, openPluginFixture, pluginEntry, publishPlugin, versionInputOf, type PluginFixture } from './plugin-fixture.ts'

const PACKAGE = '@acme/pdf-pack'
const fixtures: PluginFixture[] = []
const directories: string[] = []

afterEach(async () => {
  for (const fixture of fixtures.splice(0)) await fixture.dispose()
  for (const directory of directories.splice(0)) await rm(directory, { recursive: true, force: true })
})

/** Boot one fixture whose package is already published and whose buyer is funded. 启动一个包已发布、买家已注资的夹具。 */
async function sold(): Promise<PluginFixture> {
  const fixture = await bootPlugin([pluginEntry(PACKAGE)])
  fixtures.push(fixture)
  await fixture.createCharacter('alice')
  await fixture.createCharacter('bob')
  await fixture.fund('bob', 100)
  await publishPlugin(fixture, PACKAGE, 'alice', { price: 20 })
  return fixture
}

/** Read every order row. 读全部订单行。 */
async function orders(fixture: PluginFixture) {
  return await fixture.source.manager.getRepository(PluginOrderSchema).find()
}

/** Read every license row. 读全部授权行。 */
async function licenses(fixture: PluginFixture) {
  return await fixture.source.manager.getRepository(PluginLicenseSchema).find()
}

describe('orders and licenses', () => {
  it('charges the buyer once, pays the author through the plugin account and grants one license', async () => {
    const fixture = await sold()
    const bought = await fixture.book.purchase('bob', PACKAGE, '1.0.0', 'order-1')
    expect(bought.alreadyOwned).toBe(false)
    expect(bought.order.priceVc).toBe(20)
    expect(bought.order.authorPerson).toBe('alice')
    expect(await fixture.wallet.balanceOf('bob')).toMatchObject({ available: 80 })
    expect(await fixture.wallet.balanceOf('alice')).toMatchObject({ available: 20 })
    expect(await fixture.wallet.balanceOf(PLUGIN_REVENUE_ACCOUNT)).toMatchObject({ available: 0 })
    expect(await licenses(fixture)).toHaveLength(1)
    expect(await orders(fixture)).toHaveLength(1)
    const audit = await fixture.wallet.history('alice')
    expect(audit.some(entry => entry.businessKey.endsWith(':income'))).toBe(true)
  })

  it('replays the same request id without charging or paying twice', async () => {
    const fixture = await sold()
    const first = await fixture.book.purchase('bob', PACKAGE, '1.0.0', 'order-1')
    const replay = await fixture.book.purchase('bob', PACKAGE, '1.0.0', 'order-1')
    expect(replay.order.id).toBe(first.order.id)
    expect(replay.license.licenseId).toBe(first.license.licenseId)
    expect(await fixture.wallet.balanceOf('bob')).toMatchObject({ available: 80 })
    expect(await fixture.wallet.balanceOf('alice')).toMatchObject({ available: 20 })
    expect(await licenses(fixture)).toHaveLength(1)
    expect(await orders(fixture)).toHaveLength(1)
  })

  it('returns the existing license for a second request of an owned version without charging', async () => {
    const fixture = await sold()
    await fixture.book.purchase('bob', PACKAGE, '1.0.0', 'order-1')
    const second = await fixture.book.purchase('bob', PACKAGE, '1.0.0', 'order-2')
    expect(second.alreadyOwned).toBe(true)
    expect(await fixture.wallet.balanceOf('bob')).toMatchObject({ available: 80 })
    expect(await fixture.wallet.balanceOf('alice')).toMatchObject({ available: 20 })
    expect(await licenses(fixture)).toHaveLength(1)
    expect(await orders(fixture)).toHaveLength(1)
  })

  it('refuses a purchase without enough VC and writes no order or license', async () => {
    const fixture = await sold()
    await fixture.createCharacter('carol')
    await expect(fixture.book.purchase('carol', PACKAGE, '1.0.0', 'order-poor'))
      .rejects.toMatchObject({ code: 'GAME_INSUFFICIENT_FUNDS' })
    expect(await orders(fixture)).toHaveLength(0)
    expect(await licenses(fixture)).toHaveLength(0)
    expect(await fixture.wallet.balanceOf('carol')).toMatchObject({ available: 0 })
    expect(await fixture.wallet.balanceOf('bob')).toMatchObject({ available: 100 })
  })

  it('refuses a version the offer never published', async () => {
    const fixture = await sold()
    await expect(fixture.book.purchase('bob', PACKAGE, '9.9.9', 'order-missing-version'))
      .rejects.toMatchObject({ code: 'GAME_NOT_FOUND' })
  })

  it('grants a free same-major upgrade and keeps the old license', async () => {
    const fixture = await sold()
    await fixture.book.purchase('bob', PACKAGE, '1.0.0', 'order-1')
    await fixture.book.publishVersion('alice', PACKAGE, 'v-1-1', versionInputOf(PACKAGE, '1.1.0'))
    const upgraded = await fixture.book.upgrade('bob', PACKAGE, '1.1.0', 'upgrade-1')
    expect(upgraded.paid).toBe(false)
    expect(upgraded.license.version).toBe('1.1.0')
    expect(await fixture.wallet.balanceOf('bob')).toMatchObject({ available: 80 })
    const owned = await fixture.book.licensesOf('bob')
    expect(owned.map(license => license.version).sort()).toEqual(['1.0.0', '1.1.0'])
  })

  it('charges a new-major upgrade through an order and still keeps the old license', async () => {
    const fixture = await sold()
    await fixture.book.purchase('bob', PACKAGE, '1.0.0', 'order-1')
    await fixture.book.publishVersion('alice', PACKAGE, 'v-2', versionInputOf(PACKAGE, '2.0.0'))
    const upgraded = await fixture.book.upgrade('bob', PACKAGE, '2.0.0', 'upgrade-major')
    expect(upgraded.paid).toBe(true)
    expect(await fixture.wallet.balanceOf('bob')).toMatchObject({ available: 60 })
    expect(await fixture.wallet.balanceOf('alice')).toMatchObject({ available: 40 })
    const owned = await fixture.book.licensesOf('bob')
    expect(owned.map(license => license.version).sort()).toEqual(['1.0.0', '2.0.0'])
  })

  it('stops new sales after a delist but keeps the bought license readable', async () => {
    const fixture = await sold()
    await fixture.book.purchase('bob', PACKAGE, '1.0.0', 'order-1')
    await fixture.book.delistOffer('alice', PACKAGE, 'delist-1')
    await expect(fixture.book.purchase('bob', PACKAGE, '1.0.0', 'order-2'))
      .rejects.toMatchObject({ code: 'GAME_CONFLICT' })
    const owned = await fixture.book.licensesOf('bob')
    expect(owned.map(license => license.version)).toEqual(['1.0.0'])
  })

  it('grants exactly one license when two connections race for the same version', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'game-plugin-orders-'))
    directories.push(directory)
    const filename = join(directory, 'orders.sqlite')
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
      await fixtureA.createCharacter('alice')
      await fixtureA.createCharacter('bob')
      await fixtureA.fund('bob', 100)
      await publishPlugin(fixtureA, PACKAGE, 'alice', { price: 20 })
      const results = await Promise.allSettled([
        fixtureA.book.purchase('bob', PACKAGE, '1.0.0', 'race-a'),
        fixtureB.book.purchase('bob', PACKAGE, '1.0.0', 'race-b'),
      ])
      expect(results.some(result => result.status === 'fulfilled')).toBe(true)
      expect(await licenses(fixtureA)).toHaveLength(1)
      expect(await fixtureA.wallet.balanceOf('bob')).toMatchObject({ available: 80 })
      expect(await fixtureA.wallet.balanceOf('alice')).toMatchObject({ available: 20 })
    } finally {
      await fixtureA.dispose()
      await fixtureB.dispose()
    }
  })
})
