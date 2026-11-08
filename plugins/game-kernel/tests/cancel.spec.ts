/**
 * Player stop semantics in the kernel: a stop is neither a failure nor a success, it
 * terminates every run the goal still owns, cancels pending deliveries so replay never
 * settles them, and stays stopped across a restart. Five stop timings are pinned down
 * (queued, dispatched, observing, verifying, outbox pending) plus the refusal to stop a
 * goal whose delivery already reached the character side.
 *
 * 内核里的玩家停止语义：停止既不是失败也不是成功；它终止目标仍拥有的全部运行、取消待投递行使重放永不结算，
 * 并在重启后保持停止。五种停止时机（queued、dispatched、observing、verifying、outbox pending）都被钉住，
 * 另加"交付已到角色侧的目标拒绝停止"。
 *
 * @module @veren/game-kernel/tests/cancel
 */

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DataSource } from '@veren/orm'
import '@veren/orm/driver/sqlite'
import { KERNEL_ENTITIES } from '../src/entities.ts'
import { GameKernel, type Planner } from '../src/kernel.ts'
import { KernelError } from '../src/states.ts'
import type { RunFence } from '../src/fencing.ts'
import type { RunRow, Worker } from '../src/types.ts'

/** The kernel configuration every case uses. 每条用例使用的内核配置。 */
const CONFIG = { leaseMs: 60_000, maxAttempts: 3, backoffMs: 1_000, maxBackoffMs: 8_000 }

/** The planner every case shares: pass the goal through unchanged. 用例共用的计划者：原样通过目标。 */
const PLAN: Planner = {
  plan: async input => ({ acceptance: input.goal.acceptance, plan: { fingerprint: 'f'.repeat(32), tokenBudget: 1_000, steps: ['write'] } }),
}

/** One booted kernel over a real file database. 一个建在真实文件库上的内核。 */
interface Booted {
  readonly source: DataSource
  readonly kernel: GameKernel
  readonly dir: string
  restart(): Promise<Booted>
  dispose(): Promise<void>
}

/** Open one kernel over a file database. 在文件库上打开一个内核。 */
async function openKernel(dir: string): Promise<Booted> {
  const source = new DataSource({ type: 'sqlite', filename: join(dir, 'kernel.sqlite'), entities: [...KERNEL_ENTITIES], synchronize: true })
  await source.initialize()
  const kernel = new GameKernel(source, CONFIG)
  return {
    source, kernel, dir,
    restart: async () => { await source.destroy(); return await openKernel(dir) },
    dispose: async () => { await source.destroy() },
  }
}

/** Boot one fresh kernel. 启动一个全新内核。 */
async function boot(): Promise<Booted> {
  return await openKernel(await mkdtemp(join(tmpdir(), 'game-cancel-')))
}

/** A worker that records dispatches and returns one session id. 记录派发并返回一个会话 id 的 worker。 */
function workerOf(): Worker {
  return { dispatch: async input => ({ sessionId: `session-${input.run.id}` }) }
}

/** The ownership proof the run currently grants. 运行当前授予的所有权证明。 */
function fenceOfRun(run: RunRow): RunFence {
  return { attempt: run.attempt, sessionId: run.sessionId }
}

/** Create one goal and its queued run. 创建一个目标及其排队运行。 */
async function start(booted: Booted): Promise<{ goalId: string; run: RunRow }> {
  const goal = await booted.kernel.createGoal({ title: 'g', description: 'd', acceptance: ['a.md'], createdBy: 'tester' })
  return { goalId: goal.id, run: await booted.kernel.activateGoal(goal.id) }
}

/** Claim and dispatch one run, then return its fresh row. 领取并派发一次运行，返回最新行。 */
async function dispatch(booted: Booted): Promise<RunRow> {
  const claimed = await booted.kernel.claimNextEligible()
  if (claimed === undefined) throw new Error('no claimable run')
  return await booted.kernel.markDispatched(claimed.id, `session-${claimed.id}`, fenceOfRun(claimed))
}

/** Drive one run to `observing` and `verifying`, returning its fresh row. 把运行推进到 observing 与 verifying 并返回最新行。 */
async function observing(booted: Booted): Promise<RunRow> {
  const dispatched = await dispatch(booted)
  return await booted.kernel.markObserving(dispatched.id, fenceOfRun(dispatched))
}

describe('stop timings', () => {
  it('stops a queued goal and refuses to claim its run', async () => {
    const booted = await boot()
    try {
      const { goalId, run } = await start(booted)
      await booted.kernel.stopGoal(goalId, 'player stopped')
      expect((await booted.kernel.goal(goalId))?.status).toBe('stopped')
      expect((await booted.kernel.run(run.id))?.state).toBe('stopped')
      expect(await booted.kernel.claimNextEligible()).toBeUndefined()
      expect(await booted.kernel.outbox.of(run.id)).toHaveLength(0)
    } finally {
      await booted.dispose()
    }
  })

  it('stops a dispatched run and refuses its old worker a completion', async () => {
    const booted = await boot()
    try {
      const { goalId } = await start(booted)
      const run = await dispatch(booted)
      await booted.kernel.stopGoal(goalId, 'player stopped')
      expect((await booted.kernel.run(run.id))?.state).toBe('stopped')
      await expect(booted.kernel.complete(run.id, ['written'], { kind: 'test.settle', payload: {} }, fenceOfRun(run)))
        .rejects.toMatchObject({ code: 'GAME_RUN_TERMINAL' })
      expect(await booted.kernel.outbox.of(run.id)).toHaveLength(0)
    } finally {
      await booted.dispose()
    }
  })

  it('stops an observing run without settling it', async () => {
    const booted = await boot()
    try {
      const { goalId } = await start(booted)
      const run = await observing(booted)
      await booted.kernel.stopGoal(goalId, 'player stopped')
      expect((await booted.kernel.run(run.id))?.state).toBe('stopped')
      expect(await booted.kernel.outbox.pending()).toHaveLength(0)
    } finally {
      await booted.dispose()
    }
  })

  it('stops a verifying run and refuses the verdict write', async () => {
    const booted = await boot()
    try {
      const { goalId } = await start(booted)
      const observed = await observing(booted)
      const run = await booted.kernel.markVerifying(observed.id, fenceOfRun(observed))
      await booted.kernel.stopGoal(goalId, 'player stopped')
      const verdict = await booted.kernel.verify(run.id, { verify: async () => ({ passed: true, evidence: ['written'] }) }, () => ({ kind: 'test.settle', payload: {} }), fenceOfRun(run))
      expect(verdict.passed).toBe(false)
      expect((await booted.kernel.run(run.id))?.state).toBe('stopped')
      expect(await booted.kernel.outbox.pending()).toHaveLength(0)
    } finally {
      await booted.dispose()
    }
  })

  it('cancels a pending delivery when the goal stops after completion', async () => {
    const booted = await boot()
    try {
      const { goalId } = await start(booted)
      const observed = await observing(booted)
      const verifying = await booted.kernel.markVerifying(observed.id, fenceOfRun(observed))
      await booted.kernel.complete(verifying.id, ['written'], { kind: 'test.settle', payload: { runId: verifying.id } }, fenceOfRun(verifying))
      expect(await booted.kernel.outbox.pending()).toHaveLength(1)
      expect((await booted.kernel.goal(goalId))?.status).toBe('completed')
      await booted.kernel.stopGoal(goalId, 'player stopped')
      expect((await booted.kernel.goal(goalId))?.status).toBe('stopped')
      expect(await booted.kernel.outbox.pending()).toHaveLength(0)
      expect((await booted.kernel.outbox.of(verifying.id))[0]?.status).toBe('cancelled')
    } finally {
      await booted.dispose()
    }
  })
})

describe('stop refusals and idempotency', () => {
  it('refuses to stop a goal whose delivery already reached the character side', async () => {
    const booted = await boot()
    try {
      const { goalId } = await start(booted)
      const observed = await observing(booted)
      const verifying = await booted.kernel.markVerifying(observed.id, fenceOfRun(observed))
      await booted.kernel.complete(verifying.id, ['written'], { kind: 'test.settle', payload: { runId: verifying.id } }, fenceOfRun(verifying))
      const pending = await booted.kernel.outbox.pending()
      await booted.kernel.outbox.markDelivered(pending[0]?.id ?? '')
      await expect(booted.kernel.stopGoal(goalId, 'too late')).rejects.toBeInstanceOf(KernelError)
      expect((await booted.kernel.goal(goalId))?.status).toBe('completed')
      expect((await booted.kernel.outbox.of(verifying.id))[0]?.status).toBe('delivered')
    } finally {
      await booted.dispose()
    }
  })

  it('repeats a stop idempotently without a second stop event', async () => {
    const booted = await boot()
    try {
      const { goalId, run } = await start(booted)
      await booted.kernel.stopGoal(goalId, 'first')
      await booted.kernel.stopGoal(goalId, 'second')
      expect((await booted.kernel.run(run.id))?.state).toBe('stopped')
      const stops = (await booted.kernel.eventsOf(run.id)).filter(event => event.kind === 'run.stopped')
      expect(stops).toHaveLength(1)
    } finally {
      await booted.dispose()
    }
  })

  it('keeps stopped state and cancelled deliveries across a restart', async () => {
    let booted = await boot()
    try {
      const { goalId } = await start(booted)
      const observed = await observing(booted)
      const verifying = await booted.kernel.markVerifying(observed.id, fenceOfRun(observed))
      await booted.kernel.complete(verifying.id, ['written'], { kind: 'test.settle', payload: { runId: verifying.id } }, fenceOfRun(verifying))
      await booted.kernel.stopGoal(goalId, 'player stopped')
      booted = await booted.restart()
      expect((await booted.kernel.goal(goalId))?.status).toBe('stopped')
      expect((await booted.kernel.run(verifying.id))?.state).toBe('completed')
      expect(await booted.kernel.outbox.pending()).toHaveLength(0)
      expect((await booted.kernel.outbox.of(verifying.id))[0]?.status).toBe('cancelled')
    } finally {
      await booted.dispose()
    }
  })
})
