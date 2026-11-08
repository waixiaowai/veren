/**
 * Settlement truth on a real file-backed store: a reward is paid only when the real
 * business relation allows it, exactly once per business key, and a restart or an
 * outage replays the same settlement. Each case attacks one accepted shortcut.
 * 真实文件库上的结算真实性：只有真实业务关系允许才付款，每个业务键恰好一次，重启或中断只会重放；每条用例攻击一个捷径。
 */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DataSource } from '@veren/orm'
import '../../../packages/orm/src/driver/sqlite.ts'
import {
  CHARACTER_ENTITIES, CharacterSchema, ProficiencySchema, ProjectSchema, QuestStateSchema, SettlementSchema,
} from '../src/entities.ts'
import { SettlementBook } from '../src/settle.ts'
import { SETTLE_RULE_VERSION } from '../src/settlement.ts'
import { escrowAccount, StudioBook } from '../src/studio.ts'
import { AtomicWriter } from '../src/tx.ts'
import { GameWallet } from '../src/wallet.ts'

const QUEST = 'quest-first-summary'
const temporary: string[] = []

afterEach(async () => {
  for (const directory of temporary.splice(0)) await rm(directory, { recursive: true, force: true })
})

/** One booted character store over one file database. 建在一个文件库上的角色存储。 */
interface Harness {
  readonly source: DataSource
  readonly writer: AtomicWriter
  readonly wallet: GameWallet
  readonly studios: StudioBook
  readonly settlements: SettlementBook
  readonly file: string
  create(personId: string, profession: string): Promise<void>
  take(personId: string, questId: string): Promise<void>
  fund(accountId: string, amount: number, key: string): Promise<void>
  balance(accountId: string): Promise<number>
  restart(): Promise<Harness>
  dispose(): Promise<void>
}

/** Open one file-backed data source. 打开一个文件型数据源。 */
async function openSource(file: string): Promise<DataSource> {
  const source = new DataSource({ type: 'sqlite', filename: file, entities: [...CHARACTER_ENTITIES], synchronize: true })
  await source.initialize()
  return source
}

/** Build every book over one source. 在一个数据源上构建全部簿。 */
function harnessOf(source: DataSource, file: string): Harness {
  const wallet = new GameWallet(source)
  const writer = new AtomicWriter(source, wallet)
  const studios = new StudioBook(source, wallet)
  return {
    source, writer, wallet, studios, file,
    // Production shape: the settlement book builds its own studio book over the same source. 生产形态：结算簿在同一数据源上自建工作室簿。
    settlements: new SettlementBook(writer),
    create: async (personId, profession) => {
      await source.manager.getRepository(CharacterSchema).save({
        person_id: personId, name: personId, profession, energy: 80, focus: 500, credit: 100, mood: 60,
        create_time: Date.now(), update_time: Date.now(),
      })
      await source.manager.getRepository(ProficiencySchema).save({ person_id: personId, profession, value: 0 })
    },
    take: async (personId, questId) => {
      await source.manager.getRepository(QuestStateSchema).save({ person_id: personId, quest_id: questId, status: 'taken', update_time: Date.now() })
    },
    fund: async (accountId, amount, key) => { await wallet.issue(accountId, amount, key) },
    balance: async accountId => (await wallet.balanceOf(accountId)).available,
    restart: async () => { await source.destroy(); return harnessOf(await openSource(file), file) },
    dispose: async () => { await source.destroy() },
  }
}

/** Boot one fresh character store. 启动一个全新的角色存储。 */
async function boot(): Promise<Harness> {
  const directory = await mkdtemp(join(tmpdir(), 'game-settle-'))
  temporary.push(directory)
  const file = join(directory, 'character.sqlite')
  return harnessOf(await openSource(file), file)
}

/** Build one delivery payload, with the business fields a case names. 构造一条投递载荷并覆盖用例点名的业务字段。 */
function delivery(over: Readonly<Record<string, string>> = {}): Readonly<Record<string, string>> {
  return { runId: 'run-1', goalId: 'goal-1', worker: 'worker-a', questId: '', contractId: '', projectId: '', reviewer: '', passed: 'false', workspace: '', evidence: 'checked: ok', ...over }
}

/** Read every settlement ledger row. 读取全部结算账本行。 */
async function ledgerRows(harness: Harness) {
  return await harness.source.manager.getRepository(SettlementSchema).find()
}

/** Build one funded and accepted contract with fixed splits. 构造一份已注资、已接受且分成固定的合同。 */
async function acceptedContract(harness: Harness): Promise<{ contractId: string; workerShare: number; reviewerShare: number }> {
  for (const person of ['organizer', 'worker', 'reviewer']) await harness.create(person, 'engineer')
  await harness.fund('organizer', 200, 'issue:organizer')
  const studio = await harness.studios.createStudio('organizer', 'Builders', 'req-studio')
  await harness.studios.addMember(studio.studio.id, 'organizer', 'worker', 'worker')
  await harness.studios.addMember(studio.studio.id, 'organizer', 'reviewer', 'reviewer')
  const contract = await harness.studios.createContract({
    studioId: studio.studio.id, title: 'build', organizer: 'organizer', worker: 'worker', reviewer: 'reviewer',
    totalVc: 50, workerBps: 5_000, reviewerBps: 3_000,
  }, 'req-contract')
  await harness.studios.fundContract(contract.id, 'organizer', 'req-fund')
  await harness.studios.acceptContract(contract.id, 'worker')
  return { contractId: contract.id, workerShare: 25, reviewerShare: 15 }
}

describe('quest settlement', () => {
  it('pays one taken quest once per business key and refuses a second run id', async () => {
    const harness = await boot()
    try {
      await harness.create('worker-a', 'researcher')
      await harness.take('worker-a', QUEST)
      await harness.fund('system:treasury', 100, 'issue:treasury')
      const first = await harness.settlements.settle(delivery({ questId: QUEST, passed: 'true', evidence: 'a: 1\nb: 2' }))
      expect(first).toMatchObject({ kind: 'quest', success: true, rewardVc: 20 })
      expect(await harness.balance('worker-a')).toBe(20)
      const replay = await harness.settlements.settle(delivery({ questId: QUEST, passed: 'true', evidence: 'b: 2\na: 1' }))
      expect(replay).toEqual(first)
      await expect(harness.settlements.settle(delivery({ runId: 'run-2', questId: QUEST, passed: 'true' })))
        .rejects.toMatchObject({ code: 'GAME_SETTLE_CONFLICT' })
      expect(await harness.balance('worker-a')).toBe(20)
      const ledger = await ledgerRows(harness)
      expect(ledger).toHaveLength(1)
      expect(ledger[0]).toMatchObject({
        kind: 'quest', business_id: `${QUEST}@worker-a`, run_id: 'run-1', goal_id: 'goal-1', worker: 'worker-a',
        rule_version: SETTLE_RULE_VERSION,
      })
      expect(Number(ledger[0]?.passed)).toBe(1)
      expect(ledger[0]?.evidence_hash).toHaveLength(32)
    } finally {
      await harness.dispose()
    }
  })

  it('lets two characters each finish the same world quest once', async () => {
    const harness = await boot()
    try {
      await harness.create('worker-a', 'researcher')
      await harness.create('worker-b', 'researcher')
      await harness.take('worker-a', QUEST)
      await harness.take('worker-b', QUEST)
      await harness.fund('system:treasury', 100, 'issue:treasury')
      const first = await harness.settlements.settle(delivery({ questId: QUEST, passed: 'true', evidence: 'a: 1' }))
      const second = await harness.settlements.settle(delivery({
        runId: 'run-b', goalId: 'goal-b', questId: QUEST, worker: 'worker-b', passed: 'true', evidence: 'b: 1',
      }))
      expect(first.rewardVc).toBe(20)
      expect(second.rewardVc).toBe(20)
      expect(await harness.balance('worker-a')).toBe(20)
      expect(await harness.balance('worker-b')).toBe(20)
      const ledger = await ledgerRows(harness)
      expect(ledger).toHaveLength(2)
      expect(new Set(ledger.map(row => row.business_id))).toEqual(new Set([`${QUEST}@worker-a`, `${QUEST}@worker-b`]))
    } finally {
      await harness.dispose()
    }
  })

  it('refuses a quest the worker never took and a forged worker who does not own it', async () => {
    const harness = await boot()
    try {
      await harness.create('worker-a', 'researcher')
      await harness.create('worker-b', 'researcher')
      await harness.fund('system:treasury', 100, 'issue:treasury')
      await expect(harness.settlements.settle(delivery({ questId: QUEST, passed: 'true' })))
        .rejects.toMatchObject({ code: 'GAME_NOT_FOUND' })
      await harness.take('worker-a', QUEST)
      await expect(harness.settlements.settle(delivery({ questId: QUEST, worker: 'worker-b', passed: 'true' })))
        .rejects.toMatchObject({ code: 'GAME_NOT_FOUND' })
      expect(await harness.balance('worker-a')).toBe(0)
      expect(await harness.balance('worker-b')).toBe(0)
      expect(await ledgerRows(harness)).toHaveLength(0)
    } finally {
      await harness.dispose()
    }
  })

  it('refuses the same run with the opposite verdict instead of returning the old result', async () => {
    const harness = await boot()
    try {
      await harness.create('worker-a', 'researcher')
      await harness.take('worker-a', QUEST)
      await harness.fund('system:treasury', 100, 'issue:treasury')
      const failed = await harness.settlements.settle(delivery({ questId: QUEST, passed: 'false' }))
      expect(failed.rewardVc).toBe(0)
      await expect(harness.settlements.settle(delivery({ questId: QUEST, passed: 'true' })))
        .rejects.toMatchObject({ code: 'GAME_SETTLE_CONFLICT' })
      expect(await harness.balance('worker-a')).toBe(0)
      expect((await harness.writer.stateOf('worker-a')).proficiency['researcher']).toBe(0)
    } finally {
      await harness.dispose()
    }
  })

  it('replays a failed run as failed, unpaid and unpromoted after a restart', async () => {
    let harness = await boot()
    try {
      await harness.create('worker-a', 'researcher')
      await harness.take('worker-a', QUEST)
      const payload = delivery({ questId: QUEST, passed: 'false', evidence: 'missing: summary.md' })
      const first = await harness.settlements.settle(payload)
      const energyAfter = (await harness.writer.stateOf('worker-a')).attributes.energy
      harness = await harness.restart()
      expect(await harness.settlements.settle(payload)).toEqual(first)
      expect(await harness.balance('worker-a')).toBe(0)
      expect((await harness.writer.stateOf('worker-a')).attributes.energy).toBe(energyAfter)
      expect((await harness.writer.stateOf('worker-a')).proficiency['researcher']).toBe(0)
      const ledger = await ledgerRows(harness)
      expect(ledger).toHaveLength(1)
      expect(Number(ledger[0]?.passed)).toBe(0)
    } finally {
      await harness.dispose()
    }
  })

  it('settles exactly once across a character-store outage and recovery', async () => {
    const harness = await boot()
    let recovered: Harness | undefined
    try {
      await harness.create('worker-a', 'researcher')
      await harness.take('worker-a', QUEST)
      await harness.fund('system:treasury', 100, 'issue:treasury')
      const payload = delivery({ questId: QUEST, passed: 'true' })
      await harness.source.destroy()
      await expect(harness.settlements.settle(payload)).rejects.toThrow()
      recovered = harnessOf(await openSource(harness.file), harness.file)
      expect((await recovered.settlements.settle(payload)).rewardVc).toBe(20)
      expect((await recovered.settlements.settle(payload)).rewardVc).toBe(20)
      expect(await recovered.balance('worker-a')).toBe(20)
      expect(await ledgerRows(recovered)).toHaveLength(1)
    } finally {
      await recovered?.dispose()
      await harness.dispose()
    }
  })
})
describe('contract settlement', () => {
  it('pays the agreed splits from escrow and clears the escrow account', async () => {
    const harness = await boot()
    try {
      const { contractId, workerShare, reviewerShare } = await acceptedContract(harness)
      const result = await harness.settlements.settle(delivery({ contractId, worker: 'worker', passed: 'true', reviewer: 'reviewer' }))
      expect(result).toMatchObject({ kind: 'contract', success: true })
      expect(await harness.balance('worker')).toBe(workerShare)
      expect(await harness.balance('reviewer')).toBe(reviewerShare)
      expect(await harness.balance('organizer')).toBe(160)
      expect(await harness.balance(escrowAccount(contractId))).toBe(0)
      expect((await harness.studios.contract(contractId))?.status).toBe('settled')
    } finally {
      await harness.dispose()
    }
  })

  it('refunds the whole escrow to the organizer when the work failed', async () => {
    const harness = await boot()
    try {
      const { contractId } = await acceptedContract(harness)
      await harness.settlements.settle(delivery({ contractId, worker: 'worker', passed: 'false' }))
      expect(await harness.balance('worker')).toBe(0)
      expect(await harness.balance('reviewer')).toBe(0)
      expect(await harness.balance('organizer')).toBe(200)
      expect(await harness.balance(escrowAccount(contractId))).toBe(0)
      expect((await harness.studios.contract(contractId))?.status).toBe('refunded')
    } finally {
      await harness.dispose()
    }
  })

  it('refuses a forged worker but not the named reviewer and an unaccepted contract', async () => {
    const harness = await boot()
    try {
      for (const person of ['organizer', 'worker', 'reviewer']) await harness.create(person, 'engineer')
      await harness.fund('organizer', 200, 'issue:organizer')
      const studio = await harness.studios.createStudio('organizer', 'Builders', 'req-studio')
      await harness.studios.addMember(studio.studio.id, 'organizer', 'worker', 'worker')
      await harness.studios.addMember(studio.studio.id, 'organizer', 'reviewer', 'reviewer')
      const contract = await harness.studios.createContract({
        studioId: studio.studio.id, title: 'build', organizer: 'organizer', worker: 'worker', reviewer: 'reviewer',
        totalVc: 50, workerBps: 5_000, reviewerBps: 3_000,
      }, 'req-contract')
      await harness.studios.fundContract(contract.id, 'organizer', 'req-fund')
      await expect(harness.settlements.settle(delivery({ contractId: contract.id, worker: 'worker', passed: 'true' })))
        .rejects.toMatchObject({ code: 'GAME_ALREADY_SETTLED' })
      await harness.studios.acceptContract(contract.id, 'worker')
      await expect(harness.settlements.settle(delivery({ contractId: contract.id, worker: 'organizer', passed: 'true' })))
        .rejects.toMatchObject({ code: 'GAME_NOT_OWNER' })
      await expect(harness.settlements.settle(delivery({ contractId: contract.id, worker: 'worker', reviewer: 'organizer', passed: 'true' })))
        .rejects.toMatchObject({ code: 'GAME_NOT_OWNER' })
      expect(await harness.balance(escrowAccount(contract.id))).toBe(50)
    } finally {
      await harness.dispose()
    }
  })
})

describe('project settlement', () => {
  /** Persist one open autonomous project. 落盘一个开放的自主项目。 */
  async function project(harness: Harness, id: string, owner: string): Promise<void> {
    await harness.source.manager.getRepository(ProjectSchema).save({
      id, owner, title: 'notes', kind: 'run', workspace: '', acceptance_json: [], status: 'open',
      create_time: 0, update_time: 0,
    })
  }

  it('completes an open project owned by the worker and refuses a forged owner', async () => {
    const harness = await boot()
    try {
      await harness.create('worker-a', 'researcher')
      await project(harness, 'project-1', 'worker-a')
      await project(harness, 'project-2', 'worker-b')
      await expect(harness.settlements.settle(delivery({ projectId: 'project-2', passed: 'true' })))
        .rejects.toMatchObject({ code: 'GAME_NOT_OWNER' })
      const result = await harness.settlements.settle(delivery({ projectId: 'project-1', passed: 'true' }))
      expect(result).toMatchObject({ kind: 'project', success: true })
      expect((await harness.source.manager.getRepository(ProjectSchema).findOneBy({ id: 'project-1' }))?.status).toBe('completed')
      await expect(harness.settlements.settle(delivery({ runId: 'run-2', projectId: 'project-1', passed: 'true' })))
        .rejects.toMatchObject({ code: 'GAME_SETTLE_CONFLICT' })
    } finally {
      await harness.dispose()
    }
  })
})
