/**
 * Run ownership fencing: every worker-facing mutation must present the attempt it
 * was granted and the session it owns, so a reclaim makes the old worker stale and
 * an expired lease can no longer write a terminal state. The recovery note a
 * dispatch reports is persisted as an append-only fact, so "the host did not know
 * this session" is auditable instead of silent.
 *
 * 运行所有权围栏：每个面向执行者的状态变更都必须出示被授予的尝试号与自己拥有的会话，因此重领会让旧执行者过期，
 * 过期租约也不能再写终态。派发报告的重建结论会作为只追加事实落盘，因此「宿主不认识这个会话」可审计而非静默。
 *
 * @module @veren/game-kernel/tests/fencing
 */

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DataSource } from '@veren/orm'
import '@veren/orm/driver/sqlite'
import { KERNEL_ENTITIES } from '../src/entities.ts'
import { GameKernel, fenceOf, type Planner } from '../src/kernel.ts'
import type { DispatchRecovery, RunRow, RunState, Worker } from '../src/types.ts'
import type { RunFence } from '../src/fencing.ts'

/** One booted kernel with a movable clock. 一个带可调时钟的内核。 */
interface Booted {
  readonly kernel: GameKernel
  readonly clock: { value: number }
  advance(millis: number): void
  dispose(): Promise<void>
}

const CONFIG = { leaseMs: 1_000, maxAttempts: 3, backoffMs: 0, maxBackoffMs: 0 }

/** Boot one kernel on a temporary SQLite file. 在临时 SQLite 文件上启动内核。 */
async function boot(): Promise<Booted> {
  const directory = await mkdtemp(join(tmpdir(), 'game-fencing-'))
  const source = new DataSource({
    type: 'sqlite', filename: join(directory, 'kernel.sqlite'), entities: [...KERNEL_ENTITIES], synchronize: true,
  })
  await source.initialize()
  const clock = { value: 1_000_000 }
  const kernel = new GameKernel(source, CONFIG, () => clock.value)
  return {
    kernel, clock,
    advance: (millis: number): void => { clock.value += millis },
    dispose: async (): Promise<void> => {
      await source.destroy()
      await rm(directory, { recursive: true, force: true })
    },
  }
}

/** The planner the cases share. 用例共用的计划者。 */
const PLAN: Planner = {
  plan: async input => ({ acceptance: input.goal.acceptance, plan: { fingerprint: 'f'.repeat(32), tokenBudget: 0, steps: ['write'] } }),
}

/** A worker that reports how it obtained its session. 报告如何取得会话的执行者。 */
function workerOf(sessionId: string, recovery?: DispatchRecovery): Worker {
  return { dispatch: async () => ({ sessionId, ...recovery === undefined ? {} : { recovery } }) }
}

/** Create and activate one goal, returning its first run. 创建并激活一个目标，返回它的首个运行。 */
async function seed(booted: Booted): Promise<RunRow> {
  const goal = await booted.kernel.createGoal({ title: 'g', description: 'd', acceptance: ['a.md'], createdBy: 'tester' })
  return await booted.kernel.activateGoal(goal.id)
}

/** Read the run and build the ownership proof it currently grants. 读取运行并构造它当前授予的所有权证明。 */
async function fenceNow(kernel: GameKernel, runId: string): Promise<RunFence> {
  const run = await kernel.run(runId)
  if (run === undefined) throw new Error(`no run ${runId}`)
  return fenceOf(run)
}

/** Drive one claimed run to `verifying` under the given fence. 把一次已领取运行推进到 verifying。 */
async function toVerifying(kernel: GameKernel, runId: string, sessionId: string): Promise<RunFence> {
  await kernel.markDispatched(runId, sessionId, await fenceNow(kernel, runId))
  await kernel.markObserving(runId, await fenceNow(kernel, runId))
  await kernel.markVerifying(runId, await fenceNow(kernel, runId))
  return await fenceNow(kernel, runId)
}

describe('run ownership fencing', () => {
  it('refuses a completion from an attempt that a reclaim replaced', async () => {
    const booted = await boot()
    try {
      const run = await seed(booted)
      await booted.kernel.claimNextEligible()
      await booted.kernel.markDispatched(run.id, 'session-a', await fenceNow(booted.kernel, run.id))
      const stale = await fenceNow(booted.kernel, run.id)
      booted.advance(2_000)
      const reclaimed = await booted.kernel.claimNextEligible()
      expect(reclaimed?.attempt).toBe(2)
      await toVerifying(booted.kernel, run.id, 'session-b')
      await expect(booted.kernel.complete(run.id, ['late worker'], { kind: 'test.settle', payload: {} }, stale))
        .rejects.toMatchObject({ code: 'GAME_FENCE_STALE' })
      const current = await fenceNow(booted.kernel, run.id)
      expect((await booted.kernel.complete(run.id, ['current owner'], { kind: 'test.settle', payload: {} }, current)).state)
        .toBe('completed')
    } finally {
      await booted.dispose()
    }
  })

  it('refuses a completion once its lease expired', async () => {
    const booted = await boot()
    try {
      const run = await seed(booted)
      await booted.kernel.claimNextEligible()
      const held = await toVerifying(booted.kernel, run.id, 'session-a')
      booted.advance(2_000)
      await expect(booted.kernel.complete(run.id, ['expired'], { kind: 'test.settle', payload: {} }, held))
        .rejects.toMatchObject({ code: 'GAME_LEASE_EXPIRED' })
      expect((await booted.kernel.run(run.id))?.state).toBe('verifying')
    } finally {
      await booted.dispose()
    }
  })

  it('refuses a completion from a session the run was retargeted away from', async () => {
    const booted = await boot()
    try {
      const run = await seed(booted)
      await booted.kernel.claimNextEligible()
      await booted.kernel.markDispatched(run.id, 'session-a', await fenceNow(booted.kernel, run.id))
      await booted.kernel.markDispatched(run.id, 'session-b', await fenceNow(booted.kernel, run.id))
      await booted.kernel.markObserving(run.id, await fenceNow(booted.kernel, run.id))
      await booted.kernel.markVerifying(run.id, await fenceNow(booted.kernel, run.id))
      const current = await fenceNow(booted.kernel, run.id)
      await expect(booted.kernel.complete(run.id, ['old session'], { kind: 'test.settle', payload: {} }, { ...current, sessionId: 'session-a' }))
        .rejects.toMatchObject({ code: 'GAME_FENCE_STALE' })
      expect(current.sessionId).toBe('session-b')
    } finally {
      await booted.dispose()
    }
  })

  it('refuses a dispatch confirmation from an attempt a reclaim replaced', async () => {
    const booted = await boot()
    try {
      const run = await seed(booted)
      const first = await booted.kernel.claimNextEligible()
      const stale = fenceOf(first as RunRow)
      booted.advance(2_000)
      const second = await booted.kernel.claimNextEligible()
      expect(second?.attempt).toBe(2)
      await expect(booted.kernel.markDispatched(run.id, 'late-session', stale))
        .rejects.toMatchObject({ code: 'GAME_FENCE_STALE' })
      const now = await fenceNow(booted.kernel, run.id)
      expect((await booted.kernel.markDispatched(run.id, 'replacement-session', now)).sessionId).toBe('replacement-session')
    } finally {
      await booted.dispose()
    }
  })

  it('refuses a failure written by a stale attempt', async () => {
    const booted = await boot()
    try {
      const run = await seed(booted)
      const first = await booted.kernel.claimNextEligible()
      const stale = fenceOf(first as RunRow)
      booted.advance(2_000)
      await booted.kernel.claimNextEligible()
      await expect(booted.kernel.fail(run.id, 'late failure', stale)).rejects.toMatchObject({ code: 'GAME_FENCE_STALE' })
      expect((await booted.kernel.run(run.id))?.state).toBe('leased')
    } finally {
      await booted.dispose()
    }
  })

  it('stops an in-flight run and refuses its old worker a completion', async () => {
    const booted = await boot()
    try {
      const run = await seed(booted)
      await booted.kernel.claimNextEligible()
      await booted.kernel.markDispatched(run.id, 'session-a', await fenceNow(booted.kernel, run.id))
      const stopped = await booted.kernel.stop(run.id, 'an operator stopped it')
      expect(stopped.state).toBe('stopped')
      await expect(booted.kernel.complete(run.id, ['late worker'], { kind: 'test.settle', payload: {} }, await fenceNow(booted.kernel, run.id)))
        .rejects.toMatchObject({ code: 'GAME_RUN_TERMINAL' })
      expect((await booted.kernel.eventsOf(run.id)).map(event => event.kind)).toContain('run.stopped')
    } finally {
      await booted.dispose()
    }
  })

  it('records how a dispatch obtained its session as a durable fact', async () => {
    const booted = await boot()
    try {
      await seed(booted)
      const recovery = { kind: 'resumed' as const, previousSessionId: 'session-old', reason: 'the host reloaded the persisted session' }
      const result = await booted.kernel.tick(workerOf('session-old', recovery), PLAN)
      expect(result.kind).toBe('dispatched')
      const runId = result.kind === 'dispatched' ? result.run.id : ''
      expect(await booted.kernel.lastFact(runId, 'run.session')).toEqual(recovery)
    } finally {
      await booted.dispose()
    }
  })

  it('keeps the state machine as the first refusal for a transition that is not allowed', async () => {
    const booted = await boot()
    try {
      const run = await seed(booted)
      const claimed = await booted.kernel.claimNextEligible()
      const fence = fenceOf(claimed as RunRow)
      await expect(booted.kernel.complete(run.id, ['jump'], { kind: 'test.settle', payload: {} }, fence))
        .rejects.toMatchObject({ code: 'GAME_INVALID_TRANSITION' })
      const states = (await booted.kernel.runsOf(run.goalId)).map(item => item.state as RunState)
      expect(states).toEqual(['leased'])
    } finally {
      await booted.dispose()
    }
  })
})
