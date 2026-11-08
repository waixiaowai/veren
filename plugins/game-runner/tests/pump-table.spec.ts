/**
 * The recovery table on its own: every state the pump may find gets one decision, and
 * the decision is a pure function of the run, its lease, its session liveness and its
 * attempt budget. No host, no database — the matrix is read as a table.
 *
 * 单独检验恢复表：泵可能遇到的每个状态都得到一个结论，而结论只是运行、其租约、会话存活与尝试预算的纯函数。
 * 不需要宿主、不需要数据库——矩阵即表。
 *
 * @module @veren/game-runner/tests/pump-table
 */

import { describe, expect, it } from 'vitest'
import { recoveryAction, type RecoveryAction, type RecoveryView } from '../src/pump.ts'
import type { RunRow, RunState } from '@veren/game-kernel'

/** One run in a state, with configurable lease and attempt. 处于某状态、租约与尝试可配置的一次运行。 */
function runOf(state: RunState, attempt = 1, leaseUntil = 0): RunRow {
  return {
    id: `run-${state}`, goalId: 'goal-1', goalRevision: 1, state, attempt, leaseUntil,
    sessionId: 'session-1', idempotencyKey: 'k', lastError: '', evidence: [], nextAttemptAt: 0,
    snapshot: undefined, plan: undefined, createTime: 0, updateTime: 0,
  }
}

/** The facts the table reads: now, session liveness and budget. 表读取的事实：当前时刻、会话存活与预算。 */
function viewOf(options: { readonly alive?: boolean; readonly spent?: boolean } = {}): RecoveryView {
  return { now: 1_000, sessionAlive: options.alive ?? true, attemptsSpent: options.spent ?? false }
}

/** Shorthand for one decision. 一个结论的简写。 */
const kind = (action: RecoveryAction): string => action.kind

describe('recovery table', () => {
  it('waits while a dispatched run still holds its lease', () => {
    expect(kind(recoveryAction(runOf('dispatched', 1, 2_000), viewOf()))).toBe('wait')
    expect(kind(recoveryAction(runOf('observing', 1, 2_000), viewOf()))).toBe('wait')
    expect(kind(recoveryAction(runOf('verifying', 1, 2_000), viewOf()))).toBe('wait')
  })

  it('renews a lapsed dispatch only while its session is still loaded', () => {
    expect(kind(recoveryAction(runOf('dispatched', 1, 500), viewOf({ alive: true })))).toBe('renew')
    expect(kind(recoveryAction(runOf('dispatched', 1, 500), viewOf({ alive: false })))).toBe('retry')
  })

  it('verifies a lapsed observation or verification regardless of the session', () => {
    expect(kind(recoveryAction(runOf('observing', 1, 500), viewOf({ alive: false })))).toBe('verify')
    expect(kind(recoveryAction(runOf('verifying', 1, 500), viewOf({ alive: false })))).toBe('verify')
  })

  it('waits on a leased claim: the kernel reclaims it after expiry', () => {
    expect(kind(recoveryAction(runOf('leased', 1, 2_000), viewOf()))).toBe('wait')
    expect(kind(recoveryAction(runOf('leased', 1, 500), viewOf()))).toBe('wait')
  })

  it('fails a retryable run only once its attempts are spent', () => {
    expect(kind(recoveryAction(runOf('retryable', 3), viewOf({ spent: true })))).toBe('fail')
    expect(kind(recoveryAction(runOf('retryable', 1), viewOf({ spent: false })))).toBe('wait')
  })

  it('leaves every state without a recovery step alone', () => {
    for (const state of ['queued', 'waiting', 'revising', 'completed', 'stopped', 'failed'] as const) {
      expect(kind(recoveryAction(runOf(state), viewOf()))).toBe('wait')
    }
  })
})
