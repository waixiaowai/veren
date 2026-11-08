/**
 * Kernel connection evidence: the kernel's own SQLite file opens through the ORM
 * sqlite driver, so it carries WAL, the busy timeout and synchronous NORMAL; its
 * declared unique keys really are UNIQUE in `sqlite_master`; an old database that
 * kept them as plain indexes is rebuilt on open; and two independent connections
 * racing to insert the same run key end with exactly one row.
 *
 * 内核连接证据：内核自有 SQLite 文件通过 ORM sqlite 驱动打开，因此带上 WAL、忙等待超时与
 * synchronous NORMAL；其声明的唯一键在 `sqlite_master` 里真的是 UNIQUE；旧库若保留普通索引，
 * 打开时会被重建；两个独立连接同时插入同一运行键时最终只有一行。
 */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DataSource } from '@veren/orm'
import { DEFAULT_SQLITE_PRAGMAS } from '@veren/orm/driver/sqlite'
import '@veren/orm/driver/sqlite'
import {
  DEFAULT_KERNEL_SETTINGS, KernelSchemaError, declaredKernelUniques, openKernelDatabase,
  type KernelSettings,
} from '../src/database.ts'
import { KERNEL_ENTITIES, OutboxSchema, RunSchema } from '../src/entities.ts'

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

/** Create one temp directory and the kernel settings over it. 创建一个临时目录及其内核配置。 */
async function kernelSettings(): Promise<KernelSettings> {
  const dir = await mkdtemp(join(tmpdir(), 'game-kernel-unique-'))
  dirs.push(dir)
  return { ...DEFAULT_KERNEL_SETTINGS, databaseFile: join(dir, 'kernel.sqlite'), autoSync: true }
}

/** Read one live pragma value through one kernel source. 通过内核数据源读一个实时 pragma 值。 */
async function pragma(source: DataSource, name: string): Promise<string> {
  const result = await source.query<{ readonly rows: readonly Record<string, unknown>[] }>(`PRAGMA ${name}`)
  const first = result.rows[0] ?? {}
  return String(Object.values(first)[0])
}

/** The stored DDL of one index. 一个索引已存的 DDL。 */
async function indexSql(source: DataSource, name: string): Promise<string> {
  const result = await source.query<{ readonly rows: readonly Record<string, unknown>[] }>(
    "SELECT sql FROM sqlite_master WHERE type = 'index' AND name = ?", [name],
  )
  return String(result.rows[0]?.['sql'] ?? '')
}

/** Rewrite one unique index as the plain index an older build left behind. 把一个唯一索引改写成旧构建留下的普通索引。 */
async function degradeToPlain(source: DataSource, index: { readonly name: string; readonly table: string; readonly columns: readonly string[] }): Promise<void> {
  const columns = index.columns.map(column => `"${column}"`).join(', ')
  await source.query(`DROP INDEX IF EXISTS "${index.name}"`)
  await source.query(`CREATE INDEX "${index.name}" ON "${index.table}" (${columns})`)
}

/** Open one kernel source directly, without the startup repair. 直接打开一个内核数据源，不跑启动修复。 */
async function openDirect(settings: KernelSettings, synchronize: boolean): Promise<DataSource> {
  const source = new DataSource({
    type: 'sqlite', filename: settings.databaseFile, entities: [...KERNEL_ENTITIES],
    synchronize, sqlitePragmas: DEFAULT_SQLITE_PRAGMAS,
  })
  await source.initialize()
  sources.push(source)
  return source
}

/** Build one outbox row for direct inserts. 构造一行直接插入的 outbox 行。 */
function outboxRow(id: string, reference: string): Record<string, string | number> {
  return {
    id, kind: 'settle', reference, payload_json: '{}', status: 'pending',
    attempts: 0, last_error: '', create_time: 1, update_time: 1,
  }
}

describe('kernel database stability', () => {
  it('opens the kernel file with WAL, the busy timeout and synchronous NORMAL', async () => {
    const source = await openKernelDatabase(await kernelSettings())
    sources.push(source)
    expect(await pragma(source, 'journal_mode')).toBe('wal')
    expect(Number(await pragma(source, 'busy_timeout'))).toBe(DEFAULT_SQLITE_PRAGMAS.busyTimeoutMs)
    expect(Number(await pragma(source, 'synchronous'))).toBe(1)
  })

  it('creates every declared unique index with UNIQUE in sqlite_master', async () => {
    const source = await openKernelDatabase(await kernelSettings())
    sources.push(source)
    const declared = declaredKernelUniques(source)
    expect(declared.map(index => index.name).sort()).toEqual(['game_outbox_ref_uq', 'game_runs_key_uq'])
    for (const index of declared) expect(await indexSql(source, index.name)).toMatch(/\bUNIQUE\b/i)
  })

  it('rebuilds plain legacy indexes into UNIQUE ones when the kernel file opens', async () => {
    const settings = await kernelSettings()
    const fresh = await openDirect(settings, true)
    for (const index of declaredKernelUniques(fresh)) await degradeToPlain(fresh, index)
    expect(await indexSql(fresh, 'game_outbox_ref_uq')).not.toMatch(/\bUNIQUE\b/i)
    await fresh.destroy()
    sources.pop()
    const repaired = await openKernelDatabase(settings)
    sources.push(repaired)
    for (const index of declaredKernelUniques(repaired)) {
      expect(await indexSql(repaired, index.name)).toMatch(/\bUNIQUE\b/i)
    }
  })

  it('refuses to open a kernel file whose duplicate keys block the unique rebuild', async () => {
    const settings = await kernelSettings()
    const fresh = await openDirect(settings, true)
    const index = declaredKernelUniques(fresh).find(entry => entry.name === 'game_outbox_ref_uq')
    expect(index).toBeDefined()
    if (index === undefined) return
    await degradeToPlain(fresh, index)
    const repo = fresh.manager.getRepository(OutboxSchema)
    await repo.insert(outboxRow('outbox-a', 'business-1'))
    await repo.insert(outboxRow('outbox-b', 'business-1'))
    await fresh.destroy()
    sources.pop()
    let failure: Error | undefined
    try {
      await openKernelDatabase(settings)
    } catch (error) {
      failure = error instanceof Error ? error : undefined
    }
    expect(failure).toBeInstanceOf(KernelSchemaError)
    expect(failure).toMatchObject({ code: 'GAME_SCHEMA_REPAIR' })
  })

  it('lets exactly one of two connections insert the same run key', async () => {
    const settings = await kernelSettings()
    const first = await openDirect(settings, true)
    const second = await openDirect(settings, false)
    const insert = async (source: DataSource, id: string): Promise<void> => {
      await source.manager.getRepository(RunSchema).insert({
        id, goal_id: 'goal-1', goal_revision: 1, state: 'queued', attempt: 0, lease_until: 0,
        session_id: '', idempotency_key: 'run-key', last_error: '', evidence_json: [],
        next_attempt_at: 0, snapshot_json: '', plan_json: '', create_time: 1, update_time: 1,
      })
    }
    const results = await Promise.allSettled([insert(first, 'run-a'), insert(second, 'run-b')])
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    const lost = results.filter(result => result.status === 'rejected')
    expect(lost).toHaveLength(1)
    const reason = lost[0]?.status === 'rejected' ? lost[0].reason : undefined
    expect(String(reason)).toMatch(/UNIQUE constraint failed/i)
    expect(await first.manager.getRepository(RunSchema).findBy({ idempotency_key: 'run-key' })).toHaveLength(1)
  })
})
