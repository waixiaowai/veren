/**
 * Bounded-run seats belong to one run, not to one person. These cases prove the three
 * promises of the seat contract: one person's two concurrent trials plan independently,
 * a terminal state releases exactly the run that reached it, and a restarted process
 * rebuilds the seats from the persisted `run.pluginRun` facts.
 *
 * 受限运行席位属于一次运行，而不是一个人。这些用例证明席位契约的三条承诺：同一个人的两个并发试用各自独立计划、
 * 终局只释放到达终局的那个运行、重启后的进程从落盘的 `run.pluginRun` 事实重建席位。
 *
 * @module @veren/game-runner/tests/seats
 */

import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { RunRow } from '@veren/game-kernel'
import { EconomyBridge, type BridgeKernel } from '../src/economy-bridge.ts'
import { licenseSnapshotOf, type CharacterEconomy, type EconomyTrialInput } from '../src/character-economy.ts'
import { plannerOf } from '../src/planner.ts'
import type { PluginFactsPort } from '../src/license-scope.ts'
import type { GameCharacterService } from '@veren/game-character'

/** The runner cwd the seats resolve their workspaces against. 席位解析工作区所用的运行器 cwd。 */
const TEST_CWD = join(tmpdir(), 'game-runner-seat-tests')

/** The shared kernel store two bridges read across a simulated restart. 两个桥在模拟重启前后读取的共享内核存储。 */
interface Store {
  readonly facts: Map<string, string>
  readonly states: Map<string, string>
}

/** One bounded-run request with an explicit trial key, version, workspace and caps. 带明确试用键、版本、工作区与上限的受限运行请求。 */
function inputOf(trialId: string, version: string, workspace: string, trialTokens = 120): EconomyTrialInput {
  return {
    kind: 'trial', trialId, personId: 'person-a', offerName: '@test/probe', version, workspace,
    policy: { priceVc: 10, trialTokens, trialMinutes: 5, upgradeNotes: '' },
    versionSpec: { version, tools: [{ name: 'license_probe' }], skills: [], tokenCost: 50 },
  }
}

/** A kernel stub over one shared store; each start mints a new run id and binds its seat first. 基于共享存储的内核桩；每次启动生成新 run id 并先绑定其席位。 */
function kernelOf(store: Store) {
  let next = 0
  const kernel: BridgeKernel = {
    run: async runId => store.states.has(runId)
      ? {
        state: store.states.get(runId) ?? 'dispatched', attempt: 1, createTime: 1_000,
        sessionId: 'session-1', goalId: 'goal-1', evidence: [], lastError: '',
      }
      : undefined,
    lastFact: async (runId, kind) => {
      const payload = store.facts.get(`${runId}:${kind}`)
      return payload === undefined ? undefined : JSON.parse(payload) as Readonly<Record<string, unknown>>
    },
    recordFact: async (runId, kind, payload) => { store.facts.set(`${runId}:${kind}`, payload) },
    fail: async () => ({ id: 'run' } as RunRow),
    runsIn: async () => [...store.states.entries()]
      .filter(([, state]) => state !== 'completed' && state !== 'failed' && state !== 'stopped')
      .map(([id]) => ({ id })),
  }
  return {
    kernel,
    start: async (_input: unknown, bindSeat?: (runId: string) => void) => {
      const runId = `run-${String(++next)}`
      store.states.set(runId, 'dispatched')
      bindSeat?.(runId)
      return { runId, goalId: `goal-${runId}` }
    },
  }
}

/** A character stub whose state carries no skills, as the current character side publishes. 状态不带 skills 的角色桩，与当前角色侧一致。 */
function characterStub(surface: CharacterEconomy): GameCharacterService {
  return {
    ...surface,
    reads: { state: async () => ({ profession: 'engineer', attributes: { focus: 500 } }) },
  } as unknown as GameCharacterService
}

/** A facts port that installs nothing. 未安装任何东西的事实端口。 */
const noFacts: PluginFactsPort = { installed: async () => undefined }

/** One bridge over the shared kernel store. 基于共享内核存储的一个桥。 */
function bridgeOf(surface: CharacterEconomy, store: Store) {
  const parts = kernelOf(store)
  const reports: { readonly trialId?: string; readonly status?: string }[] = []
  const bridge = new EconomyBridge({
    characterOf: () => characterStub(surface), facts: noFacts, snapshot: { snapshot: async () => ({ entries: [], unknown: {} }) },
    kernel: parts.kernel,
    startGoal: async (input, bindSeat) => await parts.start(input, bindSeat),
    containedVerify: async () => true,
    joinedVerify: async () => ({ passed: true, evidence: [] }),
    release: () => {}, replay: async () => 0, cwd: TEST_CWD,
    ctx: { sessions: { get: () => undefined } } as never,
    log: () => {},
  })
  bridge.attach()
  return { bridge, reports, store, start: parts.start }
}

/** The surface the seat cases publish: outcomes are collected, no bought licence exists. 席位用例发布的角色面：收集终局，无已购授权。 */
function surfaceOf(reports: readonly { trialId?: string }[]): CharacterEconomy {
  return {
    plugins: {
      licensesOf: async () => [],
      reportTrialOutcome: outcome => { (reports as { trialId?: string }[]).push(outcome) },
    },
  }
}

/** One goal row the planner cases plan for. 计划用例的目标行。 */
function goalOf() {
  return {
    id: 'goal-1', title: 'g', description: 'd', acceptance: ['out.md'], budgetVc: 0, budgetTokens: 0,
    stopConditions: { maxRuns: 0, maxConsecutiveFailures: 3 }, status: 'active', revision: 1,
    createdBy: 'person-a', workspace: '', metadata: {}, createTime: 0, updateTime: 0,
  }
}

describe('bounded-run seats', () => {
  it("keeps one person's two concurrent trials independent", async () => {
    const reports: { trialId?: string }[] = []
    const { bridge } = bridgeOf(surfaceOf(reports), { facts: new Map(), states: new Map() })
    await bridge.startTrial(inputOf('trial-1', '1.0.0', 'trials/person-a/trial-1', 120))
    await bridge.startTrial(inputOf('trial-2', '2.0.0', 'trials/person-a/trial-2', 60))

    expect(bridge.seatOfRun('run-1')).toMatchObject({ version: '1.0.0', workspaceRoot: join(TEST_CWD, 'trials/person-a/trial-1') })
    expect(bridge.seatOfRun('run-2')).toMatchObject({ version: '2.0.0', workspaceRoot: join(TEST_CWD, 'trials/person-a/trial-2') })
    expect(bridge.seatOf('person-a')).toMatchObject({ version: '2.0.0' })

    const first = await licenseSnapshotOf(
      { character: characterStub({}), surface: {}, trialSeatOf: bridge.seatOf.bind(bridge), seatOfRun: bridge.seatOfRun.bind(bridge) },
      'person-a', 'run-1',
    )
    const second = await licenseSnapshotOf(
      { character: characterStub({}), surface: {}, trialSeatOf: bridge.seatOf.bind(bridge), seatOfRun: bridge.seatOfRun.bind(bridge) },
      'person-a', 'run-2',
    )
    expect(first?.licenses[0]).toMatchObject({ version: '1.0.0' })
    expect(second?.licenses[0]).toMatchObject({ version: '2.0.0' })
    expect(first?.trial).toMatchObject({ trialTokens: 120 })
    expect(second?.trial).toMatchObject({ trialTokens: 60 })
  })

  it('releases exactly the run that reached a terminal state', async () => {
    const reports: { trialId?: string }[] = []
    const store: Store = { facts: new Map(), states: new Map() }
    const { bridge } = bridgeOf(surfaceOf(reports), store)
    await bridge.startTrial(inputOf('trial-1', '1.0.0', 'trials/person-a/trial-1'))
    await bridge.startTrial(inputOf('trial-2', '2.0.0', 'trials/person-a/trial-2'))
    store.states.set('run-1', 'failed')

    bridge.reportScopeOutcome({
      status: 'refused', personId: 'person-a', runId: 'run-1', code: 'PLUGIN_NOT_INSTALLED', message: 'assembly refused',
    })
    await new Promise<void>(resolve => { setTimeout(resolve, 0) })

    expect(bridge.seatOfRun('run-1')).toBeUndefined()
    expect(bridge.seatOfRun('run-2')).toMatchObject({ version: '2.0.0' })
    expect(bridge.seatOf('person-a')).toMatchObject({ version: '2.0.0' })
    expect(reports).toHaveLength(1)
  })

  it('rebuilds every seat from run.pluginRun facts after a restart, idempotently', async () => {
    const store: Store = { facts: new Map(), states: new Map() }
    const first = bridgeOf(surfaceOf([]), store)
    await first.bridge.startTrial(inputOf('trial-1', '1.0.0', 'trials/person-a/trial-1', 120))
    await first.bridge.startTrial(inputOf('trial-2', '2.0.0', 'trials/person-a/trial-2', 60))
    const fact = JSON.parse(store.facts.get('run-1:run.pluginRun') ?? '{}') as Readonly<Record<string, unknown>>
    expect(fact).toMatchObject({ kind: 'trial', runKey: 'trial-1', offerName: '@test/probe', version: '1.0.0' })
    expect(fact['license']).toMatchObject({ packageName: '@test/probe', version: '1.0.0' })
    expect(fact['workspaceRoot']).toBe(join(TEST_CWD, 'trials/person-a/trial-1'))

    const restarted = bridgeOf(surfaceOf([]), store)
    await expect(restarted.bridge.restoreSeats()).resolves.toBe(2)
    await expect(restarted.bridge.restoreSeats()).resolves.toBe(2)
    expect(restarted.bridge.seatOfRun('run-1')).toMatchObject({ version: '1.0.0', limits: { trialTokens: 120 } })
    expect(restarted.bridge.seatOfRun('run-2')).toMatchObject({ version: '2.0.0', limits: { trialTokens: 60 } })

    const planner = plannerOf([], {
      snapshotOfRun: async (runId, personId) => await licenseSnapshotOf(
        {
          character: characterStub({}), surface: {},
          trialSeatOf: restarted.bridge.seatOf.bind(restarted.bridge),
          seatOfRun: restarted.bridge.seatOfRun.bind(restarted.bridge),
        },
        personId, runId,
      ),
    })
    const firstSeat = restarted.bridge.seatOfRun('run-1')
    const secondSeat = restarted.bridge.seatOfRun('run-2')
    const firstPlan = await planner.plan({
      goal: { ...goalOf(), workspace: firstSeat?.workspaceRoot ?? '' }, run: { id: 'run-1' } as never, workspace: '',
    })
    const secondPlan = await planner.plan({
      goal: { ...goalOf(), workspace: secondSeat?.workspaceRoot ?? '' }, run: { id: 'run-2' } as never, workspace: '',
    })
    expect(firstPlan.plan.assets?.map(asset => asset.label)).toEqual(['@test/probe@1.0.0'])
    expect(secondPlan.plan.assets?.map(asset => asset.label)).toEqual(['@test/probe@2.0.0'])
    expect(firstPlan.plan.tokenBudget).toBe(120)
    expect(secondPlan.plan.tokenBudget).toBe(60)
  })
})
