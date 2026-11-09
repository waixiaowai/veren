/**
 * Kernel write serialization: every kernel write goes through one transaction queue per data
 * source, so two concurrent starts can never nest `BEGIN` on the single SQLite connection. These
 * cases cover concurrent goal creation/activation, a pump tick overlapping a start, the loud
 * nested-transaction refusal, and two connections to the same file keeping independent queues.
 *
 * 内核写串行化：内核的每次写都经过每个数据源一条事务队列，因此两个并发启动绝不可能在单条 SQLite 连接上嵌套
 * `BEGIN`。用例覆盖并发建目标/激活、pump tick 与启动重叠、嵌套事务的明确拒绝，以及同一文件两条连接各持独立
 * 队列。
 *
 * @module @veren/game-kernel/tests/transactions
 */

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DataSource } from '@veren/orm'
import '@veren/orm/driver/sqlite'
import { KERNEL_ENTITIES } from '../src/entities.ts'
import { GameKernel } from '../src/kernel.ts'
import { transactionWithin } from '../src/kernel-transactions.ts'
import { KernelError } from '../src/states.ts'
import type { Planner } from '../src/kernel.ts'
import type { Worker } from '../src/types.ts'

/** The kernel config each case uses. 每个用例使用的内核配置。 */
const CONFIG = { leaseMs: 60_000, maxAttempts: 3, backoffMs: 1_000, maxBackoffMs: 8_000 }

/** Open one in-memory source carrying the kernel tables. 打开一个带内核表的内存源。 */
async function openSource(filename?: string): Promise<{ source: DataSource; dispose(): Promise<void> }> {
  const source = new DataSource({
    type: 'sqlite', ...(filename === undefined ? {} : { filename }),
    entities: [...KERNEL_ENTITIES], synchronize: true,
  })
  await source.initialize()
  return { source, dispose: async () => { await source.destroy() } }
}

/** The planner every case shares: pass the goal through unchanged. 用例共用的计划者：原样通过目标。 */
const PLAN: Planner = {
  plan: async input => ({ acceptance: input.goal.acceptance, plan: { fingerprint: 'f'.repeat(32), tokenBudget: 1_000, steps: ['write'] } }),
}

/** A worker that returns a session id. 返回会话 id 的执行者。 */
const WORKER: Worker = { dispatch: async input => ({ sessionId: `session-${input.run.id}` }) }

/** One goal input. 一份目标输入。 */
function goalInput(title: string) {
  return { title, description: 'd', acceptance: ['a.md'], createdBy: 'tester' }
}

describe('kernel write transactions', () => {
  it('creates and activates two goals concurrently without a nested BEGIN', async () => {
    const booted = await openSource()
    try {
      const kernel = new GameKernel(booted.source, CONFIG)
      const [first, second] = await Promise.all([
        kernel.createGoal(goalInput('first')), kernel.createGoal(goalInput('second')),
      ])
      const [firstRun, secondRun] = await Promise.all([
        kernel.activateGoal(first.id), kernel.activateGoal(second.id),
      ])
      expect(firstRun.goalId).toBe(first.id)
      expect(secondRun.goalId).toBe(second.id)
      expect(await kernel.runsOf(first.id)).toHaveLength(1)
      expect(await kernel.runsOf(second.id)).toHaveLength(1)
    } finally {
      await booted.dispose()
    }
  })

  it('runs a pump tick while another goal starts, without nesting transactions', async () => {
    const booted = await openSource()
    try {
      const kernel = new GameKernel(booted.source, CONFIG)
      const pumping = await kernel.createGoal(goalInput('pump'))
      await kernel.activateGoal(pumping.id)
      const starting = kernel.createGoal(goalInput('start'))
      const [tick, goal] = await Promise.all([kernel.tick(WORKER, PLAN), starting])
      expect(['dispatched', 'idle']).toContain(tick.kind)
      expect((await kernel.activateGoal(goal.id)).goalId).toBe(goal.id)
    } finally {
      await booted.dispose()
    }
  })

  it('refuses a transaction opened inside another one with a structured error', async () => {
    const booted = await openSource()
    try {
      await expect(transactionWithin(booted.source, async () =>
        await transactionWithin(booted.source, async () => undefined)))
        .rejects.toMatchObject({ code: 'GAME_NESTED_TRANSACTION' })
      expect(KernelError).toBeDefined()
      const row = await booted.source.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'game_goals'")
      expect(row.rows).toHaveLength(1)
    } finally {
      await booted.dispose()
    }
  })

  it('keeps one queue per connection so two connections to the same file each progress', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'game-kernel-txn-'))
    const filename = join(dir, 'kernel.sqlite')
    const first = await openSource(filename)
    const second = await openSource(filename)
    try {
      let release: () => void = () => {}
      const holding = transactionWithin(first.source, async () => {
        await new Promise<void>(resolve => { release = resolve })
      })
      let secondDone = false
      const other = transactionWithin(second.source, async () => { secondDone = true })
      await other
      expect(secondDone).toBe(true)
      release()
      await holding
    } finally {
      await first.dispose()
      await second.dispose()
      await rm(dir, { recursive: true, force: true })
    }
  })
})
