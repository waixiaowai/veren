/**
 * The run state machine: which transitions the kernel may write, and the stable
 * error codes that refuse everything else.
 *
 * The vocabulary is deliberately small. A restart may reclaim an expired lease,
 * so `leased → leased` is a legal "new attempt" transition; a terminal state can
 * never move again, which is what makes "one completion" true after a crash.
 *
 * 运行状态机：内核允许写哪些转移，以及拒绝其它一切时的稳定错误码。
 *
 * 词汇刻意很小。重启可以重领过期租约，因此 `leased → leased` 是合法的"新尝试"转移；终态不能再移动，
 * 这正是崩溃后"只完成一次"成立的原因。
 *
 * @module @veren/game-kernel/states
 */

import type { RunState } from './types.ts'

/** The transition table; every other pair is refused. 转移表；其它任意组合一律拒绝。 */
export const RUN_TRANSITIONS: Readonly<Record<RunState, readonly RunState[]>> = {
  queued: ['leased', 'stopped'],
  leased: ['leased', 'dispatched', 'retryable', 'waiting', 'stopped', 'failed'],
  dispatched: ['observing', 'retryable', 'waiting', 'failed'],
  observing: ['verifying', 'retryable', 'waiting', 'failed'],
  verifying: ['completed', 'retryable', 'failed'],
  revising: ['queued', 'stopped'],
  waiting: ['queued', 'stopped'],
  retryable: ['queued', 'failed', 'stopped'],
  completed: [],
  stopped: [],
  failed: [],
}

/** The kernel's stable error codes. 内核的稳定错误码。 */
export type KernelErrorCode =
  | 'GAME_NOT_FOUND'
  | 'GAME_INVALID_TRANSITION'
  | 'GAME_GOAL_NOT_ACTIVE'
  | 'GAME_GOAL_STOPPED'
  | 'GAME_RUN_TERMINAL'
  | 'GAME_LEASE_HELD'
  | 'GAME_ATTEMPTS_EXHAUSTED'
  | 'GAME_WORKER_FAILED'

/** One refusal that survives serialization. 一个可跨序列化保留的拒绝。 */
export class KernelError extends Error {
  /**
   * @param code - the stable code.
   * @param message - the human-readable reason.
   */
  constructor(readonly code: KernelErrorCode, message: string) {
    super(message)
    this.name = 'KernelError'
  }
}

/** Whether one transition is legal. 某个转移是否合法。 */
export function canTransition(from: RunState, to: RunState): boolean {
  return RUN_TRANSITIONS[from].includes(to)
}

/** Whether one state is terminal. 某个状态是否终态。 */
export function isTerminal(state: RunState): boolean {
  return RUN_TRANSITIONS[state].length === 0
}

/**
 * Refuse an illegal transition with the stable code.
 * @param from - the current state.
 * @param to - the requested state.
 */
export function assertTransition(from: RunState, to: RunState): void {
  if (!canTransition(from, to)) {
    throw new KernelError('GAME_INVALID_TRANSITION', `run cannot move from ${from} to ${to}`)
  }
}
