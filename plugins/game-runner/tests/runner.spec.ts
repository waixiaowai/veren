/**
 * The runner's deterministic parts: the attempt-stamped work message a session
 * receives, the plan it must follow, and the snapshot-based verdict a run receives
 * (a file that existed before dispatch does not count; a path that escapes the
 * workspace is refused). No host, no model — these pieces must not depend on either
 * to be trustworthy.
 *
 * 运行器的确定性部分：会话收到的带尝试号工作消息、它必须遵守的计划，以及基于快照的验收结论（派发前就存在的文件
 * 不算数；逃出工作区的路径被拒绝）。不需要宿主、不需要模型——这些部分必须不依赖它们才可信。
 *
 * @module @veren/game-runner/tests/runner
 */

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { snapshotWorkspace, type DispatchInput, type GoalRow, type RunRow } from '@veren/game-kernel'
import { promptFor } from '../src/host-worker.ts'
import { settlementPayload } from '../src/settlement-bridge.ts'
import { FileVerifier, parseAcceptance, resolveInside } from '../src/verifier.ts'

/** One goal used by the cases. 用例使用的目标。 */
const GOAL: GoalRow = {
  id: 'goal_1', title: 'summarise notes', description: 'write summary.md from notes',
  acceptance: ['summary.md'], budgetVc: 0, budgetTokens: 0,
  stopConditions: { maxRuns: 0, maxConsecutiveFailures: 3 }, status: 'active', revision: 1,
  createdBy: 'tester', workspace: '', metadata: {}, createTime: 0, updateTime: 0,
}

/** One run used by the cases. 用例使用的运行。 */
const RUN: RunRow = {
  id: 'run_1', goalId: 'goal_1', goalRevision: 1, state: 'observing', attempt: 2,
  leaseUntil: 0, sessionId: 'session_1', idempotencyKey: 'goal:goal_1:rev:1', lastError: '',
  evidence: [], nextAttemptAt: 0, snapshot: undefined,
  plan: { fingerprint: 'f'.repeat(32), tokenBudget: 5_000, steps: ['read', 'write'] },
  createTime: 0, updateTime: 0,
}

/** The dispatch input the cases share. 用例共用的投递输入。 */
const INPUT: DispatchInput = { run: RUN, goal: GOAL }

const temporaryDirectories: string[] = []

afterEach(async () => {
  for (const directory of temporaryDirectories.splice(0)) await rm(directory, { recursive: true, force: true })
})

/** Create one temporary workspace. 创建一个临时工作区。 */
async function workspace(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'game-runner-'))
  temporaryDirectories.push(directory)
  return directory
}

describe('work message', () => {
  it('carries the goal, acceptance, attempt and plan steps', () => {
    const prompt = promptFor(INPUT)
    expect(prompt).toContain('summarise notes')
    expect(prompt).toContain('- summary.md')
    expect(prompt).toContain('attempt 2')
    expect(prompt).toContain('read -> write')
    expect(prompt).toContain('Token budget: 5000')
    expect(prompt).toContain('Do not claim success')
  })
})

describe('settlement payload', () => {
  it('stamps the real verdict and the goal business relation, not a pre-guess', () => {
    const goal: GoalRow = { ...GOAL, createdBy: 'worker-a', metadata: { questId: 'quest-first-summary' } }
    const payload = settlementPayload(goal, 'run_1', false, ['missing: summary.md'])
    expect(payload).toEqual({
      runId: 'run_1', goalId: 'goal_1', worker: 'worker-a', questId: 'quest-first-summary',
      contractId: '', projectId: '', workspace: '', passed: 'false', evidence: 'missing: summary.md',
    })
    expect(settlementPayload(goal, 'run_1', true, ['written: summary.md'])).toMatchObject({ passed: 'true' })
  })
})

describe('acceptance parsing', () => {
  it('reads file, absent and human items without guessing', () => {
    expect(parseAcceptance('summary.md')).toEqual({ kind: 'file', path: 'summary.md' })
    expect(parseAcceptance('file:notes/a.md')).toEqual({ kind: 'file', path: 'notes/a.md' })
    expect(parseAcceptance('absent:tmp.md')).toEqual({ kind: 'absent', path: 'tmp.md' })
    expect(parseAcceptance('the report reads well')).toEqual({ kind: 'human', path: 'the report reads well' })
  })

  it('refuses absolute paths and escapes', () => {
    expect(resolveInside('C:\\work', '..\\secret.md')).toEqual({ ok: false, reason: 'path-escape' })
    expect(resolveInside('C:\\work', 'C:\\Windows\\win.ini')).toEqual({ ok: false, reason: 'absolute-path' })
    expect(resolveInside('C:\\work', 'a/b.md')).toEqual({ ok: true, absolute: join('C:\\work', 'a/b.md') })
  })
})

describe('file verifier', () => {
  it('accepts a file that did not exist before dispatch', async () => {
    const root = await workspace()
    const before = await snapshotWorkspace(root)
    await writeFile(join(root, 'summary.md'), '# summary\n')
    const result = await new FileVerifier({ cwd: root }).verify(INPUT, before)
    expect(result.passed).toBe(true)
    expect(result.evidence.join(' ')).toContain('written this run')
  })

  it('refuses a pre-existing file that was not changed by the run', async () => {
    const root = await workspace()
    await writeFile(join(root, 'summary.md'), '# summary\n')
    const before = await snapshotWorkspace(root)
    const result = await new FileVerifier({ cwd: root }).verify(INPUT, before)
    expect(result.passed).toBe(false)
    expect(result.evidence.join(' ')).toContain('unchanged since dispatch')
  })

  it('accepts a pre-existing file the run rewrote', async () => {
    const root = await workspace()
    await writeFile(join(root, 'summary.md'), 'old body')
    const before = await snapshotWorkspace(root)
    await writeFile(join(root, 'summary.md'), 'new body that is longer')
    const result = await new FileVerifier({ cwd: root }).verify(INPUT, before)
    expect(result.passed).toBe(true)
    expect(result.evidence.join(' ')).toContain('changed this run')
  })

  it('refuses an escape, a missing file, free text and a run with no snapshot', async () => {
    const root = await workspace()
    await mkdir(join(root, 'nested'), { recursive: true })
    const before = await snapshotWorkspace(root)
    const escape = await new FileVerifier({ cwd: root }).verify({ run: RUN, goal: { ...GOAL, workspace: root, acceptance: ['../secret.md'] } }, before)
    expect(escape.passed).toBe(false)
    expect(escape.evidence.join(' ')).toContain('path-escape')
    const missing = await new FileVerifier({ cwd: root }).verify({ run: RUN, goal: { ...GOAL, workspace: root, acceptance: ['nope.md'] } }, before)
    expect(missing.evidence.join(' ')).toContain('missing: nope.md')
    const human = await new FileVerifier({ cwd: root }).verify({ run: RUN, goal: { ...GOAL, workspace: root, acceptance: ['reads well'] } }, before)
    expect(human.evidence.join(' ')).toContain('needs human')
    const noSnapshot = await new FileVerifier({ cwd: root }).verify({ run: RUN, goal: { ...GOAL, workspace: root } }, undefined)
    expect(noSnapshot.passed).toBe(false)
    expect(noSnapshot.evidence.join(' ')).toContain('no pre-dispatch snapshot')
  })

  it('passes when a file the goal wants gone is really gone', async () => {
    const root = await workspace()
    await writeFile(join(root, 'stale.md'), 'old')
    const before = await snapshotWorkspace(root)
    await rm(join(root, 'stale.md'))
    const result = await new FileVerifier({ cwd: root }).verify({ run: RUN, goal: { ...GOAL, workspace: root, acceptance: ['absent:stale.md'] } }, before)
    expect(result.passed).toBe(true)
  })
})
