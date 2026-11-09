/**
 * Real UNIQUE constraints for the plugin-economy keys: the exact licence, the order business
 * key and one feedback per run. Earlier builds declared them as plain indices, so this file
 * proves the fresh schema creates UNIQUE indexes, the startup repair rebuilds an old plain
 * index, duplicates refuse the repair loudly instead of being dropped, and two connections
 * racing the same key end with exactly one row plus a constraint error. The related partial
 * test-case index and the snapshot unique index/immutability trigger are checked as intact.
 *
 * 插件经济键的真实 UNIQUE 约束：精确授权、订单业务键、每运行一条反馈。旧构建把它们声明成普通索引，因此本文件
 * 证明：新 schema 建出 UNIQUE 索引；启动修复把旧普通索引重建；已有重复时拒绝修复而不是删数据；两个连接竞争同一
 * 键时最终恰好一行并报约束错误。同时核对 test_case 部分唯一索引与快照唯一索引/不可变触发器完好。
 *
 * @module @veren/game-character/tests/plugin-unique-indexes
 */

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DataSource } from '@veren/orm'
import { DEFAULT_SQLITE_PRAGMAS } from '@veren/orm/driver/sqlite'
import '../../../packages/orm/src/driver/sqlite.ts'
import {
  CHARACTER_ENTITIES, PluginFeedbackSchema, PluginLicenseSchema, PluginOrderSchema,
} from '../src/entities.ts'
import { SchemaRepairError, declaredUniqueIndexes, repairLegacySchema, type UniqueIndex } from '../src/schema-migration.ts'

/** The three indexes this file owns. 本文件负责的三个索引。 */
const TARGETS = ['game_order_business_uq', 'game_license_version_uq', 'game_feedback_run_uq'] as const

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
  const dir = await mkdtemp(join(tmpdir(), 'game-plugin-uq-'))
  dirs.push(dir)
  return dir
}

/** Open one file-backed source; only the first call creates the schema. 打开文件数据源；只有第一次调用建表。 */
async function openFile(dir: string, synchronize: boolean): Promise<DataSource> {
  const source = new DataSource({
    type: 'sqlite', filename: join(dir, 'plugin-unique.sqlite'), entities: [...CHARACTER_ENTITIES], synchronize,
    sqlitePragmas: DEFAULT_SQLITE_PRAGMAS,
  })
  await source.initialize()
  sources.push(source)
  return source
}

/** The stored DDL of one index/trigger. 一个索引/触发器已存的 DDL。 */
async function ddlOf(source: DataSource, kind: string, name: string): Promise<string> {
  const result = await source.query<{ readonly rows: readonly Record<string, unknown>[] }>(
    'SELECT sql FROM sqlite_master WHERE type = ? AND name = ?', [kind, name],
  )
  return String(result.rows[0]?.['sql'] ?? '')
}

/** Rewrite one unique index as the plain index an older build left behind. 把一个唯一索引改写成旧构建留下的普通索引。 */
async function degradeToPlain(source: DataSource, index: UniqueIndex): Promise<void> {
  const columns = index.columns.map(column => `"${column}"`).join(', ')
  await source.query(`DROP INDEX IF EXISTS "${index.name}"`)
  await source.query(`CREATE INDEX "${index.name}" ON "${index.table}" (${columns})`)
}

/** The targets' declared metadata, refusing a missing one. 目标索引的声明 metadata；缺失即失败。 */
function targetsOf(source: DataSource): readonly UniqueIndex[] {
  const declared = declaredUniqueIndexes(source)
  return TARGETS.map(name => {
    const found = declared.find(index => index.name === name)
    if (found === undefined) throw new Error(`${name} is not declared as a unique index`)
    return found
  })
}

/** One order row for direct inserts. 一行直接插入的订单。 */
function orderRow(id: string, businessKey: string): Record<string, string | number> {
  return {
    id, business_key: businessKey, buyer: 'alice', offer_name: 'demo/plugin', version: '1.0.0',
    price_vc: 10, author_person: 'author', policy_json: '{}', status: 'paid', create_time: 1,
  }
}

/** One licence row for direct inserts. 一行直接插入的授权。 */
function licenseRow(id: string): Record<string, string | number> {
  return { id, person_id: 'alice', offer_name: 'demo/plugin', version: '1.0.0', order_id: '', scope_json: '{}', create_time: 1 }
}

/** One feedback row for direct inserts. 一行直接插入的反馈。 */
function feedbackRow(id: string): Record<string, string | number> {
  return {
    id, offer_name: 'demo/plugin', version: '1.0.0', reporter: 'alice', author_person: 'author',
    run_id: 'run-1', trial_id: '', kind: 'defect', title: 't', body: '', status: 'open',
    resolution: '', visibility: 'private', fixed_version: '', shared_at: 0, create_time: 1, update_time: 1,
  }
}

describe('plugin-economy unique indexes are real UNIQUE constraints', () => {
  it('creates the three indexes as UNIQUE in a fresh database', async () => {
    const source = await openFile(await tempDir(), true)
    for (const target of targetsOf(source)) {
      expect(await ddlOf(source, 'index', target.name)).toMatch(/\bUNIQUE\b/i)
    }
  })

  it('rebuilds the old plain indexes into UNIQUE during the startup repair', async () => {
    const dir = await tempDir()
    const fresh = await openFile(dir, true)
    for (const target of targetsOf(fresh)) await degradeToPlain(fresh, target)
    for (const name of TARGETS) expect(await ddlOf(fresh, 'index', name)).not.toMatch(/\bUNIQUE\b/i)
    await fresh.destroy()
    sources.pop()
    const reopened = await openFile(dir, false)
    const applied = await repairLegacySchema(reopened)
    for (const name of TARGETS) {
      expect(await ddlOf(reopened, 'index', name)).toMatch(/\bUNIQUE\b/i)
      expect(applied.some(entry => entry.includes(name))).toBe(true)
    }
  })

  it('refuses the repair loudly when duplicate rows already exist', async () => {
    const dir = await tempDir()
    const fresh = await openFile(dir, true)
    const orderIndex = targetsOf(fresh).find(index => index.name === 'game_order_business_uq')
    if (orderIndex === undefined) throw new Error('the order unique index is missing')
    await degradeToPlain(fresh, orderIndex)
    await fresh.manager.getRepository(PluginOrderSchema).insert(orderRow('order-a', 'dup-business-key'))
    await fresh.manager.getRepository(PluginOrderSchema).insert(orderRow('order-b', 'dup-business-key'))
    await fresh.destroy()
    sources.pop()
    const reopened = await openFile(dir, false)
    const repair = repairLegacySchema(reopened)
    await expect(repair).rejects.toBeInstanceOf(SchemaRepairError)
    await expect(repair).rejects.toMatchObject({ code: 'GAME_SCHEMA_REPAIR' })
    await expect(repair).rejects.toThrow(/game_order_business_uq/)
    await expect(repair).rejects.toThrow(/dup-business-key/)
  })

  it('lets exactly one of two connections insert one licence, order key and feedback key', async () => {
    const dir = await tempDir()
    const first = await openFile(dir, true)
    const second = await openFile(dir, false)
    const race = async (
      schema: typeof PluginLicenseSchema, rowA: Record<string, string | number>, rowB: Record<string, string | number>,
    ): Promise<void> => {
      const results = await Promise.allSettled([
        first.manager.getRepository(schema).insert(rowA),
        second.manager.getRepository(schema).insert(rowB),
      ])
      expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
      const lost = results.find(result => result.status === 'rejected')
      expect(String(lost?.status === 'rejected' ? lost.reason : '')).toMatch(/UNIQUE constraint failed/i)
    }
    await race(PluginLicenseSchema, licenseRow('license-a'), licenseRow('license-b'))
    await race(PluginOrderSchema, orderRow('order-a', 'same-business-key'), orderRow('order-b', 'same-business-key'))
    await race(PluginFeedbackSchema, feedbackRow('feedback-a'), feedbackRow('feedback-b'))
    expect(await first.manager.getRepository(PluginLicenseSchema).findOneBy({ person_id: 'alice', offer_name: 'demo/plugin' })).toBeDefined()
    expect((await first.manager.getRepository(PluginOrderSchema).findBy({ business_key: 'same-business-key' }))).toHaveLength(1)
    expect((await first.manager.getRepository(PluginFeedbackSchema).findBy({ run_id: 'run-1' }))).toHaveLength(1)
  })

  it('keeps the partial test-case index and the snapshot index/trigger intact', async () => {
    const source = await openFile(await tempDir(), true)
    await repairLegacySchema(source)
    const testCaseIndex = await ddlOf(source, 'index', 'game_test_case_feedback_version_uq')
    expect(testCaseIndex).toMatch(/\bUNIQUE\b/i)
    expect(testCaseIndex).toMatch(/WHERE/i)
    expect(await ddlOf(source, 'index', 'game_plugin_snapshot_version_uq')).toMatch(/\bUNIQUE\b/i)
    expect(await ddlOf(source, 'trigger', 'game_plugin_snapshot_immutable')).toMatch(/BEFORE UPDATE/i)
  })
})
