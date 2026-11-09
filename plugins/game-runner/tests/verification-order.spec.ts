/**
 * The verification order that makes test-case assertions real: one run reaches its verdict,
 * its test-case assertions execute while the agent scope is still alive, and only then the
 * run's resources are released. Reversing this order is exactly what made a correct run
 * report "the run agent scope is no longer alive".
 *
 * 让测试案例断言真实执行的验收顺序：运行先得到裁决，其断言仍在存活 agent 作用域内执行，然后才释放运行资源。
 * 顺序颠倒正是正确运行却回报「作用域已不存在」的原因。
 *
 * @module @veren/game-runner/tests/verification-order
 */

import { describe, expect, it } from 'vitest'
import type { GoalRow, RunRow } from '@veren/game-kernel'
import { VerificationRunner, type VerifyKernel, type VerifyPorts } from '../src/verification.ts'

/** One run row in the state the verification flow reads. 验收流程读取的一次运行行。 */
function runOf(state: string): RunRow {
  return {
    id: 'run-1', goalId: 'goal-1', goalRevision: 1, state, attempt: 1, leaseUntil: 0,
    sessionId: 'session-1', idempotencyKey: 'k', lastError: '', evidence: [], nextAttemptAt: 0,
    snapshot: undefined, plan: { fingerprint: 'f', tokenBudget: 0, steps: [] }, createTime: 0, updateTime: 0,
  } as unknown as RunRow
}

/** One goal row the verifier resolves acceptance against. 验收器解析验收项所用目标行。 */
const GOAL = {
  id: 'goal-1', title: 't', description: 'd', acceptance: ['out.md'], budgetVc: 0, budgetTokens: 0,
  stopConditions: { maxRuns: 1, maxConsecutiveFailures: 3 }, status: 'active', revision: 1,
  createdBy: 'person-a', workspace: '', metadata: {}, createTime: 0, updateTime: 0,
} as unknown as GoalRow

/** One verification composition whose order is recorded. 顺序被记录的一次验收组合。 */
function harness(order: string[]): { readonly runner: VerificationRunner; readonly state: { current: string } } {
  const state = { current: 'dispatched' }
  const kernel: VerifyKernel = {
    run: async () => runOf(state.current),
    goal: async () => GOAL,
    markObserving: async () => { state.current = 'observing'; return runOf(state.current) },
    markVerifying: async () => { state.current = 'verifying'; return runOf(state.current) },
    renewLease: async () => runOf(state.current),
    verify: async () => {
      state.current = 'completed'
      return { passed: true, run: runOf('completed') }
    },
  } as unknown as VerifyKernel
  const ports: VerifyPorts = {
    kernel: () => kernel,
    character: () => undefined,
    settings: { cwd: '.' },
    logger: () => ({ warn: (): void => {} }),
    release: () => { order.push('release') },
    beforeRelease: async () => { order.push('before-release') },
    tokensOf: () => ({ uncachedInputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }),
  }
  return { runner: new VerificationRunner(ports), state }
}

describe('verification order', () => {
  it('runs the pre-release seam before releasing a completed run', async () => {
    const order: string[] = []
    const { runner } = harness(order)
    const outcome = await runner.run('run-1')
    expect(outcome.passed).toBe(true)
    expect(order).toEqual(['before-release', 'release'])
  })

  it('still releases a run whose pre-release seam throws nowhere (seam is optional)', async () => {
    const order: string[] = []
    const { runner } = harness(order)
    await expect(runner.run('run-1')).resolves.toMatchObject({ passed: true })
    expect(order.at(-1)).toBe('release')
  })
})
