/**
 * The character business suite on the atomic surface: state reads, rest, the one-time starter
 * package and the studio/contract flows. The material, crafting, equipment and player-market
 * suites were removed in Phase B1 with their write paths; settlement cases live in
 * `settlement.spec.ts`, where the business relation and the ledger are asserted directly.
 *
 * 原子面上的角色业务套件：状态读取、休息、一次性起步包与工作室/合同流程。材料、制作、装备与玩家市场套件已在
 * Phase B1 随写路径移除；结算用例位于 `settlement.spec.ts`，直接断言业务关系与账本。
 *
 * @module @veren/game-character/tests/character
 */
import { describe, expect, it } from 'vitest'
import { DataSource } from '@veren/orm'
import '../../../packages/orm/src/driver/sqlite.ts'
import { SERVER_CATALOG } from '../src/catalog.ts'
import { CHARACTER_ENTITIES, CharacterSchema, ProficiencySchema } from '../src/entities.ts'
import { CharacterReads } from '../src/read-actions.ts'
import { restWithin } from '../src/rest-actions.ts'
import { StudioBook } from '../src/studio.ts'
import { AtomicWriter } from '../src/tx.ts'
import { GameWallet } from '../src/wallet.ts'
import { grantStarterPackage } from '../src/state-actions.ts'

/** The services one case may use. 一个用例可用的服务。 */
interface Booted {
  readonly writer: AtomicWriter
  readonly reads: CharacterReads
  readonly studios: StudioBook
  create(personId: string, profession: string): Promise<void>
  fund(personId: string, amount: number): Promise<void>
  dispose(): Promise<void>
}

/** Boot every book over one fresh in-memory database. 在同一个全新内存库上启动全部簿。 */
async function boot(): Promise<Booted> {
  const source = new DataSource({ type: 'sqlite', entities: [...CHARACTER_ENTITIES], synchronize: true })
  await source.initialize()
  const wallet = new GameWallet(source)
  const writer = new AtomicWriter(source, wallet)
  return {
    writer,
    reads: new CharacterReads(writer),
    studios: new StudioBook(source, wallet),
    create: async (personId, profession) => {
      await source.manager.transaction(async manager => {
        await manager.getRepository(CharacterSchema).save({
          person_id: personId, name: personId, profession, energy: 80, focus: 500, credit: 100, mood: 60,
          create_time: Date.now(), update_time: Date.now(),
        })
        await manager.getRepository(ProficiencySchema).save({ person_id: personId, profession, value: 0 })
      })
    },
    fund: async (personId, amount) => {
      await wallet.issue(personId, amount, `issue:${personId}:${String(Date.now())}`)
    },
    dispose: async () => { await source.destroy() },
  }
}

describe('state and starter', () => {
  it('starts a character with the public numbers and no equipment or inventory', async () => {
    const booted = await boot()
    try {
      await booted.create('person-a', 'engineer')
      const state = await booted.reads.state('person-a')
      expect(state.attributes).toEqual({ energy: 80, focus: 500, credit: 100, mood: 60 })
      expect(state).not.toHaveProperty('inventory')
      expect(state).not.toHaveProperty('equipment')
    } finally {
      await booted.dispose()
    }
  })

  it('rests inside the public bound and reports the same state to readers', async () => {
    const booted = await boot()
    try {
      await booted.create('person-a', 'engineer')
      const rested = await restWithin(booted.writer, 'person-a', 3)
      expect(rested.attributes.energy).toBe(100)
      expect((await booted.reads.state('person-a')).attributes.energy).toBe(100)
    } finally {
      await booted.dispose()
    }
  })

  it('replays the starter package without minting a second one', async () => {
    const booted = await boot()
    try {
      await booted.create('person-a', 'researcher')
      const first = await grantStarterPackage(booted.writer, 'person-a', 'starter-1')
      expect(first).not.toHaveProperty('inventory')
      expect((await booted.reads.wallet('person-a')).available).toBe(SERVER_CATALOG.starterVc)
      const again = await grantStarterPackage(booted.writer, 'person-a', 'starter-1')
      expect(again).not.toHaveProperty('inventory')
      expect((await booted.reads.wallet('person-a')).available).toBe(SERVER_CATALOG.starterVc)
    } finally {
      await booted.dispose()
    }
  })
})

describe('studios', () => {
  it('escrows, splits and settles a contract in one transaction', async () => {
    const booted = await boot()
    try {
      for (const person of ['organizer', 'worker', 'reviewer']) await booted.create(person, 'engineer')
      await booted.fund('organizer', 200)
      const created = await booted.studios.createStudio('organizer', 'Builders', 'req-studio')
      await booted.studios.addMember(created.studio.id, 'organizer', 'worker', 'worker')
      await booted.studios.addMember(created.studio.id, 'organizer', 'reviewer', 'reviewer')
      await booted.studios.contribute(created.studio.id, 'organizer', 100, 'req-contribute')
      const contract = await booted.studios.createContract({
        studioId: created.studio.id, title: 'build', organizer: 'organizer', worker: 'worker', reviewer: 'reviewer',
        totalVc: 50, workerBps: 5_000, reviewerBps: 2_000,
      }, 'req-contract')
      await booted.studios.fundContract(contract.id, 'organizer', 'req-fund')
      await booted.studios.acceptContract(contract.id, 'worker')
      const settled = await booted.studios.settleContract(contract.id, 'reviewer', true, 'req-settle')
      expect(settled.status).toBe('settled')
      expect((await booted.reads.wallet('worker')).available).toBe(25)
      expect((await booted.reads.wallet('reviewer')).available).toBe(10)
    } finally {
      await booted.dispose()
    }
  })

  it('refuses an outsider and a worker who tries to settle', async () => {
    const booted = await boot()
    try {
      for (const person of ['organizer', 'worker', 'reviewer', 'outsider']) await booted.create(person, 'engineer')
      await booted.fund('organizer', 60)
      const created = await booted.studios.createStudio('organizer', 'Builders', 'req-studio-2')
      await booted.studios.addMember(created.studio.id, 'organizer', 'worker', 'worker')
      await booted.studios.addMember(created.studio.id, 'organizer', 'reviewer', 'reviewer')
      await expect(booted.studios.contribute(created.studio.id, 'outsider', 5, 'req-x')).rejects.toMatchObject({ code: 'GAME_FORBIDDEN' })
      const contract = await booted.studios.createContract({
        studioId: created.studio.id, title: 'build', organizer: 'organizer', worker: 'worker', reviewer: 'reviewer',
        totalVc: 40, workerBps: 5_000, reviewerBps: 2_000,
      }, 'req-contract-2')
      await booted.studios.fundContract(contract.id, 'organizer', 'req-fund-2')
      await booted.studios.acceptContract(contract.id, 'worker')
      await expect(booted.studios.settleContract(contract.id, 'worker', true, 'req-set-x')).rejects.toMatchObject({ code: 'GAME_NOT_OWNER' })
      const refunded = await booted.studios.settleContract(contract.id, 'reviewer', false, 'req-settle-2')
      expect(refunded.status).toBe('refunded')
      expect((await booted.reads.wallet('organizer')).available).toBe(60)
    } finally {
      await booted.dispose()
    }
  })
})
