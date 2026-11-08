/**
 * Planner boundaries after the equipment path retired: a dispatch plans only from real
 * plugin licences. A person without a licence snapshot fails loud, a deployment without
 * the character plugin economy fails loud, and only an explicit `allowDefaultPlan`
 * internal composition may use the conservative plan. The end-to-end case proves the
 * kernel records the failure and no session is ever created.
 *
 * 装备路径退场后的计划边界：派发只按真实插件授权做计划。没有授权快照的人大声失败，没有角色插件经济的部署
 * 大声失败，只有显式 `allowDefaultPlan` 的内部组合才能用保守计划。端到端用例证明内核记录失败、从不创建会话。
 *
 * @module @veren/game-runner/tests/planner
 */

import { describe, expect, it } from 'vitest'
import type { GoalRow } from '@veren/game-kernel'
import { plannerOf } from '../src/planner.ts'
import type { LicenseSnapshot, RunnerLicense } from '../src/license-plan.ts'
import { bootHost, runNow, startRun } from './host.ts'

/** The goal the unit cases plan for. 单元用例为其做计划的目标。 */
const GOAL: GoalRow = {
  id: 'goal-1', title: 'write the report', description: 'produce the file', acceptance: ['out.md'],
  budgetVc: 0, budgetTokens: 0, stopConditions: { maxRuns: 0, maxConsecutiveFailures: 3 }, status: 'active',
  revision: 1, createdBy: 'person-a', workspace: '', metadata: {}, createTime: 0, updateTime: 0,
}

/** One licence for the fake probe package. 假 probe 包的一份授权。 */
function licenseOf(): RunnerLicense {
  return { packageName: '@test/probe', version: '1.0.0', tools: [{ name: 'license_probe' }], skills: [] }
}

/** One snapshot that answers for the goal owner. 为目的人员提供答案的快照。 */
function snapshotOf(): LicenseSnapshot {
  return {
    personId: 'person-a', preset: 'standard', profession: 'researcher', focus: 500,
    licenses: [licenseOf()], skills: [],
  }
}

describe('planner boundaries', () => {
  it('plans from licences alone, with no character surface involved', async () => {
    const result = await plannerOf([], { licenses: async () => snapshotOf() })
      .plan({ goal: GOAL, run: {} as never, workspace: '' })
    expect(result.plan.assets?.map(asset => asset.id)).toEqual(['@test/probe'])
    expect(result.plan.fingerprint).not.toBe('default:game')
  })

  it('fails loud with one log line when the person has no licence snapshot', async () => {
    const logged: string[] = []
    const planner = plannerOf([], { licenses: async () => undefined, logger: message => { logged.push(message) } })
    await expect(planner.plan({ goal: GOAL, run: {} as never, workspace: '' })).rejects.toMatchObject({
      code: 'GAME_PLAN_UNAVAILABLE', details: { reason: 'no-licence-snapshot', personId: 'person-a', goalId: 'goal-1' },
    })
    expect(logged).toEqual(['game-runner: no plugin licence snapshot for person-a; this run cannot be planned'])
  })

  it('fails loud when the deployment composes no plugin economy at all', async () => {
    const logged: string[] = []
    const planner = plannerOf([], { logger: message => { logged.push(message) } })
    await expect(planner.plan({ goal: GOAL, run: {} as never, workspace: '' }))
      .rejects.toMatchObject({ code: 'GAME_PLAN_UNAVAILABLE', details: { reason: 'no-plugin-economy' } })
    expect(logged[0]).toMatch(/no plugin licence seam/)
  })

  it('uses the conservative plan only when the caller explicitly allows it', async () => {
    const result = await plannerOf(['out.md'], { allowDefaultPlan: true }).plan({ goal: GOAL, run: {} as never, workspace: '' })
    expect(result.plan).toEqual({ fingerprint: 'default:game', tokenBudget: 0, steps: [] })
    expect(result.acceptance).toEqual(['out.md'])
  })

  it('fails the dispatch without creating a session when the licence snapshot is missing', async () => {
    const host = await bootHost({ withoutLicenseSeams: true })
    try {
      const started = await startRun(host)
      expect(started.tick.kind).toBe('failed')
      expect(host.state.creates).toEqual([])
      expect((await runNow(host, started.run.id)).lastError).toMatch(/composes no character plugin economy|no plugin licence seam|no plugin licence snapshot/)
    } finally {
      await host.cleanup()
    }
  })
})
