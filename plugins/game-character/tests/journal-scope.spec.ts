/**
 * Journal-scope cases: one request id belongs to the authenticated subject, so two different
 * people may reuse the same key and each write lands once. Every case reads the journal rows
 * back, so the assertion is about the stored key, not a self-report. The purchase and
 * equipment-key cases were removed in Phase B1 with their write paths.
 *
 * 日志作用域用例：请求 id 属于已认证主体，因此两个不同的人可以复用同一个键且各自写入一次。每条用例都回读日志行，
 * 断言的是库里真实的键，而不是自报结果。购买与装备键的用例已在 Phase B1 随写路径删除。
 */
import { describe, expect, it } from 'vitest'
import { DataSource } from '@veren/orm'
import '../../../packages/orm/src/driver/sqlite.ts'
import { CHARACTER_ENTITIES, JournalSchema } from '../src/entities.ts'
import { StudioBook } from '../src/studio.ts'
import { GameWallet } from '../src/wallet.ts'

/** One journal row as a case reads it. 用例读到的一行日志。 */
interface JournalFact {
  readonly scope: string
  readonly businessKey: string
  readonly status: string
}

/** Read the journal rows of one business key, sorted by scope. 读一个业务键的日志行，按作用域排序。 */
async function journalFacts(source: DataSource, businessKey: string): Promise<readonly JournalFact[]> {
  const rows = await source.manager.getRepository(JournalSchema).findBy({ business_key: businessKey })
  return rows.map(row => ({ scope: row.scope, businessKey: row.business_key, status: row.status }))
    .sort((left, right) => left.scope.localeCompare(right.scope))
}

describe('journal scope', () => {
  it('lets two owners reuse one request id to create their own studio', async () => {
    const source = new DataSource({ type: 'sqlite', entities: [...CHARACTER_ENTITIES], synchronize: true })
    await source.initialize()
    try {
      const studioBook = new StudioBook(source, new GameWallet(source))
      const alice = await studioBook.createStudio('alice', 'Loom', 'studio-shared')
      const bob = await studioBook.createStudio('bob', 'Anvil', 'studio-shared')
      expect(alice.studio.id).not.toBe(bob.studio.id)
      expect((await journalFacts(source, 'studio-shared')).map(row => row.scope)).toEqual(['person:alice', 'person:bob'])
    } finally {
      await source.destroy()
    }
  })
})
