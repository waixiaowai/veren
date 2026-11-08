/**
 * Player stop on the runner surface: a stop terminates the goal and its runs, cancels
 * pending deliveries so the outbox never settles them, releases the run resources and
 * asks the character side to release business without a delivery. A goal whose delivery
 * already reached the character refuses to stop, and a stop survives a host restart.
 *
 * 运行器表面的玩家停止：停止终止目标及其运行、取消待投递行使 outbox 永不结算它们、释放运行资源，并请角色侧
 * 释放尚未交付的业务。交付已到角色侧的目标拒绝停止；停止跨宿主重启仍然有效。
 *
 * @module @veren/game-runner/tests/cancel
 */

import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { fenceOf } from '@veren/game-kernel'
import { bootHost, runNow, type TestHost } from './host.ts'

const hosts: TestHost[] = []

afterEach(async () => {
  for (const host of hosts.splice(0)) await host.dispose()
})

/** Boot one runner host. 启动一个运行器宿主。 */
async function host(): Promise<TestHost> {
  const booted = await bootHost()
  hosts.push(booted)
  return booted
}

/** Create one goal with quest business and dispatch its run through the kernel only. 创建一个带委托业务的目标，且只经内核派发其运行。 */
async function businessRun(booted: TestHost) {
  const goal = await booted.kernel.createGoal({
    title: 'write the summary', description: 'produce summary.md', acceptance: ['out.md'],
    createdBy: 'person-a', metadata: { questId: 'quest-first-summary' },
  })
  const run = await booted.kernel.activateGoal(goal.id)
  const claimed = await booted.kernel.claimNextEligible()
  if (claimed === undefined) throw new Error('no claimable run')
  const dispatched = await booted.kernel.markDispatched(run.id, `session-${run.id}`, fenceOf(claimed))
  return { goal, run: dispatched }
}

/** Drive one dispatched run to completion, writing its one delivery row. 把已派发运行推进到完成并写出唯一投递行。 */
async function completeRun(booted: TestHost, runId: string): Promise<void> {
  const dispatched = await runNow(booted, runId)
  const observing = await booted.kernel.markObserving(runId, fenceOf(dispatched))
  const verifying = await booted.kernel.markVerifying(runId, fenceOf(observing))
  await booted.kernel.complete(runId, ['written this run: out.md'], { kind: 'character.settle', payload: { runId } }, fenceOf(verifying))
}

describe('goal stop', () => {
  it('stops the run and releases the quest business without a delivery', async () => {
    const booted = await host()
    const started = await businessRun(booted)
    const stopped = await booted.service.stopGoal(started.goal.id, 'player stopped')
    expect(stopped.goal.status).toBe('stopped')
    expect(stopped.runs.map(run => run.state)).toEqual(['stopped'])
    expect(await booted.kernel.outbox.pending()).toHaveLength(0)
    expect(booted.state.cancellations).toHaveLength(1)
    expect(stopped.released).toEqual(expect.arrayContaining(['quest-first-summary']))
  })

  it('cancels a pending delivery so replay never settles it', async () => {
    const booted = await host()
    const started = await businessRun(booted)
    await completeRun(booted, started.run.id)
    expect(await booted.kernel.outbox.pending()).toHaveLength(1)
    await booted.service.stopGoal(started.goal.id, 'player stopped')
    expect(await booted.kernel.outbox.pending()).toHaveLength(0)
    expect((await booted.kernel.outbox.of(started.run.id))[0]?.status).toBe('cancelled')
    expect(await booted.service.replayOutbox()).toBe(0)
    expect(booted.state.settlements).toHaveLength(0)
  })

  it('refuses to stop a goal whose delivery was already replayed', async () => {
    const booted = await host()
    const started = await businessRun(booted)
    await completeRun(booted, started.run.id)
    expect(await booted.service.replayOutbox()).toBe(1)
    await expect(booted.service.stopGoal(started.goal.id, 'too late')).rejects.toMatchObject({ code: 'GAME_CONFLICT' })
    expect((await booted.kernel.goal(started.goal.id))?.status).toBe('completed')
    expect((await booted.kernel.outbox.of(started.run.id))[0]?.status).toBe('delivered')
  })

  it('repeats a stop idempotently without stopping twice', async () => {
    const booted = await host()
    const started = await businessRun(booted)
    await booted.service.stopGoal(started.goal.id, 'first')
    const again = await booted.service.stopGoal(started.goal.id, 'second')
    expect(again.goal.status).toBe('stopped')
    const stops = (await booted.kernel.eventsOf(started.run.id)).filter(event => event.kind === 'run.stopped')
    expect(stops).toHaveLength(1)
  })

  it('keeps the stopped goal after a restart and never dispatches again', async () => {
    let booted = await host()
    const started = await businessRun(booted)
    await booted.service.stopGoal(started.goal.id, 'player stopped')
    booted = await booted.restart()
    expect((await booted.kernel.goal(started.goal.id))?.status).toBe('stopped')
    expect((await booted.kernel.run(started.run.id))?.state).toBe('stopped')
    await booted.service.pump()
    expect(await booted.kernel.outbox.pending()).toHaveLength(0)
    expect((await booted.kernel.run(started.run.id))?.state).toBe('stopped')
  })
})

describe('workspace resolution and verification convergence', () => {
  it('resolves an omitted workspace to the host cwd so snapshot and verifier agree', async () => {
    const booted = await host()
    const started = await booted.service.start({ title: 'g', description: 'd', acceptance: ['out.md'], createdBy: 'person-a' })
    expect(started.goal.workspace).toBe(booted.directory)
    await writeFile(join(booted.directory, 'out.md'), '# done\n')
    const verdict = await booted.service.verifyRun(started.run.id)
    expect(verdict.passed).toBe(true)
    expect(booted.state.settlements).toHaveLength(1)
  })

  it('settles a goal whose verifier cannot run instead of retrying forever', async () => {
    const source = await host()
    const goal = await source.kernel.createGoal({ title: 'g', description: 'd', acceptance: ['out.md'], createdBy: 'person-a' })
    const run = await source.kernel.activateGoal(goal.id)
    const claimed = await source.kernel.claimNextEligible()
    if (claimed === undefined) throw new Error('no claim')
    const dispatched = await source.kernel.markDispatched(run.id, `session-${run.id}`, fenceOf(claimed))
    const observing = await source.kernel.markObserving(run.id, fenceOf(dispatched))
    await source.kernel.markVerifying(run.id, fenceOf(observing))
    const leased = await source.kernel.renewLease(run.id)
    const broken = { verify: async (): Promise<never> => { throw new Error('verifier exploded') } }
    const verdict = await source.kernel.verify(run.id, broken, () => ({ kind: 'character.settle', payload: { runId: run.id, passed: 'false' } }), fenceOf(leased))
    expect(verdict.passed).toBe(false)
    expect((await source.kernel.run(run.id))?.state).toBe('failed')
    expect(await source.kernel.outbox.pending()).toHaveLength(1)
    expect((await source.kernel.outbox.pending())[0]?.payload['passed']).toBe('false')
    await expect(source.kernel.verify(run.id, broken, () => ({ kind: 'character.settle', payload: {} }), fenceOf(leased)))
      .rejects.toMatchObject({ code: 'GAME_RUN_TERMINAL' })
    expect(await source.kernel.outbox.of(run.id)).toHaveLength(1)
  })
})
