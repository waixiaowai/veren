/**
 * Real-file concurrency cases: two independent `DataSource` connections over one temp
 * `.sqlite` file race for the same wallet account and the same idempotency key, and the
 * studio book derives its ids on the server. Every case asserts one balance movement and
 * no in-process lock: only file-level SQLite locking and conditional updates decide.
 *
 * 真实文件并发用例：两个独立 `DataSource` 连接指向同一个临时 `.sqlite` 文件，争抢同一个钱包账户与同一个幂等键，
 * 并由工作室簿在服务端派生 id。每条用例断言唯一的余额变动，且不依赖进程内锁：只有文件级 SQLite 锁与条件更新
 * 决定赢家。玩家市场/装备的并发用例已在 Phase B1 随写路径删除。
 */
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DataSource } from '@veren/orm'
import '../../../packages/orm/src/driver/sqlite.ts'
import { CHARACTER_ENTITIES, WalletAccountSchema } from '../src/entities.ts'
import { StudioBook } from '../src/studio.ts'
import { GameWallet } from '../src/wallet.ts'

/** One pair of independent connections over one shared file. 指向同一共享文件的一对独立连接。 */
interface RaceFixture {
  readonly sourceA: DataSource
  readonly sourceB: DataSource
  readonly walletA: GameWallet
  readonly walletB: GameWallet
  readonly close: () => Promise<void>
}

/** Every fixture opened by one case, closed afterwards. 单个用例打开的夹具，用例结束后关闭。 */
const fixtures: RaceFixture[] = []

/** Every temp directory created by one case, removed afterwards. 单个用例创建的临时目录，用例结束后删除。 */
const dirs: string[] = []

afterEach(async () => {
  for (const fixture of fixtures) await fixture.close()
  fixtures.length = 0
  for (const dir of dirs) await rm(dir, { recursive: true, force: true })
  dirs.length = 0
})

/** Open one connection with a real busy timeout; only the first creates the schema. 开一个带真实忙等待超时的连接；只有第一个建表。 */
async function openSource(filename: string, synchronize: boolean): Promise<DataSource> {
  const source = new DataSource({ type: 'sqlite', filename, entities: [...CHARACTER_ENTITIES], synchronize })
  await source.initialize()
  await source.query('PRAGMA journal_mode = WAL')
  await source.query('PRAGMA busy_timeout = 5000')
  return source
}

/** Open two independent connections over one temp file. 在一个临时文件上开两个独立连接。 */
async function openFixture(): Promise<RaceFixture> {
  const dir = await mkdtemp(join(tmpdir(), 'game-character-race-'))
  dirs.push(dir)
  const filename = join(dir, 'race.sqlite')
  const sourceA = await openSource(filename, true)
  const sourceB = await openSource(filename, false)
  const fixture: RaceFixture = {
    sourceA, sourceB, walletA: new GameWallet(sourceA), walletB: new GameWallet(sourceB),
    close: async () => { await sourceA.destroy(); await sourceB.destroy() },
  }
  fixtures.push(fixture)
  return fixture
}

/** Fund one account through one wallet with a unique seed key. 通过一个钱包以唯一种子键给账户充值。 */
async function fund(wallet: GameWallet, ownerId: string, amount: number): Promise<void> {
  await wallet.issue(ownerId, amount, `seed-${randomUUID()}`)
}

/** Read one balance through one connection. 通过一个连接读一个余额。 */
async function balanceOf(wallet: GameWallet, ownerId: string): Promise<number> {
  return (await wallet.balanceOf(ownerId)).available
}

/** Assert one resource id is a server random id, never derived from the request id. 断言资源 id 是服务端随机 id，绝不由请求 id 推出。 */
function expectServerId(id: string, requestId: string): void {
  expect(id).toMatch(/^[a-z]+_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
  expect(id).not.toContain(requestId)
}

/** Split settled promises into values and refusals. 把 settled Promise 分成成功与拒绝两组。 */
function split<T>(results: readonly PromiseSettledResult<T>[]): {
  readonly values: readonly T[]
  readonly refusals: readonly PromiseRejectedResult[]
} {
  return {
    values: results.filter((result): result is PromiseFulfilledResult<T> => result.status === 'fulfilled').map(result => result.value),
    refusals: results.filter((result): result is PromiseRejectedResult => result.status === 'rejected'),
  }
}

/** Sort numbers ascending for an order-free comparison. 升序排序，用于与顺序无关的比较。 */
function sorted(values: readonly number[]): readonly number[] {
  return [...values].sort((left, right) => left - right)
}

describe('real-file concurrency', () => {
  it('applies exactly one of two concurrent debits that together overdraw', async () => {
    const fixture = await openFixture()
    await fund(fixture.walletA, 'spender', 100)
    const race = await Promise.allSettled([
      fixture.walletA.pay('spender', 'first', 80, 'debit-a'),
      fixture.walletB.pay('spender', 'second', 80, 'debit-b'),
    ])
    const { values, refusals } = split(race)
    expect(values).toHaveLength(1)
    expect(refusals).toHaveLength(1)
    expect(refusals[0]?.reason).toMatchObject({
      code: 'GAME_INSUFFICIENT_FUNDS',
      message: expect.stringContaining('insufficient funds'),
    })
    expect(await balanceOf(fixture.walletB, 'spender')).toBe(20)
    expect(sorted([await balanceOf(fixture.walletB, 'first'), await balanceOf(fixture.walletB, 'second')])).toEqual([0, 80])
    const account = await fixture.sourceB.manager.getRepository(WalletAccountSchema).findOneBy({ id: 'spender' })
    expect(Number(account?.version)).toBeGreaterThan(0)
  })

  it('derives studio, decision and contract ids from the server, not from request ids', async () => {
    const fixture = await openFixture()
    const studios = new StudioBook(fixture.sourceA, fixture.walletA)
    const first = await studios.createStudio('owner-id', 'Loom', 'studio-request-alpha')
    const second = await studios.createStudio('owner-id', 'Loom Two', 'studio-request-beta')
    expectServerId(first.studio.id, 'studio-request-alpha')
    expectServerId(second.studio.id, 'studio-request-beta')
    expect(first.studio.id).not.toBe(second.studio.id)
    const decision = await studios.proposeDecision(first.studio.id, 'owner-id', 'buy', 0, 'owner-id', 'decision-request-alpha')
    expectServerId(decision.id, 'decision-request-alpha')
    await studios.addMember(first.studio.id, 'owner-id', 'worker', 'worker')
    await studios.addMember(first.studio.id, 'owner-id', 'reviewer', 'reviewer')
    const contract = await studios.createContract({
      studioId: first.studio.id, title: 'build', organizer: 'owner-id', worker: 'worker', reviewer: 'reviewer',
      totalVc: 50, workerBps: 5_000, reviewerBps: 2_000,
    }, 'contract-request-alpha')
    expectServerId(contract.id, 'contract-request-alpha')
  })
})
