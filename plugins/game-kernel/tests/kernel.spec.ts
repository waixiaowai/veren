/**
 * The kernel's acceptance at the unit level: a goal creates exactly one queued
 * run, a lease is exclusive, an expired lease is reclaimed as a new attempt after
 * a restart, and a run can be completed only once.
 *
 * These cases exercise the same Cordis composition a deployment uses (ORM service
 * plus kernel service over a real SQLite data source), not a stubbed repository.
 *
 * 内核的单元验收：一个目标恰好创建一个排队运行；租约互斥；重启后过期租约作为新尝试被重领；
 * 一次运行只能完成一次。这些用例走部署同样的 Cordis 组合（ORM 服务 + 内核服务 + 真实 SQLite），
 * 而不是桩仓储。
 *
 * @module @veren/game-kernel/tests/kernel
 */

import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { DataSource } from '@veren/orm'
import * as ormPlugin from '@veren/orm/cordis'
import '../../../packages/orm/src/driver/sqlite.ts'
import GameKernelService from '../src/index.ts'
import { GameKernel } from '../src/kernel.ts'
import { KERNEL_ENTITIES } from '../src/entities.ts'
import { canTransition, isTerminal, KernelError } from '../src/states.ts'
import type { GoalRow, RunRow, Worker } from '../src/types.ts'

/** One booted kernel over a fresh in-memory database. 一个建在全新内存库上的内核。 */
interface Booted {
  readonly source: DataSource
  readonly kernel: GameKernel
  /** A kernel over the same database, as after a process restart. 同一库上的内核，模拟进程重启。 */
  restart(): GameKernel
  dispose(): Promise<void>
}

/** Boot one kernel the way a deployment composes it. 按部署方式启动一个内核。 */
async function boot(): Promise<Booted> {
  const source = new DataSource({ type: 'sqlite', entities: [...KERNEL_ENTITIES], synchronize: true })
  await source.initialize()
  const ctx = new Context()
  const ormFiber = ctx.plugin(ormPlugin as never, { dataSource: source, autoInitialize: false } as never)
  await ormFiber.await()
  const kernelFiber = ctx.plugin(GameKernelService as never, { leaseMs: 60_000, maxAttempts: 3 } as never)
  await kernelFiber.await()
  return {
    source,
    kernel: ctx.gameKernel.kernel,
    restart: (): GameKernel => new GameKernel(source, { leaseMs: 60_000, maxAttempts: 3 }),
    dispose: async (): Promise<void> => {
      await kernelFiber.dispose()
      await ormFiber.dispose()
      await source.destroy()
    },
  }
}

/** A goal input the cases share. 用例共用的目标输入。 */
const GOAL = {
  title: 'summarise the workspace',
  description: 'read the notes and write a summary',
  acceptance: ['summary.md exists'],
  createdBy: 'tester',
}

/** A worker that records dispatches and returns a session id. 记录投递并返回会话 id 的 worker。 */
function workerOf(fail = false): Worker & { readonly calls: string[] } {
  const calls: string[] = []
  return {
    calls,
    dispatch: async input => {
      calls.push(input.run.id)
      if (fail) throw new Error('session could not start')
      return { sessionId: `session-${input.run.id}` }
    },
  }
}

/** Drive one run to completion (lease, dispatch, observe, verify). 把一次运行推进到完成。 */
async function completeRun(kernel: GameKernel, run: RunRow, evidence: readonly string[]): Promise<RunRow> {
  await kernel.claimNextEligible()
  await kernel.markDispatched(run.id, `session-${run.id}`)
  await kernel.markObserving(run.id)
  await kernel.markVerifying(run.id)
  return await kernel.complete(run.id, evidence)
}

describe('run state machine', () => {
  it('allows only the declared transitions and treats three states as terminal', () => {
    expect(canTransition('queued', 'leased')).toBe(true)
    expect(canTransition('leased', 'leased')).toBe(true)
    expect(canTransition('verifying', 'completed')).toBe(true)
    expect(canTransition('queued', 'completed')).toBe(false)
    expect(canTransition('completed', 'queued')).toBe(false)
    expect(isTerminal('completed')).toBe(true)
    expect(isTerminal('failed')).toBe(true)
    expect(isTerminal('leased')).toBe(false)
  })
})

describe('goals and runs', () => {
  it('creates one queued run per activation and reuses it when activated twice', async () => {
    const booted = await boot()
    try {
      const goal = await booted.kernel.createGoal(GOAL)
      expect(goal.status).toBe('draft')
      const first = await booted.kernel.activateGoal(goal.id)
      const second = await booted.kernel.activateGoal(goal.id)
      expect(second.id).toBe(first.id)
      expect(first.state).toBe('queued')
      expect(await booted.kernel.runsOf(goal.id)).toHaveLength(1)
      expect((await booted.kernel.goal(goal.id))?.status).toBe('active')
    } finally {
      await booted.dispose()
    }
  })

  it('leases exactly one worker and reclaims the run after the lease expires', async () => {
    const booted = await boot()
    try {
      const goal = await booted.kernel.createGoal(GOAL)
      const run = await booted.kernel.activateGoal(goal.id)
      const first = await booted.kernel.claimNextEligible()
      expect(first?.id).toBe(run.id)
      expect(first?.attempt).toBe(1)
      expect(await booted.kernel.claimNextEligible()).toBeUndefined()
      const restarted = booted.restart()
      const expired = new GameKernel(booted.source, { leaseMs: 60_000, maxAttempts: 3 }, () => Date.now() + 120_000)
      const reclaimed = await expired.claimNextEligible()
      expect(reclaimed?.id).toBe(run.id)
      expect(reclaimed?.attempt).toBe(2)
      expect((await restarted.run(run.id))?.attempt).toBe(2)
    } finally {
      await booted.dispose()
    }
  })

  it('dispatches through the worker, then stays idle until the lease expires', async () => {
    const booted = await boot()
    try {
      const goal = await booted.kernel.createGoal(GOAL)
      await booted.kernel.activateGoal(goal.id)
      const worker = workerOf()
      const first = await booted.kernel.tick(worker)
      expect(first.kind).toBe('dispatched')
      expect(worker.calls).toHaveLength(1)
      expect((await booted.kernel.tick(worker)).kind).toBe('idle')
      expect(worker.calls).toHaveLength(1)
    } finally {
      await booted.dispose()
    }
  })

  it('records a worker failure as retryable instead of completing anything', async () => {
    const booted = await boot()
    try {
      const goal = await booted.kernel.createGoal(GOAL)
      const run = await booted.kernel.activateGoal(goal.id)
      const result = await booted.kernel.tick(workerOf(true))
      expect(result.kind).toBe('failed')
      expect((await booted.kernel.run(run.id))?.state).toBe('retryable')
      expect((await booted.kernel.run(run.id))?.lastError).toContain('could not start')
    } finally {
      await booted.dispose()
    }
  })

  it('completes a run once and refuses a later completion of the same run', async () => {
    const booted = await boot()
    try {
      const goal = await booted.kernel.createGoal(GOAL)
      const run = await booted.kernel.activateGoal(goal.id)
      const done = await completeRun(booted.kernel, run, ['summary.md: 12 lines'])
      expect(done.state).toBe('completed')
      expect((await booted.kernel.goal(goal.id))?.status).toBe('completed')
      const again = await booted.kernel.complete(run.id, ['a second claim'])
      expect(again.evidence).toEqual(['summary.md: 12 lines'])
      expect(await booted.kernel.eventsOf(run.id)).toHaveLength(6)
      expect((await booted.kernel.eventsOf(run.id)).filter(event => event.kind === 'run.completed')).toHaveLength(1)
    } finally {
      await booted.dispose()
    }
  })

  it('refuses an illegal transition with the stable code', async () => {
    const booted = await boot()
    try {
      const goal = await booted.kernel.createGoal(GOAL)
      const run = await booted.kernel.activateGoal(goal.id)
      await expect(booted.kernel.complete(run.id, ['jump'])).rejects.toMatchObject({ code: 'GAME_INVALID_TRANSITION' })
    } finally {
      await booted.dispose()
    }
  })

  it('stops a goal and refuses to claim its queued run afterwards', async () => {
    const booted = await boot()
    try {
      const goal = await booted.kernel.createGoal(GOAL)
      const run = await booted.kernel.activateGoal(goal.id)
      await booted.kernel.stopGoal(goal.id, 'user stopped')
      expect((await booted.kernel.goal(goal.id))?.status).toBe('stopped')
      expect((await booted.kernel.run(run.id))?.state).toBe('stopped')
      expect(await booted.kernel.claimNextEligible()).toBeUndefined()
      await expect(booted.kernel.activateGoal(goal.id)).rejects.toBeInstanceOf(KernelError)
    } finally {
      await booted.dispose()
    }
  })

  it('stops a goal after its consecutive failure budget is spent', async () => {
    const booted = await boot()
    try {
      const goal = await booted.kernel.createGoal({ ...GOAL, stopConditions: { maxConsecutiveFailures: 1 } })
      const run = await booted.kernel.activateGoal(goal.id)
      await booted.kernel.claimNextEligible()
      await booted.kernel.fail(run.id, 'first failure')
      expect((await booted.kernel.goal(goal.id))?.status).toBe('failed')
      await expect(booted.kernel.activateGoal(goal.id)).rejects.toBeInstanceOf(KernelError)
    } finally {
      await booted.dispose()
    }
  })

  it('fails a retryable run whose attempts are exhausted instead of leaving it claimable', async () => {
    const booted = await boot()
    try {
      const goal = await booted.kernel.createGoal(GOAL)
      const run = await booted.kernel.activateGoal(goal.id)
      const limited = new GameKernel(booted.source, { leaseMs: 60_000, maxAttempts: 2 })
      await limited.claimNextEligible()
      await limited.retry(run.id, 'first failure')
      await limited.claimNextEligible()
      await limited.retry(run.id, 'second failure')
      expect((await limited.run(run.id))?.state).toBe('retryable')
      expect(await limited.reapExhausted()).toBe(1)
      expect((await limited.run(run.id))?.state).toBe('failed')
      expect((await limited.run(run.id))?.lastError).toContain('attempts exhausted')
      expect(await limited.runBySession('session-nobody')).toBeUndefined()
    } finally {
      await booted.dispose()
    }
  })
})
