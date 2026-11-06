/**
 * Which connection the service uses: the shared one when it carries the economy
 * entities, its own SQLite file when the shared one is an entity-less profile row.
 *
 * 服务使用哪条连接：共享数据源带经济实体时共用，否则在共享的 profile 行没有实体时自己打开 SQLite 文件。
 */

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { DataSource } from '@veren/orm'
import * as ormPlugin from '@veren/orm/cordis'
import { describe, expect, it } from 'vitest'
import '../../../packages/orm/src/driver/sqlite.ts'
import EconomyService from '../src/index.ts'
import { boot, party } from './support/harness.ts'

describe('connection selection', () => {
  it('shares the host data source when it already carries the economy entities', async () => {
    const harness = await boot()
    try {
      expect(harness.economy.runtime.source).toBe(harness.source)
    } finally {
      await harness.dispose()
    }
  })

  it('opens its own database when the shared source has no economy entities', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'economy-connection-'))
    const shared = new DataSource({ type: 'sqlite', synchronize: true })
    await shared.initialize()
    const ctx = new Context()
    const ormFiber = ctx.plugin(ormPlugin as never, { dataSource: shared, autoInitialize: false } as never)
    await ormFiber.await()
    const economyFiber = ctx.plugin(EconomyService as never, {
      autoSync: true, databaseFile: join(directory, 'economy.sqlite'),
    } as never)
    try {
      await economyFiber.await()
      expect(ctx.economy.runtime.source).not.toBe(shared)
      const alice = party('alice')
      const account = await ctx.economy.ledger.grantStarter({ personId: alice.personId, controllerId: alice.controllerId })
      expect((await ctx.economy.ledger.balance({ accountId: account })).available).toBe(1_000)
    } finally {
      await economyFiber.dispose()
      await ormFiber.dispose()
      await shared.destroy()
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('fails loud when neither a shared entity set nor an own database is available', async () => {
    const shared = new DataSource({ type: 'sqlite', synchronize: true })
    await shared.initialize()
    const ctx = new Context()
    const ormFiber = ctx.plugin(ormPlugin as never, { dataSource: shared, autoInitialize: false } as never)
    await ormFiber.await()
    const economyFiber = ctx.plugin(EconomyService as never, { autoSync: false, databaseFile: '' } as never)
    try {
      await expect(economyFiber.await()).rejects.toThrow(/no databaseFile configured/u)
    } finally {
      await ormFiber.dispose()
      await shared.destroy()
    }
  })
})
