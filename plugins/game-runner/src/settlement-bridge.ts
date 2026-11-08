/**
 * The delivery must carry the verdict the kernel actually reached, and the quest
 * must come from the goal's real business relation. The kernel builds the outbox
 * row from the verdict it is about to record, so `passed` and `evidence` in the
 * payload are the final run facts, never a pre-guess written at dispatch time.
 * 投递必须携带内核真正得到的验收结论，委托必须来自目标的真实业务关系。内核用它即将记录的结论构造 outbox 行，
 * 因此载荷里的 passed 与 evidence 是运行的最终事实，绝不是派发时的猜测。
 *
 * @module @veren/game-runner/settlement-bridge
 */

import type { GoalRow } from '@veren/game-kernel'

/** Build the settlement payload of one verified run. 构造一次已验收运行的结算载荷。 */
export function settlementPayload(
  goal: GoalRow | undefined, runId: string, passed: boolean, evidence: readonly string[],
): Readonly<Record<string, string>> {
  return {
    runId, goalId: goal?.id ?? '', worker: goal?.createdBy ?? '',
    questId: goal?.metadata['questId'] ?? '', contractId: goal?.metadata['contractId'] ?? '',
    projectId: goal?.metadata['projectId'] ?? '', workspace: goal?.workspace ?? '',
    passed: String(passed), evidence: evidence.join('\n'),
  }
}
