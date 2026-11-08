/**
 * The license-driven plan seam of the plugin-author economy. A dispatch whose person
 * holds real plugin licences plans from those exact versions: the preset's birth tools,
 * the licensed tools, the skills at their learned levels, and the trial caps when the run
 * is a trial. A deployment without licence facts cannot plan a run at all: the planner
 * fails loud instead of falling back to a conservative plan.
 *
 * 插件作者经济的 license 驱动计划接缝。人物持有真实插件授权时，派发就按那些确切版本做计划：预设出生工具、
 * 已授权工具、已学等级的技能，以及试用运行的上限。没有授权事实的部署继续走装备路径，直到 character 侧开始
 * 提供它们（Phase A 保持附加式）。
 *
 * @module @veren/game-runner/license-plan
 */

import { planFor, type ExecutionPlanV2, type LearnedSkill, type LicensedPlugin, type PlanInputV2, type TrialLimits } from '@veren/game-domain'
import type { GoalRow, RunPlan } from '@veren/game-kernel'
import { refuse } from '@veren/game-character'
import { PluginScopeError } from './license-scope.ts'

/** One licensed plugin as the runner needs it: the domain snapshot plus the package it installs. 运行器需要的已授权插件：domain 快照加它安装的包名。 */
export interface RunnerLicense extends LicensedPlugin {
  /** The host package this licence installs. 该授权安装的宿主包。 */
  readonly packageName: string
}

/** Everything one dispatch may run under: the person's licences and the trial caps. 一次派发可依据的全部事实：人物授权与试用上限。 */
export interface LicenseSnapshot {
  readonly personId: string
  /** The dsh agent preset the work session starts with. 工作会话启动所用的 dsh agent 预设。 */
  readonly preset: string
  /** The profession the plan works as. 计划按此职业工作。 */
  readonly profession: string
  /** The person's current focus, 0..1000. 人物当前专注，0..1000。 */
  readonly focus: number
  /** The exact licensed plugin versions, with the packages they install. 确切授权的插件版本及其安装的包。 */
  readonly licenses: readonly RunnerLicense[]
  /** The person's learned skill levels. 人物已学的技能等级。 */
  readonly skills: readonly LearnedSkill[]
  /** The caps of a trial run, absent for a fully licensed run. 试用运行的上限；完整授权运行时缺省。 */
  readonly trial?: TrialLimits
  /** The workspace root a trial may run inside; absent means the trial must name none. 试用允许运行的工作区根；缺省表示试用不得点名工作区。 */
  readonly trialWorkspace?: string
}

/** Where the runner reads one person's licences. 运行器读取某人物授权的地方。 */
export type LicenseSource = (personId: string) => Promise<LicenseSnapshot | undefined>

/** Project one domain plan onto the kernel's persisted run plan; assets are the licensed packages, not their tools. 把一份 domain 计划投影为内核持久化的运行计划；资产是已授权包，而不是其工具。 */
export function runPlanOf(plan: ExecutionPlanV2, licenses: readonly RunnerLicense[], trial?: TrialLimits): RunPlan {
  return {
    fingerprint: plan.fingerprint,
    tokenBudget: trial === undefined ? plan.tokenBudget : Math.min(plan.tokenBudget, trial.trialTokens),
    steps: plan.steps,
    assets: licenses.map(license => ({ id: license.packageName, label: `${license.packageName}@${license.version}`, slot: 'plugin' })),
    skills: (plan.skills ?? []).map(skill => ({ skillId: skill.skillId, level: skill.level, installRef: skill.plugin })),
    refused: [],
  }
}

/**
 * Plan one dispatch from real licences.
 * @param snapshot - the person's licences and trial caps.
 * @param goal - the goal being dispatched, for its acceptance and workspace.
 * @returns the acceptance the verifier must prove and the plan the worker runs.
 */
export async function licensePlanOf(
  snapshot: LicenseSnapshot, goal: GoalRow,
): Promise<{ readonly acceptance: readonly string[]; readonly plan: RunPlan }> {
  assertTrialWorkspace(snapshot, goal.workspace)
  const input: PlanInputV2 = {
    profession: snapshot.profession, preset: snapshot.preset, licenses: snapshot.licenses,
    skills: snapshot.skills ?? [], acceptance: goal.acceptance, focus: snapshot.focus,
  }
  try {
    const plan = planFor(input)
    return { acceptance: plan.checks, plan: runPlanOf(plan, snapshot.licenses, snapshot.trial) }
  } catch (error: unknown) {
    throw refuse('GAME_PLAN_UNAVAILABLE', `the licensed plan of ${snapshot.personId} could not be resolved: ${messageOf(error)}`, {
      goalId: goal.id, personId: snapshot.personId,
    })
  }
}

/** A trial never runs in the buyer's own workspace; only the trial root it named is allowed. 试用绝不在买家自己的工作区运行；只允许它点名的试用根。 */
function assertTrialWorkspace(snapshot: LicenseSnapshot, workspace: string): void {
  if (snapshot.trial === undefined) return
  const root = (snapshot.trialWorkspace ?? '').trim()
  if (root === '') {
    throw new PluginScopeError('PLUGIN_PERMISSION_DENIED', 'a trial run must name a trial workspace, not the buyer workspace', {
      workspace,
    })
  }
  if (!isInside(root, workspace)) {
    throw new PluginScopeError('PLUGIN_PERMISSION_DENIED', `trial workspace ${workspace} is outside the trial root ${root}`, {
      workspace, trialWorkspace: root,
    })
  }
}

/** Whether one path stays inside a root after normalization. 路径规范化后是否仍在根之内。 */
function isInside(root: string, workspace: string): boolean {
  const normalizedRoot = root.replaceAll('\\', '/').replace(/\/+$/u, '')
  const normalizedWorkspace = workspace.replaceAll('\\', '/').replace(/\/+$/u, '')
  return normalizedWorkspace === normalizedRoot || normalizedWorkspace.startsWith(`${normalizedRoot}/`)
}

/** Read one failure's message without letting a thrown non-Error escape the diagnosis. 读取一次失败的消息，避免非 Error 值逃逸诊断。 */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
