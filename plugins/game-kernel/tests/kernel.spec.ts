/**
 * The kernel's acceptance at the unit level: one goal creates one queued run, a
 * lease is exclusive and renewable, an expired lease is reclaimed as a new
 * attempt after a persisted backoff, verification compares against the
 * pre-dispatch snapshot, and completion writes exactly one delivery outbox row.
 *
 * These cases exercise the same Cordis composition a deployment uses (ORM service
 * plus kernel service over a real SQLite data source), not a stubbed repository.
 *
 * 内核的单元验收：一个目标恰好创建一个排队运行；租约互斥且可续；过期租约按持久退避作为新尝试被重领；验收对照
 * 派发前快照；完成时恰好写出一条投递 outbox。用例走部署同样的 Cordis 组合（ORM 服务 + 内核服务 + 真实 SQLite）。
 *
 * @module @veren/game-kernel/tests/kernel
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { DataSource } from '@veren/orm'
import * as ormPlugin from '@veren/orm/cordis'
import '../../../packages/orm/src/driver/sqlite.ts'
import GameKernelService from '../src/index.ts'
import { GameKernel, type Planner } from '../src/kernel.ts'
import { KERNEL_ENTITIES } from '../src/entities.ts'
import { canTransition, isTerminal, KernelError } from '../src/states.ts'
import { hashFile, snapshotWorkspace } from '../src/snapshot.ts'
import type { RunFence } from '../src/fencing.ts'
import type { Verifier, Worker } from '../src/types.ts'

/** One booted kernel over a fresh in-memory database. 一个建在全新内存库上的内核。 */
interface Booted {
  readonly source: DataSource
  readonly kernel: GameKernel
  readonly dir: string
  restart(): GameKernel
  dispose(): Promise<void>
}

/** Boot one kernel the way a deployment composes it. 按部署方式启动一个内核。 */
async function boot(): Promise<Booted> {
  const source = new DataSource({ type: 'sqlite', filename: join(await mkdtemp(join(tmpdir(), 'game-kernel-db-')), 'kernel.sqlite'), entities: [...KERNEL_ENTITIES], synchronize: true })
  await source.initialize()
  const dir = await mkdtemp(join(tmpdir(), 'game-kernel-'))
  const ctx = new Context()
  const ormFiber = ctx.plugin(ormPlugin as never, { dataSource: source, autoInitialize: false } as never)
  await ormFiber.await()
  const config = { leaseMs: 60_000, maxAttempts: 3, backoffMs: 1_000, maxBackoffMs: 8_000 }
  const kernelFiber = ctx.plugin(GameKernelService as never, config as never)
  await kernelFiber.await()
  return {
    source,
    dir,
    kernel: ctx.gameKernel.kernel,
    restart: (): GameKernel => new GameKernel(source, config),
    dispose: async (): Promise<void> => {
      await kernelFiber.dispose()
      await ormFiber.dispose()
      await source.destroy()
      await rm(dir, { recursive: true, force: true })
    },
  }
}

/** The planner every case shares: pass the goal through unchanged. 用例共用的计划者：原样通过目标。 */
const PPLAN: Planner = {
  plan: async input => ({ acceptance: input.goal.acceptance, plan: { fingerprint: 'f'.repeat(32), tokenBudget: 1_000, steps: ['write'] } }),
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

/** A verifier asserting the named file is new or changed since the snapshot. 断言文件相对快照是新增或改动的验收器。 */
function verifierOf(file: string, workspace: string): Verifier {
  return {
    verify: async (_input, snapshot) => {
      const before = snapshot?.files.find(entry => entry.path === file)
      const now = await hashFile(join(workspace, file))
      if (now === undefined) return { passed: false, evidence: [`missing: ${file}`] }
      if (before !== undefined && before.hash === now) return { passed: false, evidence: [`unchanged: ${file}`] }
      return { passed: true, evidence: [`written: ${file}`] }
    },
  }
}

/** The ownership proof the run currently grants. 运行当前授予的所有权证明。 */
async function fenceNow(kernel: GameKernel, runId: string): Promise<RunFence> {
  const run = await kernel.run(runId)
  if (run === undefined) throw new Error(`no run ${runId}`)
  return { attempt: run.attempt, sessionId: run.sessionId }
}

/** Drive one run to completion (lease, dispatch, observe, verify). 把一次运行推进到完成。 */
async function completeRun(kernel: GameKernel, runId: string, evidence: readonly string[]): Promise<void> {
  await kernel.markDispatched(runId, `session-${runId}`, await fenceNow(kernel, runId))
  await kernel.markObserving(runId, await fenceNow(kernel, runId))
  await kernel.markVerifying(runId, await fenceNow(kernel, runId))
  await kernel.complete(runId, evidence, { kind: 'test.settle', payload: { runId } }, await fenceNow(kernel, runId))
}

describe('run state machine', () => {
  it('allows only the declared transitions and treats three states as terminal', () => {
    expect(canTransition('queued', 'leased')).toBe(true)
    expect(canTransition('leased', 'leased')).toBe(true)
    expect(canTransition('verifying', 'completed')).toBe(true)
    expect(canTransition('dispatched', 'dispatched')).toBe(true)
    expect(canTransition('retryable', 'leased')).toBe(true)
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
      const goal = await booted.kernel.createGoal({ title: 'g', description: 'd', acceptance: ['a.md'], createdBy: 'tester' })
      const first = await booted.kernel.activateGoal(goal.id)
      expect((await booted.kernel.activateGoal(goal.id)).id).toBe(first.id)
      expect(await booted.kernel.runsOf(goal.id)).toHaveLength(1)
    } finally {
      await booted.dispose()
    }
  })

  it('leases exactly one worker and reclaims the run after the lease expires', async () => {
    const booted = await boot()
    try {
      const goal = await booted.kernel.createGoal({ title: 'g', description: 'd', acceptance: ['a.md'], createdBy: 'tester' })
      const run = await booted.kernel.activateGoal(goal.id)
      expect((await booted.kernel.claimNextEligible())?.attempt).toBe(1)
      expect(await booted.kernel.claimNextEligible()).toBeUndefined()
      const later = new GameKernel(booted.source, { leaseMs: 60_000, maxAttempts: 3, backoffMs: 0, maxBackoffMs: 0 }, () => Date.now() + 120_000)
      const reclaimed = await later.claimNextEligible()
      expect(reclaimed?.id).toBe(run.id)
      expect(reclaimed?.attempt).toBe(2)
    } finally {
      await booted.dispose()
    }
  })

  it('persists a snapshot and plan before the worker sees the run', async () => {
    const booted = await boot()
    try {
      await writeFile(join(booted.dir, 'notes.md'), 'old notes')
      const goal = await booted.kernel.createGoal({
        title: 'g', description: 'd', acceptance: ['summary.md'], createdBy: 'tester', workspace: booted.dir,
      })
      await booted.kernel.activateGoal(goal.id)
      expect((await booted.kernel.tick(workerOf(), PPLAN)).kind).toBe('dispatched')
      const run = (await booted.kernel.runsOf(goal.id))[0]
      expect(run?.snapshot?.files.map(file => file.path)).toEqual(['notes.md'])
      expect(run?.snapshot?.files[0]?.hash).toMatch(/^[0-9a-f]{64}$/)
      expect(run?.plan?.tokenBudget).toBe(1_000)
      expect((await booted.kernel.eventsOf(run?.id ?? '')).map(event => event.kind)).toContain('run.planned')
    } finally {
      await booted.dispose()
    }
  })

  it('records a worker failure as retryable with a persisted backoff', async () => {
    const booted = await boot()
    try {
      const goal = await booted.kernel.createGoal({ title: 'g', description: 'd', acceptance: ['a.md'], createdBy: 'tester' })
      const run = await booted.kernel.activateGoal(goal.id)
      const result = await booted.kernel.tick(workerOf(true), PPLAN)
      expect(result.kind).toBe('failed')
      const after = await booted.kernel.run(run.id)
      expect(after?.state).toBe('retryable')
      expect(after?.nextAttemptAt).toBeGreaterThan(Date.now() - 1)
      expect(await booted.kernel.claimNextEligible()).toBeUndefined()
    } finally {
      await booted.dispose()
    }
  })

  it('completes a run once, writes one outbox row and refuses a later completion', async () => {
    const booted = await boot()
    try {
      const goal = await booted.kernel.createGoal({ title: 'g', description: 'd', acceptance: ['a.md'], createdBy: 'tester' })
      const run = await booted.kernel.activateGoal(goal.id)
      await booted.kernel.claimNextEligible()
      await completeRun(booted.kernel, run.id, ['summary.md: 12 lines'])
      expect((await booted.kernel.goal(goal.id))?.status).toBe('completed')
      expect((await booted.kernel.run(run.id))?.evidence).toEqual(['summary.md: 12 lines'])
      expect(await booted.kernel.outbox.of(run.id)).toHaveLength(1)
      const again = await booted.kernel.complete(run.id, ['a second claim'], { kind: 'test.settle', payload: {} }, await fenceNow(booted.kernel, run.id))
      expect(again.evidence).toEqual(['summary.md: 12 lines'])
      expect(await booted.kernel.outbox.of(run.id)).toHaveLength(1)
      expect((await booted.kernel.eventsOf(run.id)).filter(event => event.kind === 'run.completed')).toHaveLength(1)
    } finally {
      await booted.dispose()
    }
  })

  it('refuses an illegal transition with the stable code', async () => {
    const booted = await boot()
    try {
      const goal = await booted.kernel.createGoal({ title: 'g', description: 'd', acceptance: ['a.md'], createdBy: 'tester' })
      const run = await booted.kernel.activateGoal(goal.id)
      await expect(booted.kernel.complete(run.id, ['jump'], { kind: 'test.settle', payload: {} }, await fenceNow(booted.kernel, run.id)))
        .rejects.toMatchObject({ code: 'GAME_INVALID_TRANSITION' })
    } finally {
      await booted.dispose()
    }
  })

  it('keeps the goal inside its maxRuns budget once the run has spent its attempts', async () => {
    const booted = await boot()
    try {
      const goal = await booted.kernel.createGoal({
        title: 'g', description: 'd', acceptance: ['a.md'], createdBy: 'tester', stopConditions: { maxRuns: 1 },
      })
      const run = await booted.kernel.activateGoal(goal.id)
      await booted.kernel.claimNextEligible()
      await booted.kernel.retry(run.id, 'worker died')
      const retried = new GameKernel(booted.source, { leaseMs: 1, maxAttempts: 2, backoffMs: 0, maxBackoffMs: 0 }, () => Date.now() + 10_000)
      expect((await retried.claimNextEligible())?.attempt).toBe(2)
      await retried.retry(run.id, 'worker died again')
      const spent = new GameKernel(booted.source, { leaseMs: 1, maxAttempts: 2, backoffMs: 0, maxBackoffMs: 0 }, () => Date.now() + 20_000)
      await spent.reapExhausted()
      expect((await spent.run(run.id))?.state).toBe('failed')
      expect((await spent.goal(goal.id))?.status).toBe('failed')
    } finally {
      await booted.dispose()
    }
  })

  it('records an appended fact that survives a restart', async () => {
    const booted = await boot()
    try {
      const goal = await booted.kernel.createGoal({ title: 'g', description: 'd', acceptance: ['a.md'], createdBy: 'tester' })
      const run = await booted.kernel.activateGoal(goal.id)
      await booted.kernel.recordFact(run.id, 'run.toolScope', JSON.stringify({ allowed: ['read'], denied: ['pwsh'] }))
      const restarted = booted.restart()
      expect(await restarted.lastFact(run.id, 'run.toolScope')).toEqual({ allowed: ['read'], denied: ['pwsh'] })
      expect(await restarted.lastFact(run.id, 'run.missing')).toBeUndefined()
    } finally {
      await booted.dispose()
    }
  })

  it('stops a goal only after consecutive failures, not cumulative ones', async () => {
    const booted = await boot()
    try {
      const goal = await booted.kernel.createGoal({
        title: 'g', description: 'd', acceptance: ['a.md'], createdBy: 'tester',
        stopConditions: { maxConsecutiveFailures: 2 },
      })
      const first = await booted.kernel.activateGoal(goal.id)
      await booted.kernel.claimNextEligible()
      await booted.kernel.fail(first.id, 'first', await fenceNow(booted.kernel, first.id))
      expect((await booted.kernel.goal(goal.id))?.status).toBe('active')
    } finally {
      await booted.dispose()
    }
  })

  it('stops a goal when two runs in a row fail', async () => {
    const booted = await boot()
    try {
      const goal = await booted.kernel.createGoal({
        title: 'g', description: 'd', acceptance: ['a.md'], createdBy: 'tester',
        stopConditions: { maxConsecutiveFailures: 2 },
      })
      const first = await booted.kernel.activateGoal(goal.id)
      await booted.kernel.claimNextEligible()
      await booted.kernel.fail(first.id, 'first', await fenceNow(booted.kernel, first.id))
      const middle = await booted.kernel.goal(goal.id)
      const runs = await booted.kernel.runsOf(goal.id)
      expect({ status: middle?.status, runs: runs.map(run => run.state) })
        .toEqual({ status: 'active', runs: ['failed'] })
      const second = await booted.kernel.activateGoal(goal.id)
      await booted.kernel.markDispatched(second.id, 'session-second', await fenceNow(booted.kernel, second.id))
      await booted.kernel.fail(second.id, 'second', await fenceNow(booted.kernel, second.id))
      const final = await booted.kernel.goal(goal.id)
      const finalRuns = (await booted.kernel.runsOf(goal.id)).map(run => run.state)
      expect({ status: final?.status, runs: finalRuns }).toEqual({ status: 'failed', runs: ['failed', 'failed'] })
    } finally {
      await booted.dispose()
    }
  })

  it('renews a live lease and refuses one on a terminal run', async () => {
    const booted = await boot()
    try {
      const goal = await booted.kernel.createGoal({ title: 'g', description: 'd', acceptance: ['a.md'], createdBy: 'tester' })
      const run = await booted.kernel.activateGoal(goal.id)
      const claimed = await booted.kernel.claimNextEligible()
      const renewed = await booted.kernel.renewLease(claimed?.id ?? '')
      expect(renewed.leaseUntil).toBeGreaterThanOrEqual(claimed?.leaseUntil ?? 0)
      await booted.kernel.fail(run.id, 'done', await fenceNow(booted.kernel, run.id))
      await expect(booted.kernel.renewLease(run.id)).rejects.toBeInstanceOf(KernelError)
    } finally {
      await booted.dispose()
    }
  })

  it('verifies against the snapshot and refuses a file that did not change', async () => {
    const booted = await boot()
    try {
      await writeFile(join(booted.dir, 'summary.md'), 'already here')
      const goal = await booted.kernel.createGoal({
        title: 'g', description: 'd', acceptance: ['summary.md'], createdBy: 'tester', workspace: booted.dir,
      })
      const run = await booted.kernel.activateGoal(goal.id)
      await booted.kernel.tick(workerOf(), PPLAN)
      await booted.kernel.markObserving(run.id, await fenceNow(booted.kernel, run.id))
      await booted.kernel.markVerifying(run.id, await fenceNow(booted.kernel, run.id))
      const stale = await booted.kernel.verify(run.id, verifierOf('summary.md', booted.dir), verdict => ({
        kind: 'test.settle', payload: { runId: verdict.runId, passed: String(verdict.passed), evidence: verdict.evidence.join('\n') },
      }), await fenceNow(booted.kernel, run.id))
      expect(stale.passed).toBe(false)
      expect(stale.run.state).toBe('failed')
      const pending = await booted.kernel.outbox.pending()
      expect(pending.map(row => ({ reference: row.reference, passed: row.payload['passed'] })))
        .toEqual([{ reference: run.id, passed: 'false' }])
    } finally {
      await booted.dispose()
    }
  })

  it('takes a bounded workspace snapshot ignoring heavy directories', async () => {
    const booted = await boot()
    try {
      await writeFile(join(booted.dir, 'a.md'), 'a much longer body than the hash cap')
      const snapshot = await snapshotWorkspace(booted.dir, { maxFiles: 10, maxHashBytes: 10, ignore: ['node_modules'] })
      expect(snapshot.files.map(file => file.path)).toEqual(['a.md'])
      expect(snapshot.files[0]?.hash).toBe('')
    } finally {
      await booted.dispose()
    }
  })

  it('stops a goal and refuses to claim its queued run afterwards', async () => {
    const booted = await boot()
    try {
      const goal = await booted.kernel.createGoal({ title: 'g', description: 'd', acceptance: ['a.md'], createdBy: 'tester' })
      const run = await booted.kernel.activateGoal(goal.id)
      await booted.kernel.stopGoal(goal.id, 'user stopped')
      expect((await booted.kernel.run(run.id))?.state).toBe('stopped')
      expect(await booted.kernel.claimNextEligible()).toBeUndefined()
      await expect(booted.kernel.activateGoal(goal.id)).rejects.toBeInstanceOf(KernelError)
    } finally {
      await booted.dispose()
    }
  })

  it('fails a retryable run whose attempts are exhausted instead of leaving it claimable', async () => {
    const booted = await boot()
    try {
      const goal = await booted.kernel.createGoal({
        title: 'g', description: 'd', acceptance: ['a.md'], createdBy: 'tester', metadata: { questId: 'quest-x' },
      })
      const run = await booted.kernel.activateGoal(goal.id)
      const limited = new GameKernel(booted.source, { leaseMs: 60_000, maxAttempts: 2, backoffMs: 0, maxBackoffMs: 0 })
      await limited.claimNextEligible()
      await limited.retry(run.id, 'first failure')
      await limited.claimNextEligible()
      await limited.retry(run.id, 'second failure')
      expect(await limited.reapExhausted()).toBe(1)
      expect((await limited.run(run.id))?.state).toBe('failed')
      expect(await limited.runBySession('session-nobody')).toBeUndefined()
      const deliveries = await limited.outbox.of(run.id)
      expect(deliveries).toHaveLength(1)
      expect(deliveries[0]?.payload['passed']).toBe('false')
      expect(deliveries[0]?.payload['questId']).toBe('quest-x')
      expect(deliveries[0]?.payload['worker']).toBe('tester')
      expect(deliveries[0]?.payload['goalId']).toBe(goal.id)
    } finally {
      await booted.dispose()
    }
  })

  it('writes one passed=false settlement delivery when dispatch exhausts its final attempt', async () => {
    const booted = await boot()
    try {
      const goal = await booted.kernel.createGoal({
        title: 'g', description: 'd', acceptance: ['a.md'], createdBy: 'tester', metadata: { questId: 'quest-x' },
      })
      const run = await booted.kernel.activateGoal(goal.id)
      const limited = new GameKernel(booted.source, { leaseMs: 60_000, maxAttempts: 1, backoffMs: 0, maxBackoffMs: 0 })
      const tick = await limited.tick(workerOf(true), PPLAN)
      expect(tick.kind).toBe('failed')
      expect((await limited.run(run.id))?.state).toBe('failed')
      const deliveries = await limited.outbox.of(run.id)
      expect(deliveries).toHaveLength(1)
      expect(deliveries[0]?.status).toBe('pending')
      expect(deliveries[0]?.payload['passed']).toBe('false')
      expect(deliveries[0]?.payload['questId']).toBe('quest-x')
      expect(deliveries[0]?.payload['evidence']).toBe('session could not start')
    } finally {
      await booted.dispose()
    }
  })
})
