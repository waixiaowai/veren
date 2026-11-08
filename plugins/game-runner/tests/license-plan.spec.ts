/**
 * License-driven planning: a person with real plugin licences plans from those exact
 * versions (birth tools plus licensed tools, skills at their learned levels), a trial is
 * capped and confined to its own workspace root, and a deployment without licence facts
 * falls back to the equipment plan with one explicit log line instead of guessing.
 *
 * license 驱动计划：持有真实插件授权的人物按那些确切版本做计划（出生工具加授权工具、已学等级技能），试用受上限
 * 约束并限定在自己的工作区根内；没有授权事实的部署退回装备计划并打一行明确日志，而不是猜测。
 *
 * @module @veren/game-runner/tests/license-plan
 */

import { describe, expect, it } from 'vitest'
import type { GoalRow } from '@veren/game-kernel'
import { licensePlanOf, runPlanOf, type LicenseSnapshot, type RunnerLicense } from '../src/license-plan.ts'
import { plannerOf } from '../src/planner.ts'

/** The goal the unit cases plan for. 单元用例为其做计划的目标。 */
const GOAL: GoalRow = {
  id: 'goal-1', title: 'ship the plugin', description: 'produce the file', acceptance: ['out.md'],
  budgetVc: 0, budgetTokens: 0, stopConditions: { maxRuns: 0, maxConsecutiveFailures: 3 }, status: 'active',
  revision: 1, createdBy: 'person-a', workspace: '/trial-root/work', metadata: {}, createTime: 0, updateTime: 0,
}

/** One licence for a fake package. 一个假包的一份授权。 */
function licenseOf(packageName: string, version: string, tools: readonly string[]): RunnerLicense {
  return { packageName, version, tools: tools.map(name => ({ name })), skills: [] }
}

/** One licence snapshot for the planning cases. 计划用例使用的授权快照。 */
function snapshotOf(overrides: Partial<LicenseSnapshot> = {}): LicenseSnapshot {
  return {
    personId: 'person-a', preset: 'standard', profession: 'researcher', focus: 500,
    licenses: [licenseOf('@test/probe', '1.0.0', ['license_probe'])], skills: [], ...overrides,
  }
}

describe('license-driven planning', () => {
  it('plans from the exact licensed versions, their tools and the preset birth tools', async () => {
    const { plan } = await licensePlanOf(snapshotOf(), GOAL)
    expect(plan.assets?.map(asset => asset.id)).toEqual(['@test/probe'])
    expect(plan.assets?.map(asset => asset.label)).toEqual(['@test/probe@1.0.0'])
    expect(plan.assets?.map(asset => asset.slot)).toEqual(['plugin'])
    expect(plan.steps.length).toBeGreaterThan(0)
    expect(plan.tokenBudget).toBeGreaterThan(0)
    expect(plan.fingerprint).not.toBe('default:game')
  })

  it('caps a trial budget by its licence limits', async () => {
    const trial = { trialTokens: 40, trialMinutes: 1, workspace: 'trial-restricted' as const, tools: ['license_probe'] }
    const { plan } = await licensePlanOf(snapshotOf({ trial, trialWorkspace: '/trial-root' }), GOAL)
    expect(plan.tokenBudget).toBe(40)
  })

  it('confines a trial to its own workspace root', async () => {
    const trial = { trialTokens: 40, trialMinutes: 1, workspace: 'trial-restricted' as const, tools: ['license_probe'] }
    await expect(licensePlanOf(snapshotOf({ trial }), GOAL))
      .rejects.toMatchObject({ code: 'PLUGIN_PERMISSION_DENIED' })
    await expect(licensePlanOf(snapshotOf({ trial, trialWorkspace: '/other-work' }), GOAL))
      .rejects.toMatchObject({ code: 'PLUGIN_PERMISSION_DENIED', details: { trialWorkspace: '/other-work' } })
  })

  it('projects a domain plan onto the persisted run plan', () => {
    const plan = runPlanOf({
      profession: 'researcher', tokenBudget: 900, steps: ['read', 'outline'], tools: ['read', 'license_probe'],
      skills: [{ skillId: 'note-taking', level: 2, plugin: '@test/probe', name: 'note', addedSteps: [] }],
      checks: ['out.md'], risksRemoved: [], fingerprint: 'a'.repeat(32),
    }, [licenseOf('@test/probe', '1.0.0', ['license_probe'])])
    expect(plan).toEqual({
      fingerprint: 'a'.repeat(32), tokenBudget: 900, steps: ['read', 'outline'],
      assets: [{ id: '@test/probe', label: '@test/probe@1.0.0', slot: 'plugin' }],
      skills: [{ skillId: 'note-taking', level: 2, installRef: '@test/probe' }], refused: [],
    })
  })

  it('plans from licences alone, with no character surface involved', async () => {
    const planner = plannerOf([], { licenses: async () => snapshotOf() })
    const result = await planner.plan({ goal: GOAL, run: {} as never, workspace: '' })
    expect(result.plan.assets?.map(asset => asset.id)).toEqual(['@test/probe'])
    expect(result.plan.fingerprint).not.toBe('default:game')
  })

  it('fails loud with one log line when the person has no licence snapshot', async () => {
    const logged: string[] = []
    const planner = plannerOf([], { licenses: async () => undefined, logger: message => { logged.push(message) } })
    await expect(planner.plan({ goal: GOAL, run: {} as never, workspace: '' }))
      .rejects.toMatchObject({ code: 'GAME_PLAN_UNAVAILABLE', details: { reason: 'no-licence-snapshot', personId: 'person-a' } })
    expect(logged).toEqual(['game-runner: no plugin licence snapshot for person-a; this run cannot be planned'])
  })

  it('fails loud when this deployment composes no plugin economy at all', async () => {
    const logged: string[] = []
    const planner = plannerOf([], { logger: message => { logged.push(message) } })
    await expect(planner.plan({ goal: GOAL, run: {} as never, workspace: '' }))
      .rejects.toMatchObject({ code: 'GAME_PLAN_UNAVAILABLE', details: { reason: 'no-plugin-economy' } })
    expect(logged[0]).toMatch(/no plugin licence seam/)
  })

  it('uses the conservative plan only for an explicit internal composition', async () => {
    const result = await plannerOf(['out.md'], { allowDefaultPlan: true }).plan({ goal: GOAL, run: {} as never, workspace: '' })
    expect(result.plan).toEqual({ fingerprint: 'default:game', tokenBudget: 0, steps: [] })
    expect(result.acceptance).toEqual(['out.md'])
  })
})
