/**
 * The planner seam of the plugin-author economy. A dispatch plans only from the person's
 * real plugin licences: the preset's birth tools, the licensed tools, the learned skills
 * and the trial caps. When this deployment composes no licence seam, or the person has no
 * licence snapshot, the dispatch fails loudly with a stable code — no conservative fallback
 * is applied. Only an explicit internal/management composition that
 * sets `allowDefaultPlan` may use the conservative plan, and only when it says so.
 *
 * 插件作者经济的计划接缝。派发只按人物真实插件授权做计划：预设出生工具、已授权工具、已学技能与试用上限。
 * 本部署没有组合 license 接缝、或人物没有授权快照时，派发以稳定码大声失败——不再有装备计划可回退。只有显式
 * 设置 `allowDefaultPlan` 的内部/管理组合才能使用保守计划，且仅在它明确要求时。
 *
 * @module @veren/game-runner/planner
 */

import { refuse } from '@veren/game-character'
import type { GoalRow, Planner, RunPlan } from '@veren/game-kernel'
import { licensePlanOf, type LicenseSnapshot, type LicenseSource } from './license-plan.ts'

/** How the planner must behave when it cannot resolve a licensed plan. 无法解析授权计划时计划者的行为。 */
export interface PlannerOptions {
  /**
   * Allow the conservative default plan for an internal or management composition that
   * has no licence seam at all. A player-facing run never sets this, because an
   * unresolvable licence snapshot must fail loud.
   * 允许完全没有 license 接缝的内部/管理组合使用保守计划。面向玩家的运行绝不设置它，因为无法解析的授权快照
   * 必须大声失败。
   */
  readonly allowDefaultPlan?: boolean
  /** Resolve one person's real plugin licences; absent means this deployment has no economy. 解析人物真实插件授权；缺失表示本部署没有经济。 */
  readonly licenses?: LicenseSource
  /** Resolve one exact run's snapshot; a live seat wins over the person's bought licences. 解析某个确切运行的快照；进行中的席位优先于该人的已购授权。 */
  readonly snapshotOfRun?: (runId: string, personId: string, pin?: unknown) => Promise<LicenseSnapshot | undefined>
  /** Where a missing seam is reported, besides the structured failure. 除结构化失败之外，缺失接缝的上报位置。 */
  readonly logger?: (message: string) => void
}

/** Build the acceptance and the plan of one dispatch. 构造一次派发的验收项与计划。 */
export function plannerOf(defaultAcceptance: readonly string[], options: PlannerOptions = {}): Planner {
  return { plan: async input => await planFor(input.goal, input.run.id, defaultAcceptance, options) }
}

/** Resolve one goal's acceptance and plan from real licences. 从真实授权解析一个目标的验收项与计划。 */
async function planFor(
  goal: GoalRow, runId: string, defaultAcceptance: readonly string[], options: PlannerOptions,
): Promise<{ readonly acceptance: readonly string[]; readonly plan: RunPlan }> {
  if (options.allowDefaultPlan === true) {
    options.logger?.(`game-runner: using the conservative default plan for ${goal.createdBy}; allowDefaultPlan is set`)
    return { acceptance: defaultAcceptance, plan: defaultPlan('game', []) }
  }
  if (options.licenses === undefined && options.snapshotOfRun === undefined) {
    options.logger?.('game-runner: no plugin licence seam is composed; this run cannot be planned')
    throw refuse('GAME_PLAN_UNAVAILABLE', 'this deployment composes no character plugin economy, so a licensed plan cannot be resolved', {
      goalId: goal.id, personId: goal.createdBy, reason: 'no-plugin-economy',
    })
  }
  const snapshot = options.snapshotOfRun === undefined
    ? await options.licenses?.(goal.createdBy)
    : await options.snapshotOfRun(runId, goal.createdBy, goal.metadata['pluginSeat'])
  if (snapshot === undefined) {
    options.logger?.(`game-runner: no plugin licence snapshot for ${goal.createdBy}; this run cannot be planned`)
    throw refuse('GAME_PLAN_UNAVAILABLE', `no plugin licence snapshot answers for ${goal.createdBy}`, {
      goalId: goal.id, personId: goal.createdBy, reason: 'no-licence-snapshot',
    })
  }
  return await licensePlanOf(snapshot, goal)
}

/** The conservative plan used only by an explicit internal composition. 仅由显式内部组合使用的保守计划。 */
function defaultPlan(worker: string, steps: readonly string[]): RunPlan {
  return { fingerprint: `default:${worker}`, tokenBudget: 0, steps }
}
