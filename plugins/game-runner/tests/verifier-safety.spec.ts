/**
 * Acceptance safety: a changed file is not enough when the item declares content, a
 * reparse point is never read through, and a path that escapes the workspace fails.
 * These cases are the falsifiable side of the verifier contract.
 *
 * 验收安全：验收项声明了内容时，仅“文件变了”不够；重解析点绝不被读穿；逃出工作区的路径失败。这些用例是验收器契约
 * 可证伪的一面。
 *
 * @module @veren/game-runner/tests/verifier-safety
 */

import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { snapshotWorkspace, type DispatchInput, type GoalRow, type RunRow } from '@veren/game-kernel'
import { FileVerifier, parseAcceptance, resolveInside } from '../src/verifier.ts'

const temporary: string[] = []

afterEach(async () => {
  for (const directory of temporary.splice(0)) await rm(directory, { recursive: true, force: true })
})

/** Create one temporary workspace. 创建一个临时工作区。 */
async function workspace(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'game-runner-safety-'))
  temporary.push(directory)
  return directory
}

/** One goal naming the given acceptance over one workspace. 一个在工作区上声明给定验收项的目标。 */
function goalOf(workspace: string, acceptance: readonly string[]): GoalRow {
  return {
    id: 'goal_safety', title: 'write the summary', description: 'write summary.md', acceptance,
    budgetVc: 0, budgetTokens: 0, stopConditions: { maxRuns: 0, maxConsecutiveFailures: 3 },
    status: 'active', revision: 1, createdBy: 'tester', workspace, metadata: {}, createTime: 0, updateTime: 0,
  }
}

/** One run row for one dispatch input. 一次投递输入的运行行。 */
const RUN: RunRow = {
  id: 'run_safety', goalId: 'goal_safety', goalRevision: 1, state: 'observing', attempt: 1,
  leaseUntil: 0, sessionId: 'session_safety', idempotencyKey: 'goal:goal_safety:rev:1', lastError: '',
  evidence: [], nextAttemptAt: 0, snapshot: undefined,
  plan: { fingerprint: 'f'.repeat(32), tokenBudget: 5_000, steps: ['read', 'write'] },
  createTime: 0, updateTime: 0,
}

/** Judge one workspace after the work, starting from a fresh pre-dispatch snapshot. 从一个全新派发前快照开始判定工作后的工作区。 */
async function judge(root: string, acceptance: readonly string[], write: () => Promise<void>): Promise<{ readonly passed: boolean; readonly evidence: readonly string[] }> {
  const before = await snapshotWorkspace(root)
  await write()
  const input: DispatchInput = { run: RUN, goal: goalOf(root, acceptance) }
  return await new FileVerifier({ cwd: root }).verify(input, before)
}

describe('content rules', () => {
  it('parses a file rule, a contains rule and a json field rule', () => {
    expect(parseAcceptance('file:summary.md | contains:## Summary')).toEqual({
      kind: 'file', path: 'summary.md', rules: [{ kind: 'contains', text: '## Summary' }],
    })
    expect(parseAcceptance('report.json | json-field:meta.version')).toEqual({
      kind: 'file', path: 'report.json', rules: [{ kind: 'json-field', field: 'meta.version' }],
    })
    expect(parseAcceptance('file:summary.md')).toEqual({ kind: 'file', path: 'summary.md' })
  })

  it('marks unknown clauses, explicit human markers and free text as human, never as passing', () => {
    expect(parseAcceptance('the report reads well')).toEqual({ kind: 'human', path: 'the report reads well' })
    expect(parseAcceptance('summary.md | sounds-good:yes')).toEqual({ kind: 'human', path: 'summary.md | sounds-good:yes' })
    expect(parseAcceptance('absent:tmp.md | contains:x')).toMatchObject({ kind: 'human' })
    expect(parseAcceptance('human:judge the tone')).toEqual({ kind: 'human', path: 'judge the tone' })
  })

  it('passes when the changed file really contains the required text', async () => {
    const root = await workspace()
    const verdict = await judge(root, ['file:summary.md | contains:## Summary'], async () => {
      await writeFile(join(root, 'summary.md'), '# Notes\n\n## Summary\nall good\n')
    })
    expect(verdict.passed).toBe(true)
    expect(verdict.evidence.join(' ')).toContain('written this run')
  })

  it('fails when the file changed but its content does not satisfy the rule', async () => {
    const root = await workspace()
    const verdict = await judge(root, ['file:summary.md | contains:## Summary'], async () => {
      await writeFile(join(root, 'summary.md'), '# Notes\nno heading here\n')
    })
    expect(verdict.passed).toBe(false)
    expect(verdict.evidence.join(' ')).toContain('content rule failed (contains:## Summary)')
  })

  it('passes a JSON file with the declared field and fails without it', async () => {
    const root = await workspace()
    const good = await judge(root, ['report.json | json-field:meta.version'], async () => {
      await writeFile(join(root, 'report.json'), JSON.stringify({ meta: { version: 2 } }))
    })
    expect(good.passed).toBe(true)
    const second = await workspace()
    const bad = await judge(second, ['report.json | json-field:meta.version'], async () => {
      await writeFile(join(second, 'report.json'), JSON.stringify({ meta: { title: 'x' } }))
    })
    expect(bad.passed).toBe(false)
    expect(bad.evidence.join(' ')).toContain('content rule failed (json-field:meta.version)')
  })

  it('fails invalid JSON instead of accepting the change', async () => {
    const root = await workspace()
    const verdict = await judge(root, ['report.json | json-field:meta'], async () => {
      await writeFile(join(root, 'report.json'), '{not json')
    })
    expect(verdict.passed).toBe(false)
    expect(verdict.evidence.join(' ')).toContain('invalid json')
  })
})

describe('link and escape refusals', () => {
  it('refuses an acceptance file reached through a junction', async context => {
    const root = await workspace()
    const outside = await workspace()
    await writeFile(join(outside, 'secret.md'), '## Summary\noutside\n')
    try {
      await symlink(outside, join(root, 'link'), process.platform === 'win32' ? 'junction' : 'dir')
    } catch {
      context.skip()
      return
    }
    const verdict = await judge(root, ['link/secret.md'], async () => {
      await writeFile(join(outside, 'secret.md'), '## Summary\noutside rewritten\n')
    })
    expect(verdict.passed).toBe(false)
    expect(verdict.evidence.join(' ')).toContain('symlink')
  })

  it('refuses .., absolute paths and UNC paths before touching the file system', async () => {
    const root = await workspace()
    const before = await snapshotWorkspace(root)
    const cases = ['../secret.md', join(root, 'absolute.md'), '\\\\server\\share\\secret.md']
    for (const item of cases) {
      const input: DispatchInput = { run: RUN, goal: goalOf(root, [item]) }
      const verdict = await new FileVerifier({ cwd: root }).verify(input, before)
      expect(verdict.passed).toBe(false)
      expect(verdict.evidence.join(' ')).toContain('refused')
    }
    expect(resolveInside(root, '..\\secret.md')).toMatchObject({ ok: false })
    expect(resolveInside(root, 'nested/a.md')).toMatchObject({ ok: true })
  })

  it('refuses a symlinked file instead of reading its target (skipped when the account cannot create file symlinks)', async context => {
    const root = await workspace()
    const outside = await workspace()
    await writeFile(join(outside, 'secret.md'), '## Summary\noutside\n')
    try {
      await symlink(join(outside, 'secret.md'), join(root, 'summary.md'), 'file')
    } catch {
      context.skip()
      return
    }
    const verdict = await judge(root, ['summary.md | contains:## Summary'], async () => {
      await writeFile(join(outside, 'secret.md'), '## Summary\noutside rewritten\n')
    })
    expect(verdict.passed).toBe(false)
    expect(verdict.evidence.join(' ')).toContain('symlink')
  })

  it('still refuses a pre-existing file the run did not change', async () => {
    const root = await workspace()
    await writeFile(join(root, 'summary.md'), '## Summary\nold\n')
    const before = await snapshotWorkspace(root)
    const input: DispatchInput = { run: RUN, goal: goalOf(root, ['summary.md | contains:## Summary']) }
    const verdict = await new FileVerifier({ cwd: root }).verify(input, before)
    expect(verdict.passed).toBe(false)
    expect(verdict.evidence.join(' ')).toContain('unchanged since dispatch')
  })
})
