/**
 * The starter package is a database fact, not a journal key: one row per person in
 * `game_starter_grants`, so replaying with another request id mints nothing and the
 * wallet and inventory stay exactly as they were.
 *
 * 起步包是数据库事实，不是日志键：`game_starter_grants` 每人一行，因此换 requestId 重放不会铸造任何东西，
 * 钱包与库存保持原样。
 *
 * @module @veren/game-character/tests/starter-grant
 */

import { describe, expect, it } from 'vitest'
import { DataSource } from '@veren/orm'
import '../../../packages/orm/src/driver/sqlite.ts'
import { SERVER_CATALOG } from '../src/catalog.ts'
import {
  CHARACTER_ENTITIES, CharacterSchema, ProficiencySchema, StarterGrantSchema,
} from '../src/entities.ts'
import { grantStarterPackage } from '../src/state-actions.ts'
import { AtomicWriter } from '../src/tx.ts'
import { GameWallet } from '../src/wallet.ts'

/** One fresh in-memory deployment. 一个全新的内存部署。 */
interface Booted {
  readonly source: DataSource
  readonly writer: AtomicWriter
  create(personId: string): Promise<void>
  dispose(): Promise<void>
}

/** Boot one fresh in-memory database with a character row. 在全新内存库上启动并写入一行角色。 */
async function boot(): Promise<Booted> {
  const source = new DataSource({ type: 'sqlite', entities: [...CHARACTER_ENTITIES], synchronize: true })
  await source.initialize()
  const wallet = new GameWallet(source)
  return {
    source,
    writer: new AtomicWriter(source, wallet),
    create: async personId => {
      const now = Date.now()
      await source.manager.getRepository(CharacterSchema).save({
        person_id: personId, name: personId, profession: 'researcher', energy: 80, focus: 500, credit: 100, mood: 60,
        create_time: now, update_time: now,
      })
      await source.manager.getRepository(ProficiencySchema).save({ person_id: personId, profession: 'researcher', value: 0 })
    },
    dispose: async () => { await source.destroy() },
  }
}

/** Read the wallet balance of one person. 读一个人的钱包余额。 */
async function balanceOf(booted: Booted, personId: string): Promise<number> {
  return (await booted.writer.wallet.balanceOf(personId)).available
}

/** Count the grant rows one person holds. 数一个人持有的授予行。 */
async function grantsOf(booted: Booted, personId: string): Promise<number> {
  const rows = await booted.source.manager.getRepository(StarterGrantSchema).findBy({ person_id: personId })
  return rows.length
}

describe('starter package uniqueness', () => {
  it('grants exactly once even when a second request id replays the action', async () => {
    const booted = await boot()
    try {
      await booted.create('person-a')
      await grantStarterPackage(booted.writer, 'person-a', 'request-1')
      expect(await balanceOf(booted, 'person-a')).toBe(SERVER_CATALOG.starterVc)
      await expect(grantStarterPackage(booted.writer, 'person-a', 'request-2'))
        .rejects.toMatchObject({ code: 'GAME_CONFLICT' })
      expect(await balanceOf(booted, 'person-a')).toBe(SERVER_CATALOG.starterVc)
      const state = await booted.writer.stateOf('person-a')
      expect(state).not.toHaveProperty('inventory')
      expect(state).not.toHaveProperty('equipment')
      expect(await grantsOf(booted, 'person-a')).toBe(1)
    } finally {
      await booted.dispose()
    }
  })

  it('replays the very same request without minting a second package', async () => {
    const booted = await boot()
    try {
      await booted.create('person-a')
      const first = await grantStarterPackage(booted.writer, 'person-a', 'request-1')
      const replay = await grantStarterPackage(booted.writer, 'person-a', 'request-1')
      expect(replay.personId).toBe(first.personId)
      expect(await balanceOf(booted, 'person-a')).toBe(SERVER_CATALOG.starterVc)
      expect(await grantsOf(booted, 'person-a')).toBe(1)
    } finally {
      await booted.dispose()
    }
  })

  it('holds the one-grant rule in the primary key itself', async () => {
    const booted = await boot()
    try {
      await booted.create('person-a')
      await grantStarterPackage(booted.writer, 'person-a', 'request-1')
      const grants = booted.source.manager.getRepository(StarterGrantSchema)
      await expect(grants.insert({ person_id: 'person-a', create_time: Date.now() })).rejects.toThrow()
      expect(await grantsOf(booted, 'person-a')).toBe(1)
    } finally {
      await booted.dispose()
    }
  })

  it('grants different people independently', async () => {
    const booted = await boot()
    try {
      for (const personId of ['person-a', 'person-b']) {
        await booted.create(personId)
        await grantStarterPackage(booted.writer, personId, `request-${personId}`)
      }
      expect(await balanceOf(booted, 'person-a')).toBe(SERVER_CATALOG.starterVc)
      expect(await balanceOf(booted, 'person-b')).toBe(SERVER_CATALOG.starterVc)
      expect(await grantsOf(booted, 'person-a')).toBe(1)
      expect(await grantsOf(booted, 'person-b')).toBe(1)
    } finally {
      await booted.dispose()
    }
  })
})
