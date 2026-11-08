/**
 * Connection stability evidence: the SQLite driver applies WAL, a busy timeout and
 * synchronous NORMAL to every pool it opens, defaults and overrides are both
 * observable, and the character service's own connection opens through that driver.
 * Every assertion reads the live PRAGMA values back, so the evidence is the database,
 * not a configuration object.
 *
 * 连接稳定性证据：SQLite 驱动对它打开的每个池应用 WAL、忙等待超时与 synchronous NORMAL；
 * 默认值与覆盖值都可观察，且角色服务自有连接也走该驱动打开。每条断言都回读实时 PRAGMA 值，
 * 证据是数据库本身，而不是配置对象。
 */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it } from 'vitest'
import { DataSource } from '@veren/orm'
import '@veren/orm/driver/sqlite'
import { DEFAULT_SQLITE_PRAGMAS } from '@veren/orm/driver/sqlite'
import type { Config } from '../src/config.ts'
import { CHARACTER_ENTITIES } from '../src/entities.ts'
import { connectionOf } from '../src/startup-support.ts'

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
  const dir = await mkdtemp(join(tmpdir(), 'game-pragma-'))
  dirs.push(dir)
  return dir
}

/** Read one live pragma value through the source. 通过数据源读一个实时 pragma 值。 */
async function pragma(source: DataSource, name: string): Promise<string> {
  const result = await source.query<{ readonly rows: readonly Record<string, unknown>[] }>(`PRAGMA ${name}`)
  const first = result.rows[0] ?? {}
  return String(Object.values(first)[0])
}

/** Open one file-backed source with the given pragma override. 按给定 pragma 覆盖打开一个文件数据源。 */
async function openFile(dir: string, pragmas = DEFAULT_SQLITE_PRAGMAS): Promise<DataSource> {
  const source = new DataSource({
    type: 'sqlite', filename: join(dir, 'pragma.sqlite'), entities: [...CHARACTER_ENTITIES],
    synchronize: true, sqlitePragmas: pragmas,
  })
  await source.initialize()
  sources.push(source)
  return source
}

/** The service configuration one connection case uses. 连接用例使用的服务配置。 */
function settingsOf(databaseFile: string): Config {
  return {
    databaseFile, autoSync: true, profileDir: '', operatorToken: '',
    browserSessionAuth: false, kernelDatabaseFile: '',
  }
}

describe('sqlite connection pragmas', () => {
  it('applies WAL, the busy timeout and synchronous NORMAL by default', async () => {
    const source = await openFile(await tempDir())
    expect(await pragma(source, 'journal_mode')).toBe('wal')
    expect(Number(await pragma(source, 'busy_timeout'))).toBe(DEFAULT_SQLITE_PRAGMAS.busyTimeoutMs)
    expect(Number(await pragma(source, 'synchronous'))).toBe(1)
  })

  it('lets the caller override every pragma through the data source options', async () => {
    const source = await openFile(await tempDir(), { journalMode: 'delete', busyTimeoutMs: 1_234, synchronous: 'full' })
    expect(await pragma(source, 'journal_mode')).toBe('delete')
    expect(Number(await pragma(source, 'busy_timeout'))).toBe(1_234)
    expect(Number(await pragma(source, 'synchronous'))).toBe(2)
  })

  it('opens the character service own database with the same pragmas', async () => {
    const dir = await tempDir()
    const shared = new DataSource({ type: 'sqlite', synchronize: true })
    await shared.initialize()
    sources.push(shared)
    const ctx = new Context()
    const own = await connectionOf(ctx, settingsOf(join(dir, 'character.sqlite')), shared)
    sources.push(own)
    expect(own).not.toBe(shared)
    expect(await pragma(own, 'journal_mode')).toBe('wal')
    expect(Number(await pragma(own, 'busy_timeout'))).toBe(DEFAULT_SQLITE_PRAGMAS.busyTimeoutMs)
    expect(Number(await pragma(own, 'synchronous'))).toBe(1)
  })
})
