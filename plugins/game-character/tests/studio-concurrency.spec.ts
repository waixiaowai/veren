/**
 * Real-file contract concurrency: two independent connections and two studio books
 * race to fund and settle one contract. Funding twice moves escrow once, settling
 * twice closes the contract once (the conditional close refuses the loser), and the
 * one-shot settlement ledger keeps a single row.
 *
 * 真实文件合同并发：两个独立连接与两个工作室簿争抢同一份合同的注资与结算。注资两次只移动一次托管资金；
 * 结算两次只关闭一次（条件关闭拒绝输家）；一次性结算账本只有一行。
 */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DataSource } from '@veren/orm'
import { DEFAULT_SQLITE_PRAGMAS } from '@veren/orm/driver/sqlite'
import '@veren/orm/driver/sqlite'
import { CHARACTER_ENTITIES } from '../src/entities.ts'
import { StudioBook, escrowAccount } from '../src/studio.ts'
import { GameWallet } from '../src/wallet.ts'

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

/** One pair of independent connections and their studio books. 一对独立连接及其工作室簿。 */
interface Pair {
  readonly sourceA: DataSource
  readonly sourceB: DataSource
  readonly walletA: GameWallet
  readonly walletB: GameWallet
  readonly studiosA: StudioBook
  readonly studiosB: StudioBook
}

/** Open two independent connections over one temp file and boot both books. 在一个临时文件上开两个独立连接并启动两套簿。 */
async function bootPair(): Promise<Pair> {
  const dir = await mkdtemp(join(tmpdir(), 'game-studio-race-'))
  dirs.push(dir)
  const filename = join(dir, 'studio.sqlite')
  const sourceA = new DataSource({
    type: 'sqlite', filename, entities: [...CHARACTER_ENTITIES], synchronize: true, sqlitePragmas: DEFAULT_SQLITE_PRAGMAS,
  })
  await sourceA.initialize()
  const sourceB = new DataSource({
    type: 'sqlite', filename, entities: [...CHARACTER_ENTITIES], synchronize: false, sqlitePragmas: DEFAULT_SQLITE_PRAGMAS,
  })
  await sourceB.initialize()
  sources.push(sourceA, sourceB)
  const walletA = new GameWallet(sourceA)
  const walletB = new GameWallet(sourceB)
  return {
    sourceA, sourceB, walletA, walletB,
    studiosA: new StudioBook(sourceA, walletA), studiosB: new StudioBook(sourceB, walletB),
  }
}

/** Create one funded and accepted contract for the given total. 创建一份已注资、已接受的合同。 */
async function acceptedContract(pair: Pair, requestId: string): Promise<string> {
  await pair.walletA.issue('alice', 200, `seed-alice-${requestId}`)
  const studio = await pair.studiosA.createStudio('alice', 'Builders', `studio-${requestId}`)
  await pair.studiosA.addMember(studio.studio.id, 'alice', 'bob', 'worker')
  await pair.studiosA.addMember(studio.studio.id, 'alice', 'carol', 'reviewer')
  const contract = await pair.studiosA.createContract({
    studioId: studio.studio.id, title: 'build', organizer: 'alice', worker: 'bob', reviewer: 'carol',
    totalVc: 50, workerBps: 5_000, reviewerBps: 2_000,
  }, `contract-${requestId}`)
  await pair.studiosA.fundContract(contract.id, 'alice', `fund-${requestId}`)
  await pair.studiosA.acceptContract(contract.id, 'bob')
  return contract.id
}

/** Read one balance through the second connection. 通过第二个连接读一个余额。 */
async function balance(pair: Pair, ownerId: string): Promise<number> {
  return (await pair.walletB.balanceOf(ownerId)).available
}

describe('contract concurrency', () => {
  it('settles one accepted contract exactly once across two connections', async () => {
    const pair = await bootPair()
    const contractId = await acceptedContract(pair, 'settle-race')
    const race = await Promise.allSettled([
      pair.studiosA.settleContract(contractId, 'carol', true, 'settle-a'),
      pair.studiosB.settleContract(contractId, 'carol', true, 'settle-b'),
    ])
    expect(race.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    const failures = race.filter(result => result.status === 'rejected')
    expect(failures).toHaveLength(1)
    const reason = failures[0]?.status === 'rejected' ? failures[0].reason : undefined
    expect(reason).toMatchObject({ code: 'GAME_ALREADY_SETTLED' })
    expect((await pair.studiosB.contract(contractId))?.status).toBe('settled')
    expect(await balance(pair, escrowAccount(contractId))).toBe(0)
    expect(await balance(pair, 'bob')).toBe(25)
    expect(await balance(pair, 'carol')).toBe(10)
    expect(await balance(pair, 'alice')).toBe(165)
  })

  it('funds one draft contract exactly once across two connections', async () => {
    const pair = await bootPair()
    await pair.walletA.issue('alice', 200, 'seed-alice-fund-race')
    const studio = await pair.studiosA.createStudio('alice', 'Builders', 'studio-fund-race')
    await pair.studiosA.addMember(studio.studio.id, 'alice', 'bob', 'worker')
    await pair.studiosA.addMember(studio.studio.id, 'alice', 'carol', 'reviewer')
    const contract = await pair.studiosA.createContract({
      studioId: studio.studio.id, title: 'build', organizer: 'alice', worker: 'bob', reviewer: 'carol',
      totalVc: 50, workerBps: 5_000, reviewerBps: 2_000,
    }, 'contract-fund-race')
    const race = await Promise.allSettled([
      pair.studiosA.fundContract(contract.id, 'alice', 'fund-a'),
      pair.studiosB.fundContract(contract.id, 'alice', 'fund-b'),
    ])
    expect(race.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect(race.filter(result => result.status === 'rejected')).toHaveLength(1)
    expect((await pair.studiosB.contract(contract.id))?.status).toBe('funded')
    expect(await balance(pair, escrowAccount(contract.id))).toBe(50)
    expect(await balance(pair, 'alice')).toBe(150)
  })
})
