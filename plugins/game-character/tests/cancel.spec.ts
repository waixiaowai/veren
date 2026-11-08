/**
 * Player cancellation on the character side: a cancel is neither a failure nor a
 * success — it pays nothing, spends no energy, raises no proficiency and appends one
 * cancellation fact. A quest returns to `open` so it can be taken again; a funded or
 * accepted contract refunds its escrow to the organizer; a project keeps its open state.
 * Anything that already has a delivery refuses cancellation, so real work is never
 * deleted, and a repeated cancel is idempotent.
 *
 * 角色侧的玩家取消：取消既不是失败也不是成功——不付款、不耗精力、不升熟练度，只追加一条取消事实。
 * 委托回到 `open` 可再次接取；已注资或已接受合同把托管全额退回组织者；项目保持开放。已有交付的业务拒绝
 * 取消，因此真实成果绝不被删除；重复取消幂等。
 *
 * @module @veren/game-character/tests/cancel
 */

import { afterEach, describe, expect, it } from 'vitest'
import { DataSource } from '@veren/orm'
import '../../../packages/orm/src/driver/sqlite.ts'
import {
  CHARACTER_ENTITIES, CancellationSchema, CharacterSchema, ProficiencySchema, ProjectSchema, QuestStateSchema,
} from '../src/entities.ts'
import { cancelProjectWithin, cancelQuestWithin } from '../src/account-surface.ts'
import { SettlementBook } from '../src/settle.ts'
import { escrowAccount, StudioBook } from '../src/studio.ts'
import { AtomicWriter } from '../src/tx.ts'
import { GameWallet } from '../src/wallet.ts'

const QUEST = 'quest-first-summary'
const sources: DataSource[] = []

afterEach(async () => {
  for (const source of sources.splice(0)) await source.destroy()
})

/** One booted character store over an in-memory database. 建在内存库上的角色存储。 */
interface Harness {
  readonly source: DataSource
  readonly writer: AtomicWriter
  readonly wallet: GameWallet
  readonly studios: StudioBook
  readonly settlements: SettlementBook
  create(personId: string, profession: string): Promise<void>
  take(personId: string, questId: string, at: number): Promise<void>
  project(id: string, owner: string): Promise<void>
  fund(accountId: string, amount: number, key: string): Promise<void>
  balance(accountId: string): Promise<number>
  facts(): Promise<readonly { readonly kind: string; readonly business_id: string; readonly goal_id: string }[]>
  dispose(): Promise<void>
}

/** Boot every book over one fresh in-memory database. 在一个全新内存库上启动全部簿。 */
async function boot(): Promise<Harness> {
  const source = new DataSource({ type: 'sqlite', entities: [...CHARACTER_ENTITIES], synchronize: true })
  await source.initialize()
  sources.push(source)
  const wallet = new GameWallet(source)
  const writer = new AtomicWriter(source, wallet)
  const studios = new StudioBook(source, wallet)
  return {
    source, writer, wallet, studios,
    settlements: new SettlementBook(writer),
    create: async (personId, profession) => {
      await source.manager.getRepository(CharacterSchema).save({
        person_id: personId, name: personId, profession, energy: 80, focus: 500, credit: 100, mood: 60,
        create_time: Date.now(), update_time: Date.now(),
      })
      await source.manager.getRepository(ProficiencySchema).save({ person_id: personId, profession, value: 0 })
    },
    take: async (personId, questId, at) => {
      await source.manager.getRepository(QuestStateSchema).save({ person_id: personId, quest_id: questId, status: 'taken', update_time: at })
    },
    project: async (id, owner) => {
      await source.manager.getRepository(ProjectSchema).save({
        id, owner, title: 'notes', kind: 'run', workspace: '', acceptance_json: [], status: 'open',
        create_time: 0, update_time: 0,
      })
    },
    fund: async (accountId, amount, key) => { await wallet.issue(accountId, amount, key) },
    balance: async accountId => (await wallet.balanceOf(accountId)).available,
    facts: async () => await source.manager.getRepository(CancellationSchema).find(),
    dispose: async () => { await source.destroy() },
  }
}

/** Build one settlement delivery payload. 构造一条结算投递载荷。 */
function delivery(over: Readonly<Record<string, string>> = {}): Readonly<Record<string, string>> {
  return { runId: 'run-1', goalId: 'goal-1', worker: 'worker-a', questId: '', contractId: '', projectId: '', reviewer: '', passed: 'false', workspace: '', evidence: 'checked: ok', ...over }
}

/** Build one funded contract and return its id and escrow owner. 构造一份已注资合同并返回 id 与托管方。 */
async function fundedContract(harness: Harness): Promise<{ contractId: string }> {
  for (const person of ['organizer', 'worker', 'reviewer']) await harness.create(person, 'engineer')
  await harness.fund('organizer', 200, 'issue:organizer')
  const studio = await harness.studios.createStudio('organizer', 'Builders', 'req-studio')
  for (const [person, role] of [['worker', 'worker'], ['reviewer', 'reviewer']] as const) {
    await harness.studios.addMember(studio.studio.id, 'organizer', person, role)
  }
  const contract = await harness.studios.createContract({
    studioId: studio.studio.id, title: 'build', organizer: 'organizer', worker: 'worker', reviewer: 'reviewer',
    totalVc: 50, workerBps: 5_000, reviewerBps: 3_000,
  }, 'req-contract')
  await harness.studios.fundContract(contract.id, 'organizer', 'req-fund')
  return { contractId: contract.id }
}

describe('quest cancellation', () => {
  it('cancels a taken quest back to open, writes one fact and is idempotent', async () => {
    const harness = await boot()
    try {
      await harness.create('worker-a', 'researcher')
      await harness.take('worker-a', QUEST, 1_000)
      const first = await cancelQuestWithin(harness.writer, 'worker-a', QUEST, 'changed my mind')
      expect(first).toEqual({ status: 'open', cancelled: true })
      expect((await harness.source.manager.getRepository(QuestStateSchema).findOneBy({ person_id: 'worker-a', quest_id: QUEST }))?.status).toBe('open')
      const again = await cancelQuestWithin(harness.writer, 'worker-a', QUEST, 'changed my mind')
      expect(again.cancelled).toBe(false)
      const facts = await harness.facts()
      expect(facts).toHaveLength(1)
      expect(facts[0]).toMatchObject({ kind: 'quest', business_id: `${QUEST}@worker-a` })
    } finally {
      await harness.dispose()
    }
  })

  it('lets the same character take the cancelled quest again and cancel the new claim', async () => {
    const harness = await boot()
    try {
      await harness.create('worker-a', 'researcher')
      await harness.take('worker-a', QUEST, 1_000)
      await cancelQuestWithin(harness.writer, 'worker-a', QUEST, 'first')
      await harness.take('worker-a', QUEST, 2_000)
      const second = await cancelQuestWithin(harness.writer, 'worker-a', QUEST, 'second')
      expect(second.cancelled).toBe(true)
      expect(await harness.facts()).toHaveLength(2)
    } finally {
      await harness.dispose()
    }
  })

  it('refuses to cancel a quest that already has a delivery', async () => {
    const harness = await boot()
    try {
      await harness.create('worker-a', 'researcher')
      await harness.take('worker-a', QUEST, 1_000)
      await harness.fund('system:treasury', 100, 'issue:treasury')
      await harness.settlements.settle(delivery({ questId: QUEST, passed: 'true' }))
      await expect(cancelQuestWithin(harness.writer, 'worker-a', QUEST, 'too late'))
        .rejects.toMatchObject({ code: 'GAME_CONFLICT' })
      expect((await harness.source.manager.getRepository(QuestStateSchema).findOneBy({ person_id: 'worker-a', quest_id: QUEST }))?.status).toBe('completed')
      expect(await harness.facts()).toHaveLength(0)
    } finally {
      await harness.dispose()
    }
  })

  it('refuses a quest another character never took', async () => {
    const harness = await boot()
    try {
      await harness.create('worker-b', 'researcher')
      await expect(cancelQuestWithin(harness.writer, 'worker-b', QUEST, 'mine'))
        .rejects.toMatchObject({ code: 'GAME_NOT_FOUND' })
    } finally {
      await harness.dispose()
    }
  })
})

describe('contract cancellation', () => {
  it('refunds the whole escrow to the organizer and cancels once', async () => {
    const harness = await boot()
    try {
      const { contractId } = await fundedContract(harness)
      expect(await harness.balance(escrowAccount(contractId))).toBe(50)
      const cancelled = await harness.studios.cancelContract(contractId, 'organizer', 'abort')
      expect(cancelled.status).toBe('cancelled')
      expect(await harness.balance('organizer')).toBe(200)
      expect(await harness.balance(escrowAccount(contractId))).toBe(0)
      const again = await harness.studios.cancelContract(contractId, 'organizer', 'abort')
      expect(again.status).toBe('cancelled')
      expect(await harness.facts()).toHaveLength(1)
      expect((await harness.facts())[0]).toMatchObject({ kind: 'contract', business_id: contractId })
    } finally {
      await harness.dispose()
    }
  })

  it('refuses a non-organizer and a contract that already settled', async () => {
    const harness = await boot()
    try {
      const { contractId } = await fundedContract(harness)
      await expect(harness.studios.cancelContract(contractId, 'worker', 'mine')).rejects.toMatchObject({ code: 'GAME_NOT_OWNER' })
      await harness.studios.acceptContract(contractId, 'worker')
      await harness.settlements.settle(delivery({ contractId, worker: 'worker', reviewer: 'reviewer', passed: 'true' }))
      await expect(harness.studios.cancelContract(contractId, 'organizer', 'too late')).rejects.toMatchObject({ code: 'GAME_CONFLICT' })
      expect((await harness.studios.contract(contractId))?.status).toBe('settled')
      expect(await harness.balance('worker')).toBe(25)
    } finally {
      await harness.dispose()
    }
  })
})

describe('project cancellation', () => {
  it('keeps the project open, writes a fact and refuses a delivered project', async () => {
    const harness = await boot()
    try {
      await harness.create('worker-a', 'researcher')
      await harness.project('project-1', 'worker-a')
      const released = await cancelProjectWithin(harness.writer, 'worker-a', 'project-1', 'abort')
      expect(released).toEqual({ status: 'open', cancelled: true })
      expect((await harness.source.manager.getRepository(ProjectSchema).findOneBy({ id: 'project-1' }))?.status).toBe('open')
      expect((await harness.facts())[0]).toMatchObject({ kind: 'project', business_id: 'project-1' })
      const delivered = await boot()
      try {
        await delivered.create('worker-a', 'researcher')
        await delivered.project('project-2', 'worker-a')
        await delivered.settlements.settle(delivery({ projectId: 'project-2', passed: 'true' }))
        await expect(cancelProjectWithin(delivered.writer, 'worker-a', 'project-2', 'too late'))
          .rejects.toMatchObject({ code: 'GAME_CONFLICT' })
      } finally {
        await delivered.dispose()
      }
    } finally {
      await harness.dispose()
    }
  })
})

describe('cancellation consequences', () => {
  it('moves no energy, credit, proficiency or wallet of the character', async () => {
    const harness = await boot()
    try {
      await harness.create('worker-a', 'researcher')
      await harness.take('worker-a', QUEST, 1_000)
      await cancelQuestWithin(harness.writer, 'worker-a', QUEST, 'abort')
      const state = await harness.writer.stateOf('worker-a')
      expect(state.attributes).toEqual({ energy: 80, focus: 500, credit: 100, mood: 60 })
      expect(state.proficiency['researcher']).toBe(0)
      expect(await harness.balance('worker-a')).toBe(0)
    } finally {
      await harness.dispose()
    }
  })

  it('releases a stopped goal business once and records the goal id', async () => {
    const harness = await boot()
    try {
      await harness.create('worker-a', 'researcher')
      await harness.take('worker-a', QUEST, 1_000)
      const released = await harness.settlements.cancelBusinessForGoal('worker-a', { questId: QUEST }, 'goal stopped', 'goal-1')
      expect(released).toEqual([`quest:${QUEST}`])
      expect((await harness.facts())[0]?.goal_id).toBe('goal-1')
      const again = await harness.settlements.cancelBusinessForGoal('worker-a', { questId: QUEST }, 'goal stopped', 'goal-1')
      expect(again).toEqual([])
    } finally {
      await harness.dispose()
    }
  })

  it('keeps the business untouched when it already has a delivery', async () => {
    const harness = await boot()
    try {
      await harness.create('worker-a', 'researcher')
      await harness.take('worker-a', QUEST, 1_000)
      await harness.fund('system:treasury', 100, 'issue:treasury')
      await harness.settlements.settle(delivery({ questId: QUEST, passed: 'true' }))
      const released = await harness.settlements.cancelBusinessForGoal('worker-a', { questId: QUEST }, 'goal stopped', 'goal-2')
      expect(released).toEqual([])
      expect((await harness.source.manager.getRepository(QuestStateSchema).findOneBy({ person_id: 'worker-a', quest_id: QUEST }))?.status).toBe('completed')
    } finally {
      await harness.dispose()
    }
  })
})
