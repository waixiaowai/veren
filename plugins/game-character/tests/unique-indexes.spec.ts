/**
 * DDL evidence for the unique keys: a fresh database really creates UNIQUE indexes,
 * an old database whose same-named indexes are plain is rebuilt into UNIQUE ones, a
 * table that already holds duplicates refuses the repair instead of losing rows, and
 * two independent connections racing to insert the same journal key end with exactly
 * one row. These assertions read `sqlite_master`, so the evidence is the schema.
 *
 * 唯一键的 DDL 证据：新库真的建 UNIQUE 索引；旧库同名索引是普通索引时被重建成 UNIQUE；
 * 已有重复行的表拒绝修复而不是丢数据；两个独立连接同时插入同一日志键时最终只有一行。
 * 断言读 `sqlite_master`，证据就是 schema 本身。
 */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DataSource } from '@veren/orm'
import '../../../packages/orm/src/driver/sqlite.ts'
import { CHARACTER_ENTITIES, JournalSchema } from '../src/entities.ts'
import {
  SchemaRepairError, declaredUniqueIndexes, repairLegacySchema, type UniqueIndex,
} from '../src/schema-migration.ts'

/** Temporary directories removed after every case. 每个用例结束后删除的临时目录。 */
const dirs: string[] = []

/** Sources closed after every case. 每个用例结束后关闭的数据源。 */
const sources: DataSource[] = []

afterEach(async () => {
  for (const source of sources) await source.destroy()
  sources.length = 0
  for (const dir of dirs) await rm(dir, { recursive: true, force: true })
  dirs.length = 0
})

/** Create one temp directory for the case. 为用例创建一个临时目录。 */
async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'game-unique-'))
  dirs.push(dir)
  return dir
}

/** Open one file-backed source; only the first call creates the schema. 打开文件数据源；只有第一次调用建表。 */
async function openFile(dir: string, synchronize: boolean): Promise<DataSource> {
  const source = new DataSource({
    type: 'sqlite', filename: join(dir, 'unique.sqlite'), entities: [...CHARACTER_ENTITIES], synchronize,
  })
  await source.initialize()
  sources.push(source)
  return source
}

/** The stored DDL of one index. 一个索引已存的 DDL。 */
async function indexSql(source: DataSource, name: string): Promise<string> {
  const result = await source.query<{ readonly rows: readonly Record<string, unknown>[] }>(
    "SELECT sql FROM sqlite_master WHERE type = 'index' AND name = ?", [name],
  )
  return String(result.rows[0]?.['sql'] ?? '')
}

/** Rewrite one unique index as the plain index an older build left behind. 把一个唯一索引改写成旧构建留下的普通索引。 */
async function degradeToPlain(source: DataSource, index: UniqueIndex): Promise<void> {
  const columns = index.columns.map(column => `"${column}"`).join(', ')
  await source.query(`DROP INDEX IF EXISTS "${index.name}"`)
  await source.query(`CREATE INDEX "${index.name}" ON "${index.table}" (${columns})`)
}

/** Build one journal row for direct inserts. 构造一行直接插入的日志行。 */
function journalRow(id: string, scope: string, businessKey: string): Record<string, string | number> {
  return {
    id, scope, business_key: businessKey, fingerprint: 'f'.repeat(32), kind: 'test',
    status: 'done', result_json: '', create_time: 1, update_time: 1,
  }
}

describe('unique indexes exist in the database', () => {
  it('creates every declared unique index with UNIQUE in sqlite_master', async () => {
    const source = await openFile(await tempDir(), true)
    const declared = declaredUniqueIndexes(source)
    expect(declared.length).toBeGreaterThanOrEqual(3)
    for (const index of declared) {
      expect(await indexSql(source, index.name)).toMatch(/\bUNIQUE\b/i)
    }
  })

  it('rebuilds an old plain index into a UNIQUE one during repair', async () => {
    const dir = await tempDir()
    const fresh = await openFile(dir, true)
    for (const index of declaredUniqueIndexes(fresh)) await degradeToPlain(fresh, index)
    expect(await indexSql(fresh, 'game_write_journal_scope_key_uq')).not.toMatch(/\bUNIQUE\b/i)
    await fresh.destroy()
    sources.pop()
    const reopened = await openFile(dir, false)
    const applied = await repairLegacySchema(reopened)
    for (const index of declaredUniqueIndexes(reopened)) {
      expect(await indexSql(reopened, index.name)).toMatch(/\bUNIQUE\b/i)
    }
    expect(applied.some(entry => entry.includes('game_write_journal_scope_key_uq'))).toBe(true)
  })

  it('refuses to rebuild a unique index when the table already holds duplicates', async () => {
    const dir = await tempDir()
    const fresh = await openFile(dir, true)
    const index = declaredUniqueIndexes(fresh).find(entry => entry.name === 'game_write_journal_scope_key_uq')
    expect(index).toBeDefined()
    if (index === undefined) return
    await degradeToPlain(fresh, index)
    const repo = fresh.manager.getRepository(JournalSchema)
    await repo.insert(journalRow('journal-a', 'person:alice', 'dup-key'))
    await repo.insert(journalRow('journal-b', 'person:alice', 'dup-key'))
    await fresh.destroy()
    sources.pop()
    const reopened = await openFile(dir, false)
    const repair = repairLegacySchema(reopened)
    await expect(repair).rejects.toBeInstanceOf(SchemaRepairError)
    await expect(repair).rejects.toMatchObject({ code: 'GAME_SCHEMA_REPAIR' })
    await expect(repair).rejects.toThrow(/game_write_journal_scope_key_uq/)
  })

  it('lets exactly one of two connections insert the same journal key', async () => {
    const dir = await tempDir()
    const first = await openFile(dir, true)
    const second = await openFile(dir, false)
    const insert = async (source: DataSource, id: string): Promise<void> => {
      await source.manager.getRepository(JournalSchema).insert(journalRow(id, 'person:alice', 'race-key'))
    }
    const results = await Promise.allSettled([insert(first, 'journal-a'), insert(second, 'journal-b')])
    const won = results.filter(result => result.status === 'fulfilled')
    const lost = results.filter(result => result.status === 'rejected')
    expect(won).toHaveLength(1)
    expect(lost).toHaveLength(1)
    const reason = lost[0]?.status === 'rejected' ? lost[0].reason : undefined
    expect(String(reason)).toMatch(/UNIQUE constraint failed/i)
    const rows = await first.manager.getRepository(JournalSchema).findBy({ scope: 'person:alice', business_key: 'race-key' })
    expect(rows).toHaveLength(1)
  })
})
