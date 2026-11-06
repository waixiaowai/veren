/**
 * A schema declaration is only real if a database accepts it, so this spec opens
 * an in-memory SQLite data source over every economy entity, creates the tables,
 * and round-trips the two rows the rest of the system depends on: an account and
 * its balanced transaction.
 *
 * 只有数据库接受，schema 声明才算真的存在，因此本用例在内存储 SQLite 上打开全部经济实体、
 * 建表，并往返系统其余部分依赖的两行：一个账户与它平衡的交易。
 */

import { afterEach, describe, expect, it } from 'vitest'
import { DataSource } from '@veren/orm'
import '../../orm/src/driver/sqlite.ts'
import { AccountSchema, ECONOMY_ENTITIES, EntrySchema, TransactionSchema } from '../src/index.ts'
import type { EconomyAccountEntity, EconomyEntryEntity } from '../src/index.ts'

/** The data source under test, destroyed after each case. 被测数据源，每个用例后销毁。 */
let source: DataSource | undefined

afterEach(async () => {
  await source?.destroy()
  source = undefined
})

describe('sqlite schema', () => {
  it('creates every economy table in one synchronize pass', async () => {
    source = new DataSource({ type: 'sqlite', entities: [...ECONOMY_ENTITIES], synchronize: true })
    await source.initialize()
    const tables = await source.schemaLog()
    expect(tables.missingTables ?? []).toEqual([])
  })

  it('round-trips an account and a balanced transaction', async () => {
    source = new DataSource({ type: 'sqlite', entities: [AccountSchema, TransactionSchema, EntrySchema], synchronize: true })
    await source.initialize()
    const accounts = source.getRepository(AccountSchema)
    const now = 1_700_000_000_000
    const payer: EconomyAccountEntity = {
      id: 'acct_payer', owner_kind: 'person', owner_id: 'person_a', controller_id: 'ctrl_a',
      available: 100, held: 0, create_time: now, update_time: now,
    }
    const payee: EconomyAccountEntity = {
      id: 'acct_payee', owner_kind: 'person', owner_id: 'person_b', controller_id: 'ctrl_b',
      available: 0, held: 0, create_time: now, update_time: now,
    }
    await accounts.save([payer, payee])
    await source.getRepository(TransactionSchema).save({
      id: 'txn_1', business_key: 'quest:1:settle', kind: 'settle', reference_id: 'quest_1', create_time: now,
    })
    const legs: readonly EconomyEntryEntity[] = [
      { id: 'entry_1', transaction_id: 'txn_1', account_id: 'acct_payer', direction: 'debit', bucket: 'available', amount: 30, create_time: now },
      { id: 'entry_2', transaction_id: 'txn_1', account_id: 'acct_payee', direction: 'credit', bucket: 'available', amount: 30, create_time: now },
    ]
    await source.getRepository(EntrySchema).save([...legs])
    const entries = await source.getRepository(EntrySchema).find({ where: { transaction_id: 'txn_1' } })
    const debit = entries.filter(entry => entry.direction === 'debit').reduce((sum, entry) => sum + entry.amount, 0)
    const credit = entries.filter(entry => entry.direction === 'credit').reduce((sum, entry) => sum + entry.amount, 0)
    expect(debit).toBe(30)
    expect(debit).toBe(credit)
    const stored = await accounts.findOneBy({ id: 'acct_payer' })
    expect(stored?.available).toBe(100)
  })
})
