/**
 * Real-file Run claim concurrency: two independent connections and two kernels race
 * to claim the same queued run. The conditional claim update lets exactly one of them
 * lease it; the other finds nothing claimable on its next tick, and the database keeps
 * one lease fact and one attempt. The test also accepts — but records — the SQLite
 * snapshot conflict the loser may surface instead of `undefined`, because the kernel
 * has no retry policy of its own.
 *
 * 真实文件 Run 领取并发：两个独立连接与两个内核争抢同一个排队运行。条件领取更新让恰好一个租到它；
 * 另一个在下一次 tick 找不到可领项，数据库只保留一条租约事实与一个尝试号。测试也接受（但会记录）
 * 输家可能抛出的 SQLite 快照冲突而不是返回 undefined——因为内核自身没有重试策略。
 */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DataSource } from '@veren/orm'
import { DEFAULT_SQLITE_PRAGMAS } from '@veren/orm/driver/sqlite'
import '@veren/orm/driver/sqlite'
import { KERNEL_ENTITIES, RunEventSchema } from '../src/entities.ts'
import { GameKernel } from '../src/kernel.ts'
import type { KernelConfig } from '../src/types.ts'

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

/** A fixed clock and a long lease keep the claimed run claimable by nobody else. 固定时钟与长租约让已领运行不再可领。 */
const CONFIG: KernelConfig = { leaseMs: 60_000, maxAttempts: 3, backoffMs: 0, maxBackoffMs: 0 }

/** A fixed clock so the lease never expires inside one case. 固定时钟，使租约在单条用例内不会过期。 */
const NOW = 1_000_000

/** Open one connection over the shared temp file. 打开指向共享临时文件的一个连接。 */
async function openSource(filename: string, synchronize: boolean): Promise<DataSource> {
  const source = new DataSource({
    type: 'sqlite', filename, entities: [...KERNEL_ENTITIES], synchronize, sqlitePragmas: DEFAULT_SQLITE_PRAGMAS,
  })
  await source.initialize()
  sources.push(source)
  return source
}

/** Boot two independent kernels over one temp file. 在一个临时文件上启动两个独立内核。 */
async function bootPair(): Promise<{ readonly first: GameKernel; readonly second: GameKernel; readonly source: DataSource }> {
  const dir = await mkdtemp(join(tmpdir(), 'game-claim-race-'))
  dirs.push(dir)
  const filename = join(dir, 'kernel.sqlite')
  const first = await openSource(filename, true)
  const second = await openSource(filename, false)
  return {
    first: new GameKernel(first, CONFIG, () => NOW),
    second: new GameKernel(second, CONFIG, () => NOW),
    source: first,
  }
}

describe('run claim concurrency', () => {
  it('leases one queued run to exactly one of two connections', async () => {
    const pair = await bootPair()
    const goal = await pair.first.createGoal({ title: 'g', description: 'd', acceptance: ['a.md'], createdBy: 'tester' })
    const run = await pair.first.activateGoal(goal.id)
    const firstRound = await Promise.allSettled([pair.first.claimNextEligible(), pair.second.claimNextEligible()])
    const claimed = firstRound.filter(result => result.status === 'fulfilled' && result.value !== undefined)
    expect(claimed).toHaveLength(1)
    for (const failure of firstRound.filter(result => result.status === 'rejected')) {
      const reason = failure.status === 'rejected' ? String(failure.reason) : ''
      expect(reason).toMatch(/SQLITE_BUSY|SQLITE_LOCKED|database is locked/i)
    }
    const secondRound = await Promise.all([pair.first.claimNextEligible(), pair.second.claimNextEligible()])
    expect(secondRound.filter(value => value !== undefined)).toHaveLength(0)
    const stored = await pair.first.run(run.id)
    expect(stored?.state).toBe('leased')
    expect(stored?.attempt).toBe(1)
    const leases = await pair.source.manager.getRepository(RunEventSchema).findBy({ run_id: run.id, kind: 'run.leased' })
    expect(leases).toHaveLength(1)
  })
})
