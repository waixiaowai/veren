/**
 * Pump serialization: the timer, a manual tick and an outbox replay must never
 * overlap, and concurrent requests must not dispatch or settle twice. The host is
 * real (real kernel, real SQLite file, real runner service); only the session
 * controller and character are stubs, so the counters are the production wiring's.
 *
 * 泵串行：定时器、手动 tick 与 outbox 重放绝不重叠，并发请求不得派发或结算两次。宿主是真实的
 * （真实内核、真实 SQLite 文件、真实运行服务）；只有会话控制器与角色是桩，因此计数反映生产接线。
 *
 * @module @veren/game-runner/tests/pump
 */

import { describe, expect, it } from 'vitest'
import { fenceOf } from '@veren/game-kernel'
import { bootHost, runNow, wait, type TestHost } from './host.ts'

/** A promise a test releases when it decides the blocked work may continue. 测试决定阻塞工作可继续时释放的 Promise。 */
function deferred(): { readonly promise: Promise<void>; readonly resolve: () => void } {
  let resolve: () => void = () => {}
  const promise = new Promise<void>(done => { resolve = done })
  return { promise, resolve }
}

/** Create and activate one goal without dispatching it. 创建并激活一个目标，但不派发。 */
async function queuedGoal(host: TestHost): Promise<string> {
  const goal = await host.kernel.createGoal({
    title: 'queued work', description: 'wait for the pump', acceptance: ['out.md'], createdBy: 'person-a',
  })
  await host.kernel.activateGoal(goal.id)
  return goal.id
}

/** Drive one dispatched run to completion with one delivery row. 把一次已派发运行推进到完成并写出一条投递行。 */
async function completeRun(host: TestHost, runId: string): Promise<void> {
  const run = await runNow(host, runId)
  await host.kernel.markObserving(runId, fenceOf(run))
  await host.kernel.markVerifying(runId, fenceOf(await runNow(host, runId)))
  await host.kernel.complete(runId, ['out.md written'], { kind: 'character.settle', payload: { runId } }, fenceOf(await runNow(host, runId)))
}

describe('pump serialization', () => {
  it('merges concurrent pump calls into one dispatch and never overlaps two ticks', async () => {
    const host = await bootHost()
    try {
      const goalId = await queuedGoal(host)
      const gate = deferred()
      host.state.createGate = gate.promise
      const pumps = [host.service.pump(), host.service.pump(), host.service.pump(), host.service.pump()]
      await wait(30)
      expect(host.state.creates).toEqual([])
      gate.resolve()
      await Promise.all(pumps)
      const runs = await host.kernel.runsOf(goalId)
      expect(host.state.creates).toHaveLength(1)
      expect(runs.map(run => run.state)).toEqual(['dispatched'])
      expect(host.kernel.peakTicks).toBe(1)
    } finally {
      await host.cleanup()
    }
  })

  it('returns one dispatch result to concurrent tick callers', async () => {
    const host = await bootHost()
    try {
      await queuedGoal(host)
      const gate = deferred()
      host.state.createGate = gate.promise
      const calls = [host.service.dispatch(), host.service.dispatch(), host.service.dispatch()]
      await wait(30)
      expect(host.state.creates).toEqual([])
      gate.resolve()
      const results = await Promise.all(calls)
      const ids = new Set(results.map(result => result.kind === 'dispatched' ? result.run.id : 'idle'))
      expect(host.state.creates).toHaveLength(1)
      expect(ids.size).toBe(1)
      expect(host.kernel.peakTicks).toBe(1)
    } finally {
      await host.cleanup()
    }
  })

  it('delivers one outbox row once under concurrent replays', async () => {
    const host = await bootHost()
    try {
      await queuedGoal(host)
      const tick = await host.service.dispatch()
      if (tick.kind !== 'dispatched') throw new Error(`expected a dispatch, got ${tick.kind}`)
      await completeRun(host, tick.run.id)
      expect(await host.kernel.outbox.pending()).toHaveLength(1)
      const gate = deferred()
      host.state.settleGate = gate.promise
      const replays = [host.service.replayOutbox(), host.service.replayOutbox()]
      await wait(30)
      expect(host.state.settlements).toEqual([])
      gate.resolve()
      const delivered = await Promise.all(replays)
      expect(host.state.settlements).toEqual([tick.run.id])
      expect(delivered).toEqual([1, 1])
      expect(await host.kernel.outbox.pending()).toEqual([])
    } finally {
      await host.cleanup()
    }
  })
})
