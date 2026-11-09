/**
 * Executable assertions: a test case's checks really run — a tool call through the host
 * runtime, a file inside the restricted workspace, a kernel fact — and a case with no
 * executable assertion is never auto-passed. Every line becomes evidence, and a missing
 * live scope fails instead of silently skipping the check.
 *
 * 可执行断言：测试案例的检查真的执行——经宿主运行时的一次工具调用、受限工作区内的一个文件、一条内核事实 ——
 * 没有可执行断言的案例绝不自动通过。每行都成为证据，作用域缺失时失败而不是静默跳过检查。
 *
 * @module @veren/game-runner/tests/assertions
 */

import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { TestCaseAssertion } from '@veren/game-domain'
import { runAssertions, type AssertionScope } from '../src/economy-assertions.ts'

/** A live agent scope whose tool runtime returns the scripted text. 工具运行时返回脚本化文本的存活 agent 作用域。 */
function scopeWith(text: string, isError = false): AssertionScope {
  const tools = {
    execute: async () => ({ results: [{ result: { isError, content: [{ type: 'text', text }] } }] }),
  }
  return {
    agent: { ctx: { get: (name: string) => name === 'tools' ? tools : undefined } } as never,
    workspace: mkdtempSync(join(tmpdir(), 'assertions-space-')),
  }
}

/** A kernel read over fixed facts. 基于固定事实的内核读取。 */
function kernelOf(facts: Readonly<Record<string, Readonly<Record<string, unknown>>>>) {
  return { lastFact: async (runId: string, kind: string) => facts[`${runId}:${kind}`] }
}

/** One tool-result assertion. 一条 tool-result 断言。 */
function toolAssertion(expect: { readonly contains?: string; readonly equals?: string }): readonly TestCaseAssertion[] {
  return [{ kind: 'tool-result', tool: 'demo_assemble', args: { topic: 'demo' }, expect }]
}

describe('executable assertions', () => {
  it('passes a tool-result assertion only when the real tool output matches', async () => {
    const outcome = await runAssertions({
      runId: 'run-1', assertions: toolAssertion({ contains: 'v2:' }),
      scope: scopeWith('demo_assemble ok v2:demo'), kernel: kernelOf({}),
    })
    expect(outcome.status).toBe('pass')
    expect(outcome.evidence[0]).toContain('assertion[1] tool-result demo_assemble: pass')
  })

  it('fails a tool-result assertion the tool output does not satisfy', async () => {
    const outcome = await runAssertions({
      runId: 'run-1', assertions: toolAssertion({ contains: 'v2:' }),
      scope: scopeWith('v1:demo'), kernel: kernelOf({}),
    })
    expect(outcome.status).toBe('fail')
    expect(outcome.evidence[0]).toContain(': fail')
  })

  it('fails a tool-result assertion when the tool itself reports an error', async () => {
    const outcome = await runAssertions({
      runId: 'run-1', assertions: toolAssertion({ contains: 'v2:' }),
      scope: scopeWith('v2:demo', true), kernel: kernelOf({}),
    })
    expect(outcome.status).toBe('fail')
  })

  it('checks files inside the restricted workspace and refuses a path escape', async () => {
    const scope = scopeWith('')
    writeFileSync(join(scope.workspace, 'out.md'), '# delivered\ncontent v2')
    const pass = await runAssertions({
      runId: 'run-1',
      assertions: [{ kind: 'file', path: 'out.md', expect: { contains: 'content v2' } }],
      scope, kernel: kernelOf({}),
    })
    expect(pass.status).toBe('pass')
    const escape = await runAssertions({
      runId: 'run-1', assertions: [{ kind: 'file', path: '../secret.md' }], scope, kernel: kernelOf({}),
    })
    expect(escape.status).toBe('fail')
    expect(escape.evidence[0]).toContain('path-escape')
    const absent = await runAssertions({
      runId: 'run-1', assertions: [{ kind: 'file', path: 'missing.md', absent: true }], scope, kernel: kernelOf({}),
    })
    expect(absent.status).toBe('pass')
  })

  it('reads a kernel fact field and fails when the fact or field is missing', async () => {
    const kernel = kernelOf({ 'run-1:run.pluginScope': { installed: 'probe@1.0.0' } })
    const pass = await runAssertions({
      runId: 'run-1',
      assertions: [{ kind: 'host-fact', fact: 'run.pluginScope', field: 'installed', expect: { contains: '@1.0.0' } }],
      scope: scopeWith(''), kernel,
    })
    expect(pass.status).toBe('pass')
    const missing = await runAssertions({
      runId: 'run-1',
      assertions: [{ kind: 'host-fact', fact: 'run.pluginScope', field: 'absentField', expect: { contains: 'x' } }],
      scope: scopeWith(''), kernel,
    })
    expect(missing.status).toBe('fail')
  })

  it('never passes a case with no assertions and fails when the live scope is gone', async () => {
    const needsReview = await runAssertions({ runId: 'run-1', assertions: [], scope: scopeWith(''), kernel: kernelOf({}) })
    expect(needsReview.status).toBe('needs-review')
    const noScope = await runAssertions({ runId: 'run-1', assertions: toolAssertion({ contains: 'v2:' }), scope: undefined, kernel: kernelOf({}) })
    expect(noScope.status).toBe('fail')
    expect(noScope.evidence[0]).toMatch(/scope is no longer alive/)
  })
})
