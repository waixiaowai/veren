/**
 * Migration tests: legacy equipment rows are only read. A row becomes a plugin license only
 * when an explicit mapping names its package and version; unmapped or empty install refs stay
 * on the pending list and are never granted. Repeating the migration grants nothing new, never
 * touches money and never rewrites the archived equipment rows.
 *
 * 迁移测试：旧装备行只被读取。只有当显式映射点名包名与版本时，一行才变成插件授权；无映射或空安装引用的行留在
 * 待处理清单，绝不发放。重复迁移不再发放任何东西、绝不移动资金、绝不重写归档的装备行。
 *
 * @module @veren/game-character/tests/plugin-migration
 */

import { describe, expect, it } from 'vitest'
import { DataSource } from '@veren/orm'
import '../../../packages/orm/src/driver/sqlite.ts'
import { CHARACTER_ENTITIES, EquipmentSchema, PluginLicenseSchema, WalletAccountSchema, WalletTransactionSchema } from '../src/entities.ts'
import { migrateLegacyLicenses, type LegacyLicenseMapping } from '../src/plugin-migration.ts'
import { AtomicWriter } from '../src/tx.ts'
import { GameWallet } from '../src/wallet.ts'

const PACKAGE = '@acme/pdf-pack'

/** Boot one in-memory store with the legacy tables. 启动一个带旧表的存储。 */
async function boot(): Promise<{ source: DataSource; writer: AtomicWriter; wallet: GameWallet; dispose(): Promise<void> }> {
  const source = new DataSource({ type: 'sqlite', entities: [...CHARACTER_ENTITIES], synchronize: true })
  await source.initialize()
  const wallet = new GameWallet(source)
  return { source, writer: new AtomicWriter(source, wallet), wallet, dispose: async () => { await source.destroy() } }
}

/** Seed one legacy equipment row exactly as the archived table stored it. 按归档表原样写入一行旧装备。 */
async function seedEquipment(booted: { source: DataSource }, id: string, personId: string, installRef: string): Promise<void> {
  await booted.source.manager.getRepository(EquipmentSchema).save({
    id, person_id: personId, slot: 'tool', label: id, install_ref: installRef, durability: 100, equipped: 1,
  })
}

/** Snapshot the archived table, wallet rows and licenses so a repeated run can be compared byte for byte. 快照归档表、钱包行与授权，供重复运行逐字节比较。 */
async function snapshotOf(source: DataSource): Promise<string> {
  const equipment = await source.manager.getRepository(EquipmentSchema).find()
  const licenses = await source.manager.getRepository(PluginLicenseSchema).find()
  const accounts = await source.manager.getRepository(WalletAccountSchema).find()
  const transactions = await source.manager.getRepository(WalletTransactionSchema).find()
  return JSON.stringify({ equipment, licenses, accounts, transactions })
}

/** The one mapping the cases use. 用例使用的唯一映射。 */
const MAPPING: readonly LegacyLicenseMapping[] = [
  { installRef: 'legacy:pdf-pack', offerName: PACKAGE, version: '1.0.0' },
]

describe('legacy license migration', () => {
  it('grants only mapped rows and reports unmapped ones as pending', async () => {
    const booted = await boot()
    try {
      await seedEquipment(booted, 'eq-1', 'bob', 'legacy:pdf-pack')
      await seedEquipment(booted, 'eq-2', 'carol', 'legacy:unknown-pack')
      const report = await migrateLegacyLicenses(booted.writer, MAPPING)
      expect(report.granted).toEqual([{ personId: 'bob', offerName: PACKAGE, version: '1.0.0' }])
      expect(report.pending.map(entry => entry.installRef).sort()).toEqual(['legacy:unknown-pack'])
      const licenses = await booted.source.manager.getRepository(PluginLicenseSchema).find()
      expect(licenses).toHaveLength(1)
      expect(licenses[0]).toMatchObject({ person_id: 'bob', offer_name: PACKAGE, version: '1.0.0', order_id: '' })
    } finally {
      await booted.dispose()
    }
  })

  it('never grants a row whose install ref is empty', async () => {
    const booted = await boot()
    try {
      await seedEquipment(booted, 'eq-1', 'bob', '')
      const report = await migrateLegacyLicenses(booted.writer, MAPPING)
      expect(report.granted).toHaveLength(0)
      expect(report.pending).toEqual([{ personId: 'bob', installRef: '', reason: 'no-install-ref' }])
    } finally {
      await booted.dispose()
    }
  })

  it('is idempotent: a second run grants nothing and reports the license as already granted', async () => {
    const booted = await boot()
    try {
      await seedEquipment(booted, 'eq-1', 'bob', 'legacy:pdf-pack')
      await migrateLegacyLicenses(booted.writer, MAPPING)
      const again = await migrateLegacyLicenses(booted.writer, MAPPING)
      expect(again.granted).toHaveLength(0)
      expect(again.alreadyGranted).toEqual([`bob:${PACKAGE}@1.0.0`])
      expect(await booted.source.manager.getRepository(PluginLicenseSchema).find()).toHaveLength(1)
    } finally {
      await booted.dispose()
    }
  })

  it('never moves money and never rewrites the archived equipment rows', async () => {
    const booted = await boot()
    try {
      await seedEquipment(booted, 'eq-1', 'bob', 'legacy:pdf-pack')
      const before = await booted.source.manager.getRepository(EquipmentSchema).find()
      await migrateLegacyLicenses(booted.writer, MAPPING)
      const after = await booted.source.manager.getRepository(EquipmentSchema).find()
      expect(after).toEqual(before)
      expect(await booted.wallet.balanceOf('bob')).toMatchObject({ available: 0 })
      expect(await booted.wallet.history('bob')).toHaveLength(0)
    } finally {
      await booted.dispose()
    }
  })

  it('grants nothing on a second run and leaves the ledger and archived table byte-identical', async () => {
    const booted = await boot()
    try {
      await seedEquipment(booted, 'eq-1', 'bob', 'legacy:pdf-pack')
      await migrateLegacyLicenses(booted.writer, MAPPING)
      const before = await snapshotOf(booted.source)
      const again = await migrateLegacyLicenses(booted.writer, MAPPING)
      expect(again.granted).toHaveLength(0)
      expect(again.alreadyGranted).toEqual([`bob:${PACKAGE}@1.0.0`])
      expect(await snapshotOf(booted.source)).toEqual(before)
    } finally {
      await booted.dispose()
    }
  })

  it('ignores mappings that point at host base packages instead of selling them', async () => {
    const booted = await boot()
    try {
      await seedEquipment(booted, 'eq-1', 'bob', 'legacy:tool-fs')
      const report = await migrateLegacyLicenses(booted.writer, [
        { installRef: 'legacy:tool-fs', offerName: '@deepseek-ai/dsh-tool-fs', version: '0.2.1' },
      ])
      expect(report.granted).toHaveLength(0)
      expect(report.pending).toHaveLength(1)
    } finally {
      await booted.dispose()
    }
  })
})
