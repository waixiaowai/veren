/**
 * The deadline failure path of a bounded run. A trial or test-case run that runs out of
 * time is failed in the kernel *with* its settlement delivery, exactly like the token
 * budget path does for verified runs: the business is released once, `passed` is false and
 * the evidence names the deadline, so the outcome is auditable from the outbox.
 *
 * 受限运行的截止失败路径。超时的试用或测试案例运行在内核里连同结算投递一起判失败，与已验收运行的 token
 * 预算路径一致：业务只释放一次、`passed` 为 false、证据写明截止原因，因此结果可从 outbox 审计。
 *
 * @module @veren/game-runner/economy-deadline
 */

import type { Delivery, GoalRow, RunFence } from '@veren/game-kernel'
import { settlementPayload } from './settlement-bridge.ts'

/** The run as the deadline path reads it. 截止路径读取的运行。 */
export interface DeadlineRun {
  readonly state: string
  readonly attempt: number
  readonly sessionId: string
  readonly goalId: string
}

/** The kernel calls the deadline path needs. 截止路径需要的内核调用。 */
export interface DeadlineKernel {
  goal(goalId: string): Promise<GoalRow | undefined>
  failWithDelivery(runId: string, reason: string, delivery: Delivery, fence: RunFence): Promise<unknown>
}

/** Build the settlement row of one run that ran out of time. 构造一次超时运行的结算行。 */
export function deadlineDelivery(goal: GoalRow | undefined, runId: string, reason: string): Delivery {
  return { kind: 'character.settle', payload: settlementPayload(goal, runId, false, [reason]) }
}

/** Whether the run is still leased and can be failed at all. 运行是否仍被租用、是否能被判失败。 */
export function isLive(state: string): boolean {
  return state === 'dispatched' || state === 'retryable' || state === 'observing' || state === 'verifying'
}

/**
 * Fail one live run with its settlement delivery, so a deadline never leaves the business
 * waiting. A run that already reached a terminal state is left alone; the caller then only
 * reports the outcome it finds.
 * 让一次仍活跃的运行连同结算投递一起失败，截止绝不会让业务干等。已到终局的运行不动；调用方只回报它看到的终局。
 * @param kernel - the kernel calls.
 * @param run - the run the caller read.
 * @param runId - the run id.
 * @param reason - the deadline reason written into the evidence.
 * @returns whether the run was failed here.
 */
export async function failAtDeadline(
  kernel: DeadlineKernel, run: DeadlineRun, runId: string, reason: string,
): Promise<boolean> {
  if (!isLive(run.state)) return false
  const goal = await kernel.goal(run.goalId).catch(() => undefined)
  await kernel.failWithDelivery(runId, reason, deadlineDelivery(goal, runId, reason), {
    attempt: run.attempt, sessionId: run.sessionId,
  })
  return true
}
