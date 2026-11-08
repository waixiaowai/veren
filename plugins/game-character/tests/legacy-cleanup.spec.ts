/**
 * B2 cleanup tests: open legacy listings are cancelled exactly once with their stock returned to
 * the seller; non-open listings stay untouched; old learned skills are copied into `game_skill`
 * once and an existing new row is never overwritten; and the license-migration dry run writes
 * nothing while reporting the same plan a real run executes.
 *
 * B2 清理测试：开放旧挂单恰好取消一次且库存退回卖方；非开放挂单不被触碰；旧已学技能只复制一次且新表已有行
 * 绝不覆盖；授权迁移试运行不写任何东西，且报告与真实执行一致的计划。
 *
 * @module @veren/game-character/tests/legacy-cleanup
 */

import { describe, expect, it } from 'vitest'
import { DataSource } from '@veren/orm'
import '../../../packages/orm/src/driver/sqlite.ts'
import {
  CHARACTER_ENTITIES, InventorySchema, ListingSchema, PluginLicenseSchema, PluginOfferSchema, PluginSkillSchema,
  PluginVersionSchema, SkillSchema,
} from '../src/entities.ts'
import { backfillLegacySkills, closeLegacyMarket, planOfferCurrentVersions, repairOfferCurrentVersions } from '../src/legacy-cleanup.ts'
import { migrateLegacyLicenses, planLegacyLicenseMigration, type LegacyLicenseMapping } from '../src/plugin-migration.ts'
import { AtomicWriter } from '../src/tx.ts'
import { GameWallet } from '../src/wallet.ts'

/** One fresh in-memory store over the real character entities. 一个带真实角色实体的全新内存库。 */
async function boot(): Promise<{ source: DataSource; writer: AtomicWriter; dispose(): Promise<void> }> {
  const source = new DataSource({ type: 'sqlite', entities: [...CHARACTER_ENTITIES], synchronize: true })
  await source.initialize()
  const writer = new AtomicWriter(source, new GameWallet(source))
  return { source, writer, dispose: async () => { await source.destroy() } }
}

/** Seed one legacy listing. 写入一条旧挂单。 */
async function seedListing(
  source: DataSource, id: string, seller: string, status: string, quantity = 2, itemKey = 'wood',
): Promise<void> {
  await source.manager.getRepository(ListingSchema).save({
    id, seller, item_key: itemKey, quantity, price_vc: 10, status, buyer: '', create_time: 1, update_time: 1,
  })
}

/** Read one inventory amount. 读一个库存数量。 */
async function stockOf(source: DataSource, personId: string, itemKey: string): Promise<number> {
  const row = await source.manager.getRepository(InventorySchema).findOneBy({ person_id: personId, item_key: itemKey })
  return row === undefined ? 0 : Number(row.amount)
}

describe('legacy market close', () => {
  it('cancels every open listing, returns its stock and stays idempotent', async () => {
    const booted = await boot()
    try {
      await seedListing(booted.source, 'listing-a', 'seller-a', 'open', 2, 'wood')
      await seedListing(booted.source, 'listing-b', 'seller-b', 'open', 3, 'paper')
      const first = await closeLegacyMarket(booted.writer)
      expect(first.closed.map(entry => entry.listingId).sort()).toEqual(['listing-a', 'listing-b'])
      expect(await stockOf(booted.source, 'seller-a', 'wood')).toBe(2)
      expect(await stockOf(booted.source, 'seller-b', 'paper')).toBe(3)
      const again = await closeLegacyMarket(booted.writer)
      expect(again.closed).toEqual([])
      expect(await stockOf(booted.source, 'seller-a', 'wood')).toBe(2)
      expect(await stockOf(booted.source, 'seller-b', 'paper')).toBe(3)
      const listings = await booted.source.manager.getRepository(ListingSchema).find()
      expect(listings.every(row => row.status === 'cancelled')).toBe(true)
    } finally {
      await booted.dispose()
    }
  })

  it('leaves a sold listing untouched and never returns its stock twice', async () => {
    const booted = await boot()
    try {
      await seedListing(booted.source, 'listing-sold', 'seller-a', 'sold', 2, 'wood')
      const report = await closeLegacyMarket(booted.writer)
      expect(report.closed).toEqual([])
      expect(await stockOf(booted.source, 'seller-a', 'wood')).toBe(0)
      expect((await booted.source.manager.getRepository(ListingSchema).findOneBy({ id: 'listing-sold' }))?.status).toBe('sold')
    } finally {
      await booted.dispose()
    }
  })
})

describe('legacy skill backfill', () => {
  it('copies old skill rows into game_skill once with a legacy source', async () => {
    const booted = await boot()
    try {
      await booted.source.manager.getRepository(SkillSchema).save({ person_id: 'alice', skill_id: 'note-taking', level: 2 })
      const first = await backfillLegacySkills(booted.source, () => 100)
      expect(first.copied).toEqual([{ personId: 'alice', skillId: 'note-taking', level: 2 }])
      const rows = await booted.source.manager.getRepository(PluginSkillSchema).find()
      expect(rows).toEqual([{
        person_id: 'alice', skill_id: 'note-taking', level: rows[0]?.level, source_plugin: 'legacy',
        create_time: rows[0]?.create_time, update_time: rows[0]?.update_time,
      }])
      expect(Number(rows[0]?.level)).toBe(2)
      expect(Number(rows[0]?.create_time)).toBe(100)
      expect(Number(rows[0]?.update_time)).toBe(100)
      const again = await backfillLegacySkills(booted.source, () => 200)
      expect(again.copied).toEqual([])
      expect(again.alreadyPresent).toEqual(['alice:note-taking'])
      expect(await booted.source.manager.getRepository(PluginSkillSchema).find()).toHaveLength(1)
    } finally {
      await booted.dispose()
    }
  })

  it('never overwrites a new skill row that already exists', async () => {
    const booted = await boot()
    try {
      await booted.source.manager.getRepository(SkillSchema).save({ person_id: 'alice', skill_id: 'note-taking', level: 2 })
      await booted.source.manager.getRepository(PluginSkillSchema).save({
        person_id: 'alice', skill_id: 'note-taking', level: 5, source_plugin: '@acme/pdf-pack@1.0.0',
        create_time: 1, update_time: 1,
      })
      const report = await backfillLegacySkills(booted.source)
      expect(report.copied).toEqual([])
      const row = await booted.source.manager.getRepository(PluginSkillSchema).findOneBy({ person_id: 'alice', skill_id: 'note-taking' })
      expect(Number(row?.level)).toBe(5)
      expect(row?.source_plugin).toBe('@acme/pdf-pack@1.0.0')
    } finally {
      await booted.dispose()
    }
  })
})

describe('license migration dry run', () => {
  /** One explicit mapping from a legacy install reference to a real offer version. 一条从旧安装引用到真实商品版本的显式映射。 */
  const MAPPING: readonly LegacyLicenseMapping[] = [
    { installRef: 'legacy:pdf-pack', offerName: '@acme/pdf-pack', version: '1.0.0' },
  ]

  it('writes nothing in a dry run and reports the same plan the real run executes', async () => {
    const booted = await boot()
    try {
      await booted.source.query(
        'INSERT INTO game_equipment (id, person_id, slot, label, install_ref, durability, equipped) VALUES (?, ?, ?, ?, ?, ?, ?)',
        ['eq-1', 'bob', 'tool', 'pdf', 'legacy:pdf-pack', 100, 1],
      )
      const plan = await planLegacyLicenseMigration(booted.writer, MAPPING)
      expect(plan.wouldGrant).toEqual([{ personId: 'bob', installRef: 'legacy:pdf-pack', offerName: '@acme/pdf-pack', version: '1.0.0' }])
      expect(plan.pending).toEqual([])
      expect(await booted.source.manager.getRepository(PluginLicenseSchema).find()).toHaveLength(0)
      const real = await migrateLegacyLicenses(booted.writer, MAPPING)
      expect(real.granted).toEqual(plan.wouldGrant.map(entry => ({ personId: entry.personId, offerName: entry.offerName, version: entry.version })))
      expect(await booted.source.manager.getRepository(PluginLicenseSchema).find()).toHaveLength(1)
    } finally {
      await booted.dispose()
    }
  })
})
/** One offer row for the storefront-version repair. 用于在售版本修复的一行商品。 */
async function seedOffer(
  source: DataSource, name: string, currentVersion: string, versions: readonly string[],
): Promise<void> {
  await source.manager.getRepository(PluginOfferSchema).save({
    name, title: name, summary: '', author_person: 'alice', status: 'public', price_vc: 10,
    trial_tokens: 100, trial_minutes: 5, upgrade_notes: 'same major free', current_version: currentVersion,
    create_time: 1, update_time: 1,
  })
  for (const version of versions) {
    await source.manager.getRepository(PluginVersionSchema).save({
      offer_name: name, version, tools_json: '[]', skills_json: '[]', permissions_json: '{}',
      compatibility_json: '{"dsh":">=0.2.0"}', known_issues_json: '[]', changes: '', issues_json: '[]',
      test_evidence_json: '[]', token_cost: 0, published_by: 'alice', upgrade_advice: '', create_time: 1,
    })
  }
}

describe('offer storefront version repair', () => {
  it('advances an offer to its highest published version and stays idempotent', async () => {
    const booted = await boot()
    try {
      await seedOffer(booted.source, '@acme/pdf-pack', '0.1.0', ['0.1.0', '0.2.0'])
      const plan = await planOfferCurrentVersions(booted.source)
      expect(plan).toEqual([{ offerName: '@acme/pdf-pack', fromVersion: '0.1.0', toVersion: '0.2.0' }])
      expect((await repairOfferCurrentVersions(booted.source, () => 100))).toEqual(plan)
      const offer = await booted.source.manager.getRepository(PluginOfferSchema).findOneBy({ name: '@acme/pdf-pack' })
      expect(offer?.current_version).toBe('0.2.0')
      expect(Number(offer?.update_time)).toBe(100)
      expect(await planOfferCurrentVersions(booted.source)).toEqual([])
    } finally {
      await booted.dispose()
    }
  })

  it('never downgrades a storefront already at the highest version', async () => {
    const booted = await boot()
    try {
      await seedOffer(booted.source, '@acme/pdf-pack', '0.3.0', ['0.1.0', '0.2.0'])
      expect(await planOfferCurrentVersions(booted.source)).toEqual([])
      expect((await repairOfferCurrentVersions(booted.source)).length).toBe(0)
    } finally {
      await booted.dispose()
    }
  })
})