/**
 * Phase A integration: the character economy surface drives the runner's license plan and
 * bounded runs. These cases use a stub character surface, so what is proven is the wire:
 * licenses enter the plan, an incomplete surface keeps the equipment path with one log
 * line, a trial and a test case both persist their association, and terminal outcomes go
 * back to the character side (the idempotency itself lives there).
 *
 * Phase A 集成：角色经济面驱动运行器的授权计划与受限运行。这些用例用桩角色面，因此证明的是接线：授权进入
 * 计划、不完整的面保持装备路径并打一行日志、试用与测试案例都持久化关联、终局结果回传角色侧（幂等由该侧保证）。
 *
 * @module @veren/game-runner/tests/economy-wiring
 */

import { afterEach, describe, expect, it } from 'vitest'
import type { GameCharacterService } from '@veren/game-character'
import type { BridgeStartInput } from '../src/economy-bridge.ts'
import type { Delivery, RunRow } from '@veren/game-kernel'
import {
  attachPluginEconomy, licenseSnapshotOf,
  type CharacterEconomy, type EconomyFactsPort, type EconomyTrialInput, type EconomyTrialOutcome,
  type EconomyTestCaseOutcome,
} from '../src/character-economy.ts'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { absoluteWorkspace, EconomyBridge, type BridgeKernel } from '../src/economy-bridge.ts'
import { boundedGoalOf } from '../src/economy-goals.ts'
import { installLicenseSeams, licenseSeamsOf, type PluginFactsPort } from '../src/license-scope.ts'
import { bootHost, FakeCharacterService, FakeLoaderService, wait } from './host.ts'
import { plannerOf } from '../src/planner.ts'

/** The runner cwd the bounded-run cases resolve relative workspaces against. 受限运行用例解析相对工作区所用的运行器 cwd。 */
const TEST_CWD = join(tmpdir(), 'game-runner-economy-tests')

/** The tool runtime one test-case assertion really calls. 测试案例断言真正调用的工具运行时。 */
const toolsStub = {
  execute: async (input: { readonly calls: readonly { readonly name: string }[] }) => ({
    results: [{ result: { isError: false, content: [{ type: 'text', text: `${input.calls[0]?.name ?? ''} ok v2:demo` }] } }],
  }),
}

afterEach(() => {
  installLicenseSeams(undefined)
})

/** One character stub exposing only the frozen surface cases need. 只暴露用例需要的冻结面的角色桩。 */
function characterStub(
  surface: CharacterEconomy,
  state: Readonly<Record<string, unknown>> = { profession: 'engineer', attributes: { focus: 500 }, skills: [] },
): GameCharacterService {
  return { ...surface, reads: { state: async () => state } } as unknown as GameCharacterService
}

/** A host facts stub that reports nothing installed. 报告未安装任何东西的宿主事实桩。 */
const noFacts: PluginFactsPort = { installed: async () => undefined }

/** A snapshot stub with one declared plugin. 带一个声明插件的快照桩。 */
function snapshotStub(): EconomyFactsPort {
  return {
    snapshot: async () => ({
      entries: [{
        packageName: '@test/probe', moduleName: '@test/probe', version: '1.0.0', enabled: true, fiberPhase: 'active',
        description: 'probe', tools: [{ name: 'license_probe' }], skills: [], permissions: { declared: true },
        compatibility: { dsh: '>=0.2.1-rc.2 <0.3.0' }, draftProblems: [],
      }],
      unknown: {},
    }),
  }
}

/** One bounded-run request for the bridge cases. 桥接用例的一次受限运行请求。 */
function trialInput(kind: 'trial' | 'testcase'): EconomyTrialInput {
  return {
    kind, ...kind === 'trial' ? { trialId: 'trial-1' } : { testCaseId: 'case-1' },
    personId: 'person-a', offerName: '@test/probe', version: '1.0.0',
    workspace: 'trials/person-a/trial-1',
    policy: { priceVc: 10, trialTokens: 120, trialMinutes: 5, upgradeNotes: '' },
    versionSpec: { version: '1.0.0', tools: [{ name: 'license_probe' }], skills: [], tokenCost: 50 },
  }
}

/** One trial request at an explicit version and workspace. 明确版本与工作区的试用请求。 */
function trialAt(trialId: string, version: string): EconomyTrialInput {
  return {
    ...trialInput('trial'), trialId, version,
    workspace: `trials/person-a/${trialId}`,
    versionSpec: { version, tools: [{ name: 'license_probe' }], skills: [], tokenCost: 50 },
  }
}

/** A kernel stub with one run row and a fact store. 带一行运行与事实存储的内核桩。 */
function kernelOf(kind: 'trial' | 'testcase', runKey: string, initial = 'completed') {
  const recorded: { readonly kind: string; readonly payload: string }[] = []
  const deliveries: Delivery[] = []
  let state = initial
  const fact = JSON.stringify({ kind, runKey, personId: 'person-a', offerName: '@test/probe', version: '1.0.0' })
  const kernel: BridgeKernel = {
    run: async () => ({
      state, attempt: 1, createTime: 1_000, sessionId: 'session-1', goalId: 'goal-1',
      evidence: ['out.md'], lastError: '',
    }),
    lastFact: async (_runId, factKind) => {
      const stored = [...recorded].reverse().find(item => item.kind === factKind)
      return JSON.parse(stored?.payload ?? fact) as Readonly<Record<string, unknown>>
    },
    recordFact: async (_runId, factKind, payload) => { recorded.push({ kind: factKind, payload }) },
    fail: async () => { state = 'failed'; return { id: 'run-1' } as RunRow },
    goal: async () => undefined,
    failWithDelivery: async (_runId, _reason, delivery) => { deliveries.push(delivery); state = 'failed'; return { id: 'run-1' } },
  }
  return { kernel, recorded, deliveries, stateOf: () => state }
}

/** The runner-side inputs one bridge case needs. 一个桥接用例需要的运行器侧输入。 */
function bridgeOf(surface: CharacterEconomy, kernel: BridgeKernel, goals: BridgeStartInput[] = [], alive: { value: boolean } = { value: true }) {
  const attached = new EconomyBridge({
    characterOf: () => characterStub(surface), facts: noFacts, snapshot: snapshotStub(), kernel,
    startGoal: async (input, bindSeat) => {
      goals.push(input)
      const runId = `run-${String(goals.length)}`
      bindSeat?.(runId)
      return { runId, goalId: `goal-${String(goals.length)}` }
    },
    containedVerify: async () => true,
    joinedVerify: async () => ({ passed: true, evidence: ['out.md'] }),
    release: () => {}, replay: async () => 0, cwd: TEST_CWD,
    assertionScope: () => alive.value
      ? {
        agent: { ctx: { get: (key: string) => key === 'tools' ? toolsStub : undefined } } as never,
        workspace: TEST_CWD,
      }
      : undefined,
    ctx: { sessions: { get: () => undefined } } as never,
    log: () => {},
  })
  attached.attach()
  return attached
}

describe('phase A economy wiring', () => {
  it('maps character licenses and state into a snapshot the planner really uses', async () => {
    const surface: CharacterEconomy = {
      plugins: {
        licensesOf: async () => [{
          offerName: '@test/probe', version: '1.0.0',
          scope: { tools: [{ name: 'license_probe' }], skills: [{ id: 'note', name: 'Note', levelSteps: { '1': ['note'] } }] },
        }],
      },
    }
    const snapshot = await licenseSnapshotOf({ character: characterStub(surface), surface, trialSeatOf: () => undefined }, 'person-a')
    expect(snapshot).toMatchObject({ personId: 'person-a', preset: 'engineer', profession: 'engineer', focus: 500 })
    expect(snapshot?.licenses[0]).toMatchObject({ packageName: '@test/probe', version: '1.0.0' })
    const plan = await plannerOf([], { licenses: async () => snapshot }).plan({
      goal: {
        id: 'goal-1', title: 'g', description: 'd', acceptance: [], budgetVc: 0, budgetTokens: 0,
        stopConditions: { maxRuns: 0, maxConsecutiveFailures: 3 }, status: 'active', revision: 1,
        createdBy: 'person-a', workspace: '', metadata: {}, createTime: 0, updateTime: 0,
      }, run: {} as never, workspace: '',
    })
    expect(plan.plan.assets?.map(asset => asset.id)).toEqual(['@test/probe'])
    expect(plan.plan.assets?.every(asset => asset.slot === 'plugin')).toBe(true)
  })

  it('tolerates a character state without a skills field and still plans a licensed run', async () => {
    const surface: CharacterEconomy = {
      plugins: {
        licensesOf: async () => [{
          offerName: '@test/probe', version: '1.0.0',
          scope: { tools: [{ name: 'license_probe' }] },
        }],
      },
    }
    const snapshot = await licenseSnapshotOf(
      { character: characterStub(surface, { profession: 'engineer', attributes: { focus: 500 } }), surface, trialSeatOf: () => undefined },
      'person-a',
    )
    expect(snapshot).toMatchObject({ personId: 'person-a', profession: 'engineer', focus: 500, skills: [] })
    expect(snapshot?.licenses[0]).toMatchObject({ packageName: '@test/probe', version: '1.0.0', skills: [] })
    const plan = await plannerOf([], { licenses: async () => snapshot }).plan({
      goal: {
        id: 'goal-1', title: 'g', description: 'd', acceptance: [], budgetVc: 0, budgetTokens: 0,
        stopConditions: { maxRuns: 0, maxConsecutiveFailures: 3 }, status: 'active', revision: 1,
        createdBy: 'person-a', workspace: '', metadata: {}, createTime: 0, updateTime: 0,
      }, run: {} as never, workspace: '',
    })
    expect(plan.plan.assets?.map(asset => asset.id)).toEqual(['@test/probe'])
  })

  it("folds a buyer's upgraded licences to the highest version per package", async () => {
    const versions = ['0.1.0', '0.2.0', '0.3.0', '0.4.0', '0.4.0']
    const surface: CharacterEconomy = {
      plugins: {
        licensesOf: async () => versions.map(version => ({
          offerName: '@test/probe', version,
          scope: { tools: [{ name: 'license_probe' }] },
        })),
      },
    }
    const snapshot = await licenseSnapshotOf(
      { character: characterStub(surface), surface, trialSeatOf: () => undefined },
      'person-a',
    )
    /** One licence row survives, always the highest version. 只保留一条授权行，且总是最高版本。 */
    expect(snapshot?.licenses).toHaveLength(1)
    expect(snapshot?.licenses[0]).toMatchObject({ packageName: '@test/probe', version: '0.4.0' })
    const plan = await plannerOf([], { licenses: async () => snapshot }).plan({
      goal: {
        id: 'goal-1', title: 'g', description: 'd', acceptance: [], budgetVc: 0, budgetTokens: 0,
        stopConditions: { maxRuns: 0, maxConsecutiveFailures: 3 }, status: 'active', revision: 1,
        createdBy: 'person-a', workspace: '', metadata: {}, createTime: 0, updateTime: 0,
      }, run: {} as never, workspace: '',
    })
    expect(plan.plan.assets?.map(asset => asset.label)).toEqual(['@test/probe@0.4.0'])
  })

  it('executes test-case assertions before the scope is released, then reports completed', async () => {
    const alive = { value: true }
    const reported: EconomyTestCaseOutcome[] = []
    const { kernel } = kernelOf('testcase', 'case-1')
    const bridge = bridgeOf({ plugins: { reportTestCaseOutcome: outcome => { reported.push(outcome) } } }, kernel, [], alive)
    await bridge.startTrial({
      ...trialInput('testcase'),
      assertions: [{ kind: 'tool-result', tool: 'demo_assemble', args: { topic: 'market' }, expect: { contains: 'v2:' } }],
    })
    /** The verification path reports while the run scope is alive, exactly like beforeRelease. 验收路径在运行作用域存活时回报，与 beforeRelease 一致。 */
    await bridge.reportPreRelease('run-1', true)
    expect(reported).toHaveLength(1)
    expect(reported[0]).toMatchObject({ testCaseId: 'case-1', passed: true, status: 'completed' })
    expect(reported[0]?.evidence?.some(line => line.includes('assertion[1] tool-result demo_assemble: pass'))).toBe(true)
    alive.value = false
    await bridge.verifyContained('run-1')
    /** A repeat path after release never writes a second outcome. 释放后的重复路径绝不写第二次结论。 */
    expect(reported).toHaveLength(1)
  })

  it('fails a test case loud when its scope was already released instead of passing it silently', async () => {
    const alive = { value: false }
    const reported: EconomyTestCaseOutcome[] = []
    const { kernel } = kernelOf('testcase', 'case-1')
    const bridge = bridgeOf({ plugins: { reportTestCaseOutcome: outcome => { reported.push(outcome) } } }, kernel, [], alive)
    await bridge.startTrial({
      ...trialInput('testcase'),
      assertions: [{ kind: 'tool-result', tool: 'demo_assemble', args: { topic: 'market' }, expect: { contains: 'v2:' } }],
    })
    await bridge.reportPreRelease('run-1', true)
    expect(reported[0]).toMatchObject({ testCaseId: 'case-1', passed: false, status: 'failed' })
    expect(reported[0]?.evidence?.some(line => line.includes('scope is no longer alive'))).toBe(true)
  })

  it('plans two concurrent bounded runs from their own pins before any seat exists', async () => {
    const goals: BridgeStartInput[] = []
    const bridge = bridgeOf({}, kernelOf('trial', 'trial-1').kernel, goals)
    await Promise.all([
      bridge.startTrial(trialAt('trial-1', '0.3.0')),
      bridge.startTrial(trialAt('trial-2', '0.4.0')),
    ])
    /** Concurrent starts finish in either order; each seat must carry its own version. 并发启动完成顺序不定；每个席位必须携带自己的版本。 */
    const pinned = new Map(goals.map(goal => [String(goal.pluginSeat?.['runKey'] ?? ''), goal.pluginSeat]))
    expect(pinned.get('trial-1')?.['version']).toBe('0.3.0')
    expect(pinned.get('trial-2')?.['version']).toBe('0.4.0')

    /** No seat is registered yet (the concurrent pump may already be planning); the pins must decide. 尚未登记席位（并发泵可能已在计划）；必须由 pin 决定。 */
    const surface: CharacterEconomy = {
      plugins: {
        licensesOf: async () => [{ offerName: '@test/probe', version: '0.4.0', scope: { tools: [{ name: 'license_probe' }] } }],
      },
    }
    const wiring = {
      character: characterStub(surface), surface, trialSeatOf: () => undefined,
      seatOfRun: () => undefined, log: (): void => {},
    }
    const first = await licenseSnapshotOf(wiring, 'person-a', 'run-1', JSON.stringify(pinned.get('trial-1')))
    const second = await licenseSnapshotOf(wiring, 'person-a', 'run-2', JSON.stringify(pinned.get('trial-2')))
    expect(first?.licenses.map(item => item.version)).toEqual(['0.3.0'])
    expect(second?.licenses.map(item => item.version)).toEqual(['0.4.0'])

    const planner = plannerOf([], {
      snapshotOfRun: async (runId, personId, pin) => await licenseSnapshotOf(wiring, personId, undefined, pin),
    })
    const plan = async (runId: string, pin: unknown, trialId: string) => await planner.plan({
      goal: {
        id: 'goal-1', title: 'g', description: 'd', acceptance: [], budgetVc: 0, budgetTokens: 0,
        stopConditions: { maxRuns: 0, maxConsecutiveFailures: 3 }, status: 'active', revision: 1,
        createdBy: 'person-a', workspace: join(TEST_CWD, `trials/person-a/${trialId}`),
        metadata: { pluginSeat: JSON.stringify(pin) }, createTime: 0, updateTime: 0,
      }, run: { id: runId } as never, workspace: '',
    })
    expect((await plan('run-1', pinned.get('trial-1'), 'trial-1')).plan.assets?.map(asset => asset.label)).toEqual(['@test/probe@0.3.0'])
    expect((await plan('run-2', pinned.get('trial-2'), 'trial-2')).plan.assets?.map(asset => asset.label)).toEqual(['@test/probe@0.4.0'])
  })

  it('carries the seat pin through the economy startGoal adapter into goal metadata and the plan', async () => {
    const host = await bootHost({ withoutCharacter: true })
    try {
      /** Load the Loader first, then the character, so the economy attaches and installs its per-run snapshot seam. 先加载 Loader 再加载角色，经济因此完成接线并安装按 run 的快照接缝。 */
      await host.ctx.plugin(FakeLoaderService).await()
      await host.ctx.plugin(FakeCharacterService, host.state).await()
      await wait(30)
      const runner = host.state.trialRunner
      expect(runner).toBeDefined()
      const started = await runner?.startTrial(trialAt('trial-pin', '0.3.0'))
      expect(started).toBeDefined()
      const goal = await host.kernel.goal(started?.goalId ?? '')
      const pin = JSON.parse(String(goal?.metadata['pluginSeat'] ?? '{}')) as Readonly<Record<string, unknown>>
      expect(pin).toMatchObject({ kind: 'trial', runKey: 'trial-pin', personId: 'person-a', version: '0.3.0' })
      expect(pin['license']).toMatchObject({ packageName: '@test/probe', version: '0.3.0' })
      const run = await host.kernel.run(started?.runId ?? '')
      expect(run?.plan?.assets?.map(asset => asset.label)).toEqual(['@test/probe@0.3.0'])
    } finally {
      await host.cleanup()
    }
  })

  it('logs an explicit fallback when a bounded run seat pin cannot be rebuilt', async () => {
    const logs: string[] = []
    const surface: CharacterEconomy = {
      plugins: {
        licensesOf: async () => [{ offerName: '@test/probe', version: '0.4.0', scope: { tools: [{ name: 'license_probe' }] } }],
      },
    }
    const brokenPin = { kind: 'trial', runKey: 'trial-9', personId: 'person-a', offerName: '@test/probe', version: '0.3.0' }
    const snapshot = await licenseSnapshotOf(
      { character: characterStub(surface), surface, trialSeatOf: () => undefined, seatOfRun: () => undefined, log: message => { logs.push(message) } },
      'person-a', 'run-9', JSON.stringify(brokenPin),
    )
    expect(snapshot?.licenses.map(item => item.version)).toEqual(['0.4.0'])
    expect(logs[0]).toMatch(/seat pin could not be rebuilt; falling back to the person's bought licences/)
  })

  it('does not install seams when the character surface is incomplete, and says what is missing', () => {
    const logs: string[] = []
    const attachment = attachPluginEconomy({
      character: characterStub({}), surface: {}, facts: undefined, snapshot: undefined,
      trialRunner: { startTrial: async () => ({ runId: 'run-1', goalId: 'goal-1' }) },
      report: () => {}, trialSeatOf: () => undefined, log: message => { logs.push(message) },
    })
    expect(attachment.wired).toBe(false)
    expect(attachment.missing).toEqual(expect.arrayContaining(['host plugin facts adapter', 'character.useTrialRunner', 'character.plugins.licensesOf', 'loader plugin facts']))
    expect(licenseSeamsOf()).toBeUndefined()
    expect(logs[0]).toMatch(/plugin economy seam incomplete/)
    expect(logs[0]).toMatch(/fail loud|stays active/)
  })

  it('wires the full surface and installs the license seams', () => {
    const attachment = attachPluginEconomy({
      character: characterStub({}), surface: {
        usePluginFacts: () => {}, useTrialRunner: () => {}, refreshPluginDrafts: async () => ({}),
        plugins: { licensesOf: async () => [] },
      },
      facts: noFacts, snapshot: snapshotStub(),
      trialRunner: { startTrial: async () => ({ runId: 'run-1', goalId: 'goal-1' }) },
      report: () => {}, trialSeatOf: () => undefined, log: () => {},
    })
    expect(attachment.wired).toBe(true)
    expect(licenseSeamsOf()).toBeDefined()
  })

  it('starts a trial run and records the kind association', async () => {
    const { kernel, recorded } = kernelOf('trial', 'trial-1')
    const goals: BridgeStartInput[] = []
    const bridge = bridgeOf({}, kernel, goals)
    const started = await bridge.startTrial(trialInput('trial'))
    expect(started).toEqual({ runId: 'run-1', goalId: 'goal-1' })
    const expectedWorkspace = join(TEST_CWD, 'trials/person-a/trial-1')
    expect(goals[0]?.workspace).toBe(expectedWorkspace)
    expect(existsSync(expectedWorkspace)).toBe(true)
    expect(recorded[0]?.kind).toBe('run.pluginRun')
    expect(JSON.parse(recorded[0]?.payload ?? '{}')).toMatchObject({
      kind: 'trial', runKey: 'trial-1', personId: 'person-a', workspace: 'trials/person-a/trial-1',
    })
    expect(bridge.seatOf('person-a')).toMatchObject({
      kind: 'trial', runKey: 'trial-1', workspaceRoot: join(TEST_CWD, 'trials/person-a/trial-1'),
    })
  })

  it('reports a completed trial through reportTrialOutcome', async () => {
    const reported: EconomyTrialOutcome[] = []
    const { kernel } = kernelOf('trial', 'trial-1')
    const bridge = bridgeOf({ plugins: { reportTrialOutcome: outcome => { reported.push(outcome) } } }, kernel)
    await bridge.startTrial(trialInput('trial'))
    await bridge.verifyJoined('run-1')
    expect(reported[0]).toMatchObject({ trialId: 'trial-1', runId: 'run-1', status: 'completed', evidence: ['out.md'] })
  })

  it('reports a test case as passed only when its real assertions pass', async () => {
    const reported: EconomyTestCaseOutcome[] = []
    const { kernel } = kernelOf('testcase', 'case-1')
    const bridge = bridgeOf({ reportTestCaseOutcome: outcome => { reported.push(outcome) } }, kernel)
    await bridge.startTrial({
      ...trialInput('testcase'),
      assertions: [{ kind: 'tool-result', tool: 'demo_assemble', args: { topic: 'demo' }, expect: { contains: 'v2:' } }],
    })
    await bridge.verifyContained('run-1')
    expect(reported[0]).toMatchObject({ testCaseId: 'case-1', runId: 'run-1', passed: true, status: 'completed' })
    expect(reported[0]?.evidence?.some(line => line.includes('assertion[1] tool-result demo_assemble: pass'))).toBe(true)
    await bridge.verifyContained('run-1')
    /** A repeat path never writes the same terminal outcome twice. 重复路径绝不把同一终局结果写两次。 */
    expect(reported).toHaveLength(1)
  })

  it('never passes a test case that declares no executable assertion', async () => {
    const reported: EconomyTestCaseOutcome[] = []
    const { kernel } = kernelOf('testcase', 'case-1')
    const bridge = bridgeOf({ reportTestCaseOutcome: outcome => { reported.push(outcome) } }, kernel)
    await bridge.startTrial(trialInput('testcase'))
    await bridge.verifyContained('run-1')
    expect(reported[0]).toMatchObject({ testCaseId: 'case-1', passed: false, status: 'needs-review' })
  })

  it('resolves a relative workspace under the runner cwd, keeps absolute ones and falls back when empty', () => {
    expect(absoluteWorkspace(TEST_CWD, 'trials/person-a/trial-1')).toBe(join(TEST_CWD, 'trials/person-a/trial-1'))
    const absolute = join(TEST_CWD, 'elsewhere', 'case-1')
    expect(absoluteWorkspace(TEST_CWD, absolute)).toBe(absolute)
    expect(absoluteWorkspace(TEST_CWD, '')).toBe(TEST_CWD)
    expect(absoluteWorkspace(TEST_CWD, '   ')).toBe(TEST_CWD)
  })

  it('gives a trial goal a real file acceptance, never an empty list', async () => {
    const goals: BridgeStartInput[] = []
    const bridge = bridgeOf({}, kernelOf('trial', 'trial-1').kernel, goals)
    await bridge.startTrial(trialInput('trial'))
    expect(goals[0]?.acceptance).toEqual(['file:trial-notes.md | contains:# '])
    expect(goals[0]?.title).toBe('Trial: @test/probe@1.0.0')
    expect(goals[0]?.description).toContain('trial-notes.md')
    expect(goals[0]?.description).toContain('license_probe')
  })

  it('gives a test-case goal its own acceptance and carries the steps it was given', () => {
    const goal = boundedGoalOf({ ...trialInput('testcase'), caseSteps: ['open the tool', 'call it twice'], caseExpected: 'both calls answer v1:' })
    expect(goal.acceptance).toEqual(['file:testcase-notes.md | contains:# '])
    expect(goal.title).toBe('Test case: @test/probe@1.0.0 #case-1')
    expect(goal.description).toContain('open the tool -> call it twice')
    expect(goal.description).toContain('Expected: both calls answer v1:')
  })

  it('falls back without crashing when a test case carries no steps', () => {
    const goal = boundedGoalOf(trialInput('testcase'))
    expect(goal.description).toContain('Reproduce the described test case')
    expect(goal.description).toContain('testcase-notes.md')
    expect(goal.acceptance.length).toBeGreaterThan(0)
  })

  it('reports an assembly refusal as failed exactly once, even across repeat paths', async () => {
    const reported: EconomyTrialOutcome[] = []
    const { kernel } = kernelOf('trial', 'trial-1', 'failed')
    const bridge = bridgeOf({ plugins: { reportTrialOutcome: outcome => { reported.push(outcome) } } }, kernel)
    await bridge.startTrial(trialInput('trial'))
    const refusal = { status: 'refused' as const, personId: 'person-a', runId: 'run-1', code: 'PLUGIN_NOT_INSTALLED' as const, message: 'the plugin is not installed' }
    bridge.reportScopeOutcome(refusal)
    bridge.reportScopeOutcome(refusal)
    bridge.reportReleased('run-1')
    await new Promise<void>(resolve => { setTimeout(resolve, 0) })
    expect(reported).toHaveLength(1)
    expect(reported[0]).toMatchObject({ trialId: 'trial-1', runId: 'run-1', status: 'failed', failureLog: 'the plugin is not installed' })
  })

  it('fails a trial at its deadline with exactly one passed=false settlement delivery', async () => {
    const { kernel, deliveries, stateOf } = kernelOf('trial', 'trial-1', 'dispatched')
    const reported: EconomyTrialOutcome[] = []
    const bridge = bridgeOf({ plugins: { reportTrialOutcome: outcome => { reported.push(outcome) } } }, kernel)
    await bridge.startTrial(trialInput('trial'))
    await bridge.expireTrial('run-1')
    await bridge.expireTrial('run-1')
    await new Promise<void>(resolve => { setTimeout(resolve, 0) })
    expect(deliveries).toHaveLength(1)
    expect(deliveries[0]?.kind).toBe('character.settle')
    expect(deliveries[0]?.payload).toMatchObject({ runId: 'run-1', passed: 'false', evidence: 'trial deadline passed' })
    expect(stateOf()).toBe('failed')
    expect(reported).toHaveLength(1)
    expect(reported[0]).toMatchObject({ trialId: 'trial-1', runId: 'run-1', status: 'failed', failureLog: 'trial deadline passed' })
  })

  it('distinguishes a stopped test case from a failed one', async () => {
    const { kernel } = kernelOf('testcase', 'case-1', 'stopped')
    const reported: EconomyTestCaseOutcome[] = []
    const bridge = bridgeOf({ plugins: { reportTestCaseOutcome: outcome => { reported.push(outcome) } } }, kernel)
    await bridge.verifyContained('run-1')
    expect(reported[0]).toMatchObject({ testCaseId: 'case-1', runId: 'run-1', passed: false, status: 'stopped' })
  })

  it('refuses a bounded run whose own id is missing', async () => {
    const bridge = bridgeOf({}, kernelOf('trial', 'trial-1').kernel)
    await expect(bridge.startTrial({ ...trialInput('trial'), trialId: undefined } as never)).rejects.toThrow(/needs its trial id/)
  })
})
