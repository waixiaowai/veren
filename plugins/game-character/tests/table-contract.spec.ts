/**
 * The raw-SQL table contract must match the entity metadata: renaming the inventory
 * table or its columns (or the journal's composite index) turns this test red instead
 * of breaking the conditional stock statements in production. The SQL builders are
 * asserted too, so the contract stays the single source of those physical names.
 *
 * 裸 SQL 表契约必须与实体 metadata 一致：库存表或其列（以及日志复合索引）改名时本测试先红，
 * 而不是生产里的条件库存语句坏掉。SQL 构建器同样被断言，使契约保持这些物理名的唯一来源。
 */
import { describe, expect, it } from 'vitest'
import { DataSource } from '@veren/orm'
import '../../../packages/orm/src/driver/sqlite.ts'
import { CHARACTER_ENTITIES, InventorySchema, JournalSchema, WalletAccountSchema } from '../src/entities.ts'
import {
  INVENTORY_COLUMNS, INVENTORY_TABLE, JOURNAL_COLUMNS, JOURNAL_LEGACY_INDEX, JOURNAL_SCOPE_INDEX, JOURNAL_TABLE,
  WALLET_ACCOUNTS_TABLE, creditStockSql, debitStockSql,
} from '../src/table-contract.ts'

/** Open one in-memory source carrying the real character entities. 打开一个带真实角色实体的内存源。 */
async function openSource(): Promise<DataSource> {
  const source = new DataSource({ type: 'sqlite', entities: [...CHARACTER_ENTITIES], synchronize: true })
  await source.initialize()
  return source
}

describe('table contract', () => {
  it('names the inventory table and columns the entity really declares', async () => {
    const source = await openSource()
    try {
      const metadata = source.getMetadata(InventorySchema)
      expect(metadata.tableName).toBe(INVENTORY_TABLE)
      expect(metadata.findColumnByDatabaseName(INVENTORY_COLUMNS.personId)?.propertyName).toBe('person_id')
      expect(metadata.findColumnByDatabaseName(INVENTORY_COLUMNS.itemKey)?.propertyName).toBe('item_key')
      expect(metadata.findColumnByDatabaseName(INVENTORY_COLUMNS.amount)?.propertyName).toBe('amount')
    } finally {
      await source.destroy()
    }
  })

  it('keeps the conditional stock SQL on the contract names', () => {
    const debit = debitStockSql()
    expect(debit).toContain(`UPDATE ${INVENTORY_TABLE}`)
    expect(debit).toContain(`${INVENTORY_COLUMNS.amount} = ${INVENTORY_COLUMNS.amount} - ?`)
    expect(debit).toContain(`${INVENTORY_COLUMNS.amount} >= ?`)
    const credit = creditStockSql()
    expect(credit).toContain(`INSERT INTO ${INVENTORY_TABLE}`)
    expect(credit).toContain(`ON CONFLICT(${INVENTORY_COLUMNS.personId}, ${INVENTORY_COLUMNS.itemKey})`)
    expect(credit).toContain(`excluded.${INVENTORY_COLUMNS.amount}`)
  })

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
    } finally {
      await source.destroy()
    }
  })
})
