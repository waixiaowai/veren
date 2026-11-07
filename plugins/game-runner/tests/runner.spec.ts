/**
 * The runner's deterministic parts: the work message a session receives and the
 * file-existence verdict a run receives. No host, no model — these are the pieces
 * that must not depend on either to be trustworthy.
 *
 * 运行器的确定性部分：会话收到的工作消息，与运行得到的文件存在性裁决。不需要宿主、不需要模型——
 * 这些部分必须不依赖它们才可信。
 *
 * @module @veren/game-runner/tests/runner
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { DispatchInput, GoalRow, RunRow } from '@veren/game-kernel'
import { promptFor } from '../src/host-worker.ts'
import { FileVerifier, targetOf } from '../src/verifier.ts'

/** One goal used by the cases. 用例使用的目标。 */
const GOAL: GoalRow = {
  id: 'goal_1', title: 'summarise notes', description: 'write summary.md from notes',
  acceptance: ['summary.md'], budgetVc: 0, budgetTokens: 0,
  stopConditions: { maxRuns: 0, maxConsecutiveFailures: 3 }, status: 'active', revision: 1,
  createdBy: 'tester', workspace: '', metadata: {}, createTime: 0, updateTime: 0,
}

/** One run used by the cases. 用例使用的运行。 */
const RUN: RunRow = {
  id: 'run_1', goalId: 'goal_1', goalRevision: 1, state: 'observing', attempt: 1,
  leaseUntil: 0, sessionId: 'session_1', idempotencyKey: 'goal:goal_1:rev:1', lastError: '',
  evidence: [], createTime: 0, updateTime: 0,
}

/** The dispatch input the cases share. 用例共用的投递输入。 */
const INPUT: DispatchInput = { run: RUN, goal: GOAL }

const temporaryDirectories: string[] = []

afterEach(async () => {
  for (const directory of temporaryDirectories.splice(0)) await rm(directory, { recursive: true, force: true })
})

describe('work message', () => {
  it('names the goal, every acceptance item and the run identity', () => {
    const prompt = promptFor(INPUT)
    expect(prompt).toContain('summarise notes')
    expect(prompt).toContain('- summary.md')
    expect(prompt).toContain('run_1')
    expect(prompt).toContain('Do not claim success')
  })
})

describe('file verifier', () => {
  it('passes only when every accepted file exists and is non-empty', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'game-runner-'))
    temporaryDirectories.push(workspace)
    await writeFile(join(workspace, 'summary.md'), '# summary\n')
    const verifier = new FileVerifier({ cwd: workspace })
    const result = await verifier.verify({ run: RUN, goal: { ...GOAL, workspace } })
    expect(result.passed).toBe(true)
    expect(result.evidence[0]).toContain('summary.md')
  })

  it('fails with a missing-file evidence line instead of guessing', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'game-runner-'))
    temporaryDirectories.push(workspace)
    const verifier = new FileVerifier({ cwd: workspace })
    const result = await verifier.verify({ run: RUN, goal: { ...GOAL, workspace } })
    expect(result.passed).toBe(false)
    expect(result.evidence).toContain('missing: summary.md')
  })

  it('refuses an acceptance item that is not a file claim', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'game-runner-'))
    temporaryDirectories.push(workspace)
    const verifier = new FileVerifier({ cwd: workspace })
    const result = await verifier.verify({
      run: RUN, goal: { ...GOAL, workspace, acceptance: ['the summary reads well'] },
    })
    expect(result.passed).toBe(false)
    expect(result.evidence[0]).toBe('needs human: the summary reads well')
    expect(targetOf('file:notes/out.md', workspace)).toEqual({ workspace, path: 'notes/out.md' })
  })
})
