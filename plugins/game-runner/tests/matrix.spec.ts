/**
 * The recovery matrix: for every state whose owner may be gone, one case proves the
 * pump's branch. Session presence means "this process still loads the session";
 * lease expiry means "the worker's right to write has lapsed".
 *
 * 恢复矩阵：对每个所有权可能已消失的状态，一条用例证明泵走的分支。会话在位意为「本进程仍加载该会话」；
 * 租约过期意为「执行者的写入权已失效」。
 *
 * | state | lease | session | action |
 * | leased | active | n/a | wait for expiry; the kernel reclaims it as a new attempt |
 * | leased | expired | n/a | reclaimed as a new attempt and dispatched |
 * | dispatched | active | any | wait: a worker may still run |
 * | dispatched | expired | loaded | renew the lease |
 * | dispatched | expired | gone | retry with backoff; the next dispatch resumes the id |
 * | observing | expired | any | verify now; files are read, so a dead session still verifies |
 * | verifying | active | any | wait for the session-end event |
 * | verifying | expired | any | verify now |
 * | retryable | backoff pending | n/a | wait |
 * | retryable | attempts spent | n/a | fail |
 * | retryable | backoff elapsed | n/a | dispatch a new attempt |
 *
 * @module @veren/game-runner/tests/matrix
 */

import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fenceOf, type RunRow } from '@veren/game-kernel'
import { bootHost, runNow, startRun, wait, type TestHost } from './host.ts'

/** Create and activate one goal so its run is queued. 创建并激活一个目标，使其运行处于排队。 */
async function queuedGoal(host: TestHost): Promise<string> {
  const goal = await host.kernel.createGoal({
    title: 'queued work', description: 'wait for the pump', acceptance: ['out.md'], createdBy: 'person-a',
  })
  await host.kernel.activateGoal(goal.id)
  return goal.id
}

/** Start one dispatch in a writable workspace. 在可写工作区中启动一次派发。 */
async function dispatched(host: TestHost): Promise<{ readonly run: RunRow; readonly workspace: string }> {
  const workspace = join(host.directory, 'work')
  await mkdir(workspace, { recursive: true })
  const started = await startRun(host, workspace)
  return { run: started.run, workspace }
}

/** Advance one dispatched run to the given state through its own fence. 经其所有权证明把运行推进到给定状态。 */
async function advanceTo(host: TestHost, runId: string, state: 'observing' | 'verifying'): Promise<void> {
  await host.kernel.markObserving(runId, fenceOf(await runNow(host, runId)))
  if (state === 'verifying') await host.kernel.markVerifying(runId, fenceOf(await runNow(host, runId)))
}

/** Drop the session from this process, as a host unload would. 从本进程移除会话，如同宿主卸载。 */
function forgetSession(host: TestHost, sessionId: string): void {
  host.state.sessions.detach(sessionId)
}

describe('recovery matrix', () => {
  it('leaves a leased run alone while its lease is active', async () => {
    const host = await bootHost({ leaseMs: 500 })
    try {
      await queuedGoal(host)
      await host.kernel.claimNextEligible()
      await host.service.pump()
      const runs = await host.kernel.runsIn(['leased'])
      expect(runs).toHaveLength(1)
      expect(host.state.creates).toEqual([])
    } finally {
      await host.cleanup()
    }
  })

  it('reclaims an expired lease as a new attempt and dispatches it', async () => {
    const host = await bootHost({ leaseMs: 120 })
    try {
      await queuedGoal(host)
      await host.kernel.claimNextEligible()
      await wait(180)
      await host.service.pump()
      const runs = await host.kernel.runsIn(['dispatched'])
      expect(runs).toHaveLength(1)
      expect(runs[0]).toMatchObject({ attempt: 2 })
      expect(host.state.creates).toHaveLength(1)
    } finally {
      await host.cleanup()
    }
  })

  it('leaves a dispatched run alone while its lease is active', async () => {
    const host = await bootHost({ leaseMs: 500 })
    try {
      const { run } = await dispatched(host)
      const before = run.leaseUntil
      await host.service.pump()
      const after = await runNow(host, run.id)
      expect(after).toMatchObject({ state: 'dispatched', attempt: 1, leaseUntil: before })
    } finally {
      await host.cleanup()
    }
  })

  it('renews the lease of a dispatched run whose session is still loaded', async () => {
    const host = await bootHost({ leaseMs: 120 })
    try {
      const { run } = await dispatched(host)
      await wait(180)
      await host.service.pump()
      const after = await runNow(host, run.id)
      expect(after.state).toBe('dispatched')
      expect(after.leaseUntil).toBeGreaterThan(Date.now())
      expect(host.state.creates).toHaveLength(1)
    } finally {
      await host.cleanup()
    }
  })

  it('waits while a dispatched run holds its lease even if its session is gone', async () => {
    const host = await bootHost({ leaseMs: 500 })
    try {
      const { run } = await dispatched(host)
      forgetSession(host, run.sessionId)
      await host.service.pump()
      expect((await runNow(host, run.id)).state).toBe('dispatched')
    } finally {
      await host.cleanup()
    }
  })

  it('verifies a lapsed observation whose session is still loaded', async () => {
    const host = await bootHost({ leaseMs: 120 })
    try {
      const { run, workspace } = await dispatched(host)
      await advanceTo(host, run.id, 'observing')
      await writeFile(join(workspace, 'out.md'), '# report\n')
      await wait(180)
      await host.service.pump()
      expect((await runNow(host, run.id)).state).toBe('completed')
      expect(host.state.settlements).toEqual([run.id])
    } finally {
      await host.cleanup()
    }
  })

  it('verifies a lapsed observation whose session is gone, because verification reads files', async () => {
    const host = await bootHost({ leaseMs: 120 })
    try {
      const { run, workspace } = await dispatched(host)
      await advanceTo(host, run.id, 'observing')
      forgetSession(host, run.sessionId)
      await writeFile(join(workspace, 'out.md'), '# report\n')
      await wait(180)
      await host.service.pump()
      expect((await runNow(host, run.id)).state).toBe('completed')
    } finally {
      await host.cleanup()
    }
  })

  it('verifies a stalled verification whose lease lapsed', async () => {
    const host = await bootHost({ leaseMs: 120 })
    try {
      const { run, workspace } = await dispatched(host)
      await advanceTo(host, run.id, 'verifying')
      await writeFile(join(workspace, 'out.md'), '# report\n')
      await wait(180)
      await host.service.pump()
      expect((await runNow(host, run.id)).state).toBe('completed')
    } finally {
      await host.cleanup()
    }
  })

  it('waits on a verifying run while its lease is active', async () => {
    const host = await bootHost({ leaseMs: 500 })
    try {
      const { run } = await dispatched(host)
      await advanceTo(host, run.id, 'verifying')
      await host.service.pump()
      expect((await runNow(host, run.id)).state).toBe('verifying')
    } finally {
      await host.cleanup()
    }
  })

  it('waits while a retryable run is still inside its backoff', async () => {
    const host = await bootHost({ leaseMs: 120, backoffMs: 60_000, maxBackoffMs: 60_000 })
    try {
      const { run } = await dispatched(host)
      forgetSession(host, run.sessionId)
      await wait(180)
      await host.service.pump()
      expect((await runNow(host, run.id)).state).toBe('retryable')
      await host.service.pump()
      expect((await runNow(host, run.id)).state).toBe('retryable')
    } finally {
      await host.cleanup()
    }
  })

  it('fails a retryable run whose attempts are spent', async () => {
    const host = await bootHost({ leaseMs: 120, maxAttempts: 1 })
    try {
      const { run } = await dispatched(host)
      forgetSession(host, run.sessionId)
      await wait(180)
      await host.service.pump()
      expect((await runNow(host, run.id)).state).toBe('failed')
    } finally {
      await host.cleanup()
    }
  })

  it('parks the run for retry when the host refuses to recover its session', async () => {
    const host = await bootHost({ leaseMs: 120, backoffMs: 0, maxBackoffMs: 0 })
    try {
      const { run } = await dispatched(host)
      forgetSession(host, run.sessionId)
      host.state.refusals.set(run.sessionId, 'session/writer-held')
      await wait(180)
      await host.service.pump()
      const after = await runNow(host, run.id)
      expect(after.state).toBe('retryable')
      expect(after.lastError).toMatch(/could not be recovered.*writer-held/)
      expect(host.state.creates).toHaveLength(1)
    } finally {
      await host.cleanup()
    }
  })

  it('dispatches a new attempt once the retry backoff elapsed', async () => {
    const host = await bootHost({ leaseMs: 120, backoffMs: 0, maxBackoffMs: 0 })
    try {
      const { run } = await dispatched(host)
      forgetSession(host, run.sessionId)
      await wait(180)
      await host.service.pump()
      expect(await runNow(host, run.id)).toMatchObject({ state: 'dispatched', attempt: 2, sessionId: run.sessionId })
      expect(host.state.creates).toHaveLength(1)
      expect(await host.kernel.lastFact(run.id, 'run.session')).toMatchObject({ kind: 'resumed' })
    } finally {
      await host.cleanup()
    }
  })
})
