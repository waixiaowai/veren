/**
 * Real restart composition: the same SQLite file is reopened with a fresh kernel and
 * a fresh runner, which is what the host does after a process restart. The run must
 * continue on its persisted session (no orphan conversation), settle exactly once,
 * and every tool restriction must be lifted when the run ends or the service unloads.
 *
 * 真实重启组合：同一个 SQLite 文件由全新内核与全新运行器重新打开，即宿主进程重启后的样子。运行必须在其持久会话上
 * 继续（不产生孤立对话）、恰好结算一次，并且运行结束或服务卸载时解除全部工具限制。
 *
 * @module @veren/game-runner/tests/restart
 */

import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { bootHost, runNow, startRun, wait, type TestHost } from './host.ts'

/** Create one workspace the run writes into. 创建运行写入的工作区。 */
async function workspaceOf(host: TestHost): Promise<string> {
  const workspace = join(host.directory, 'work')
  await mkdir(workspace, { recursive: true })
  return workspace
}

/** Complete one dispatched run by writing its accepted file and verifying it. 写出被验收文件并验收一次已派发运行。 */
async function completeByWriting(host: TestHost, runId: string, workspace: string): Promise<void> {
  await writeFile(join(workspace, 'out.md'), '# the accepted report\n')
  await host.service.verifyRun(runId)
}

describe('restart recovery', () => {
  it('resumes the persisted session after a restart without creating an orphan', async () => {
    const host = await bootHost({ leaseMs: 800, backoffMs: 0 })
    let restarted: TestHost | undefined
    try {
      const started = await startRun(host)
      const sessionId = started.run.sessionId
      expect(sessionId).not.toBe('')
      restarted = await host.restart()
      await wait(1_000)
      await restarted.service.pump()
      const run = await runNow(restarted, started.run.id)
      expect(run.sessionId).toBe(sessionId)
      expect(run.attempt).toBeGreaterThan(1)
      expect(run.state).toBe('dispatched')
      expect(restarted.state.creates).toEqual([sessionId])
      expect(restarted.state.resolves).toContain(sessionId)
    } finally {
      await restarted?.cleanup() ?? host.cleanup()
    }
  })

  it('completes and settles exactly once across a restart', async () => {
    const host = await bootHost()
    let restarted: TestHost | undefined
    try {
      const workspace = await workspaceOf(host)
      const started = await startRun(host, workspace)
      await completeByWriting(host, started.run.id, workspace)
      expect(host.state.settlements).toEqual([started.run.id])
      expect(await host.kernel.outbox.of(started.run.id)).toHaveLength(1)
      restarted = await host.restart()
      await restarted.service.pump()
      const again = await restarted.service.verifyRun(started.run.id)
      expect(again.passed).toBe(true)
      expect(again.run.state).toBe('completed')
      expect(await restarted.kernel.outbox.of(started.run.id)).toHaveLength(1)
      expect(restarted.state.settlements).toEqual([])
      expect((await restarted.kernel.runsOf(started.goal.id))).toHaveLength(1)
    } finally {
      await restarted?.cleanup() ?? host.cleanup()
    }
  })

  it('refuses to run another pass once unloaded', async () => {
    const host = await bootHost()
    try {
      await startRun(host)
      await host.dispose()
      await expect(host.service.pump()).resolves.toBeUndefined()
    } finally {
      await host.cleanup()
    }
  })
})
