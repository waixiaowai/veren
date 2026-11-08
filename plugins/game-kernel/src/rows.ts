/**
 * Map persisted kernel rows onto the public shapes every other module reads.
 *
 * These mappings are the single place where snake-case columns become the camel-case
 * records the rest of the package (and the game) understands; keeping them separate
 * stops the row layout from leaking into scheduling, fencing or the façade.
 *
 * 把持久的内核行映射为其它模块读取的公开形状。
 *
 * 这些映射是 snake_case 列变成包内其余部分（以及游戏）所理解的 camelCase 记录的唯一位置；把它们独立出来，
 * 行布局就不会泄漏进调度、围栏或门面。
 *
 * @module @veren/game-kernel/rows
 */

import type { GoalEntity, RunEntity } from './entities.ts'
import type { GoalRow, RunPlan, RunRow, RunState, StopConditions, WorkspaceSnapshot } from './types.ts'

/**
 * Map one goal row onto the public shape.
 * @param row - the persisted goal.
 * @returns the public goal.
 */
export function toGoal(row: GoalEntity): GoalRow {
  return {
    id: row.id, title: row.title, description: row.description, acceptance: row.acceptance_json,
    budgetVc: Number(row.budget_vc), budgetTokens: Number(row.budget_tokens),
    stopConditions: JSON.parse(row.stop_conditions_json) as StopConditions,
    status: row.status as GoalRow['status'], revision: Number(row.revision), createdBy: row.created_by,
    workspace: row.workspace, metadata: row.metadata_json === '' ? {} : JSON.parse(row.metadata_json) as Record<string, string>,
    createTime: Number(row.create_time), updateTime: Number(row.update_time),
  }
}

/**
 * Map one run row onto the public shape.
 * @param row - the persisted run.
 * @returns the public run.
 */
export function toRun(row: RunEntity): RunRow {
  return {
    id: row.id, goalId: row.goal_id, goalRevision: Number(row.goal_revision),
    state: row.state as RunState, attempt: Number(row.attempt), leaseUntil: Number(row.lease_until),
    sessionId: row.session_id, idempotencyKey: row.idempotency_key, lastError: row.last_error,
    evidence: row.evidence_json, nextAttemptAt: Number(row.next_attempt_at),
    snapshot: row.snapshot_json === '' || row.snapshot_json === 'null' ? undefined : JSON.parse(row.snapshot_json) as WorkspaceSnapshot,
    plan: row.plan_json === '' || row.plan_json === 'null' ? undefined : JSON.parse(row.plan_json) as RunPlan,
    createTime: Number(row.create_time), updateTime: Number(row.update_time),
  }
}
