/**
 * The raw-SQL table contract must match the entity metadata: renaming the journal table, its
 * composite index or the wallet-account table turns this test red instead of breaking the schema
 * repair in production. The retired inventory statements are gone in Phase C2, and this file also
 * proves the archived tables are no longer entities while their names stay reserved for history.
 *
 * 裸 SQL 表契约必须与实体 metadata 一致：日志表、其复合索引或钱包账户表改名时本测试先红，而不是生产里的
 * schema 修复坏掉。库存语句已在 Phase C2 退役；本文件同时证明归档表不再是实体，但其表名仍作为历史保留。
 *
 * @module @veren/game-character/tests/table-contract
 */
import { describe, expect, it } from 'vitest'
import { DataSource } from '@veren/orm'
import '../../../packages/orm/src/driver/sqlite.ts'
import { CHARACTER_ENTITIES, JournalSchema, StudioLicenseSchema, WalletAccountSchema } from '../src/entities.ts'
import {
  JOURNAL_COLUMNS, JOURNAL_LEGACY_INDEX, JOURNAL_SCOPE_INDEX, JOURNAL_TABLE, STUDIO_LICENSE_TABLE, WALLET_ACCOUNTS_TABLE,
} from '../src/table-contract.ts'

/** The retired tables that must never return to the synchronised entity list. 绝不能再回到同步实体清单的退役表。 */
const RETIRED_TABLES = [
  'game_equipment', 'game_inventory', 'game_listings', 'game_studio_assets', 'game_studio_capabilities',
  'game_skills', 'game_craft_cooldowns',
] as const

/** Open one in-memory source carrying the real character entities. 打开一个带真实角色实体的内存源。 */
async function openSource(): Promise<DataSource> {
  const source = new DataSource({ type: 'sqlite', entities: [...CHARACTER_ENTITIES], synchronize: true })
  await source.initialize()
  return source
}

describe('table contract', () => {
  it('names the journal table, columns and composite unique index the entity declares', async () => {
    const source = await openSource()
    try {
      const metadata = source.getMetadata(JournalSchema)
      expect(metadata.tableName).toBe(JOURNAL_TABLE)
      expect(metadata.findColumnByDatabaseName(JOURNAL_COLUMNS.scope)?.propertyName).toBe('scope')
      expect(metadata.findColumnByDatabaseName(JOURNAL_COLUMNS.businessKey)?.propertyName).toBe('business_key')
      const scoped = [...metadata.indices, ...metadata.uniques].find(index => index.name === JOURNAL_SCOPE_INDEX)
      expect(scoped?.unique).toBe(true)
      expect(scoped?.properties).toEqual([JOURNAL_COLUMNS.scope, JOURNAL_COLUMNS.businessKey])
      expect(JOURNAL_LEGACY_INDEX).not.toBe(JOURNAL_SCOPE_INDEX)
      expect(source.getMetadata(WalletAccountSchema).tableName).toBe(WALLET_ACCOUNTS_TABLE)
      expect(source.getMetadata(StudioLicenseSchema).tableName).toBe(STUDIO_LICENSE_TABLE)
      const licenseMetadata = source.getMetadata(StudioLicenseSchema)
      const combo = [...licenseMetadata.indices, ...licenseMetadata.uniques].find(index => index.name === 'game_studio_license_combo_uq')
      expect(combo?.unique).toBe(true)
      expect(combo?.properties).toEqual(['studio_id', 'offer_name', 'version'])
    } finally {
      await source.destroy()
    }
  })

  it('keeps every retired table out of the synchronised entity list', () => {
    const tableNames = CHARACTER_ENTITIES.map(schema => schema.options.tableName)
    for (const retired of RETIRED_TABLES) expect(tableNames).not.toContain(retired)
    expect(JOURNAL_TABLE).toBe('game_write_journal')
    expect(WALLET_ACCOUNTS_TABLE).toBe('game_wallet_accounts')
  })
})
