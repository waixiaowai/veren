/** The frozen character plugin-economy mirror: the runner wires licenses and bound runs through this one surface. 冻结的角色插件经济镜像：运行器只经这一面接线授权与受限运行。 */


import type { GameCharacterService } from '@veren/game-character'
import type { LearnedSkill, PackageSnapshot, TestCaseAssertion, TrialLimits } from '@veren/game-domain'
import { trialLimits } from '@veren/game-domain'
import type { PluginFactsPort, SnapshotPort } from './license-scope.ts'
import { licenseSnapshotOf, skillSpecOf } from './economy-license-view.ts'
export { licenseOf, licenseSnapshotOf, snapshotPortOf } from './economy-license-view.ts'
import { installLicenseSeams, type PluginScopeOutcome } from './license-scope.ts'
import type { RunnerLicense } from './license-plan.ts'

export interface EconomyToolFact {
  readonly name: string
}

export interface EconomySkillFact {
  readonly id: string
  readonly name: string
  readonly levelSteps: Readonly<Record<string, readonly string[]>>
  readonly budgetBp?: number
  readonly checks?: readonly string[]
}

export interface EconomyVersionSpec {
  readonly version: string
  readonly tools: readonly EconomyToolFact[]
  /** Declared skills; absent means this version declares none. 声明技能；缺失表示该版本未声明。 */
  readonly skills?: readonly EconomySkillFact[]
  readonly tokenCost?: number
}

export interface EconomyPolicy {
  readonly priceVc: number
  readonly trialTokens: number
  readonly trialMinutes: number
  readonly upgradeNotes: string
}

export type PluginRunKind = 'trial' | 'testcase'

export interface EconomyTrialInput {
  readonly kind: PluginRunKind
  readonly trialId?: string
  readonly testCaseId?: string
  readonly personId: string
  readonly offerName: string
  readonly version: string
  readonly workspace: string
  readonly policy: EconomyPolicy
  readonly versionSpec: EconomyVersionSpec
  readonly caseSteps?: readonly string[]
  readonly caseExpected?: string
  /** The executable assertions a test-case run must really perform afterwards. 测试案例运行事后必须真正执行的可执行断言。 */
  readonly assertions?: readonly TestCaseAssertion[]
}

export interface EconomyTrialOutcome {
  readonly trialId: string
  readonly runId: string
  readonly status: 'completed' | 'failed' | 'stopped' | 'needs-review'
  readonly tokens: number
  readonly durationMs: number
  readonly evidence: readonly string[]
  readonly failureLog?: string
}

export interface EconomyTestCaseOutcome {
  readonly testCaseId: string
  readonly runId: string
  readonly passed: boolean
  /** The real terminal state, so a stopped run can be re-run instead of counted as a failure. 真实终局状态，停止的运行因此可重跑而不是算失败。 */
  readonly status?: 'completed' | 'failed' | 'stopped' | 'needs-review'
  readonly evidence: readonly string[]
  readonly failureLog?: string
}

export interface EconomyTrialRunner {
  startTrial(input: EconomyTrialInput): Promise<{ readonly runId: string; readonly goalId: string }>
}

export interface EconomyFactsEntry {
  readonly packageName: string
  readonly moduleName: string
  readonly version: string
  readonly enabled: boolean
  readonly fiberPhase: string
  readonly baseUrl?: string
  readonly description: string
  readonly tools: readonly EconomyToolFact[]
  readonly skills: readonly EconomySkillFact[]
  readonly permissions: Readonly<Record<string, unknown>> & { readonly declared?: boolean }
  readonly compatibility: { readonly dsh: string }
  readonly draftProblems: readonly string[]
}

export interface EconomyFactsPort {
  snapshot(): Promise<{ readonly entries: readonly EconomyFactsEntry[]; readonly unknown: Readonly<Record<string, string>> }>
}

export interface EconomyLicense {
  readonly offerName: string
  readonly version: string
  readonly scope: {
    readonly tools: readonly EconomyToolFact[]
    readonly skills?: readonly EconomySkillFact[]
    readonly tokenCost?: number
  }
}

export interface EconomyCharacterState {
  readonly profession: string
  readonly attributes: { readonly focus: number }
  readonly skills?: readonly LearnedSkill[]
}

export interface CharacterEconomy {
  readonly usePluginFacts?: (port: EconomyFactsPort) => void
  readonly useTrialRunner?: (port: EconomyTrialRunner) => void
  readonly refreshPluginDrafts?: () => Promise<unknown>
  readonly reportTestCaseOutcome?: (outcome: EconomyTestCaseOutcome) => Promise<void> | void
  readonly plugins?: {
    readonly usePluginFacts?: (port: EconomyFactsPort) => void
    readonly licensesOf?: (personId: string) => Promise<readonly EconomyLicense[]>
    readonly reportTrialOutcome?: (outcome: EconomyTrialOutcome) => Promise<void> | void
    readonly reportTestCaseOutcome?: (outcome: EconomyTestCaseOutcome) => Promise<void> | void
    /** Read the published snapshot of one exact version. 读取某个确切版本的已发布快照。 */
    readonly snapshotOf?: (offer: string, version: string) => Promise<PackageSnapshot | undefined>
    /** Capture the published snapshot of one exact version. 抓取某个确切版本的已发布快照。 */
    readonly ensureSnapshot?: (offer: string, version: string) => Promise<PackageSnapshot>
  }
}

export interface TrialSeat {
  readonly kind: PluginRunKind
  readonly runKey: string
  readonly personId: string
  readonly offerName: string
  readonly version: string
  readonly license: RunnerLicense
  readonly limits: TrialLimits
  readonly workspaceRoot: string
}

export interface EconomyAttachment {
  readonly wired: boolean
  readonly missing: readonly string[]
}

export interface EconomyWiring {
  readonly character: GameCharacterService
  readonly surface: CharacterEconomy
  readonly facts: PluginFactsPort | undefined
  readonly snapshot: EconomyFactsPort | undefined
  readonly trialRunner: EconomyTrialRunner
  readonly report: (outcome: PluginScopeOutcome) => void
  readonly recordFacts?: (runId: string, kind: string, payload: string) => Promise<void>
  /** The character snapshot port the assembly verifies published bytes through. 装配校验已发布字节所用的角色快照端口。 */
  readonly snapshots?: SnapshotPort
  readonly trialSeatOf: (personId: string) => TrialSeat | undefined
  /** The seat of one exact run; the per-run path wins over the people-keyed fallback. 某个确切运行的席位；按 run 的路径优先于按人的回退。 */
  readonly seatOfRun?: (runId: string) => TrialSeat | undefined
  readonly log: (message: string) => void
}

  /** Narrow the injected character service to the frozen surface; every member is probed at runtime. 把注入的角色服务收窄为冻结面；每个成员都在运行时探测。 */
export function characterEconomyOf(character: GameCharacterService): CharacterEconomy {
  const surface = character as unknown as CharacterEconomy & { readonly plugins?: CharacterEconomy['plugins'] }
  const refresh = surface.refreshPluginDrafts
  return {
    ...typeof surface.usePluginFacts === 'function' ? { usePluginFacts: (port: EconomyFactsPort): void => { surface.usePluginFacts?.(port) } } : {},
    ...typeof surface.useTrialRunner === 'function' ? { useTrialRunner: (port: EconomyTrialRunner): void => { surface.useTrialRunner?.(port) } } : {},
    ...typeof refresh === 'function' ? { refreshPluginDrafts: async (): Promise<unknown> => await refresh.call(surface) } : {},
    ...typeof surface.reportTestCaseOutcome === 'function'
      ? { reportTestCaseOutcome: (outcome: EconomyTestCaseOutcome): Promise<void> | void => surface.reportTestCaseOutcome?.(outcome) }
      : {},
    ...typeof surface.plugins === 'object' ? { plugins: surface.plugins } : {},
  }
}

/** Wire the economy: facts adapter, trial runner port and license seams, all or nothing. 接线经济：事实适配器、试用运行器端口与 license 接缝，全有才装。 */
export function attachPluginEconomy(wiring: EconomyWiring): EconomyAttachment {
  const missing: string[] = []
  const surface = wiring.surface
  const useFacts = surface.usePluginFacts ?? surface.plugins?.usePluginFacts
  if (wiring.snapshot === undefined) missing.push('host plugin facts adapter')
  else if (useFacts === undefined) missing.push('character.usePluginFacts')
  else useFacts(wiring.snapshot)
  if (surface.useTrialRunner === undefined) missing.push('character.useTrialRunner')
  else surface.useTrialRunner(wiring.trialRunner)
  if (surface.plugins?.licensesOf === undefined) missing.push('character.plugins.licensesOf')
  if (wiring.facts === undefined) missing.push('loader plugin facts')
  if (missing.length === 0) installSeams(wiring)
  else wiring.log(`game-runner: plugin economy seam incomplete (missing: ${missing.join(', ')}); the plugin economy stays off and a licensed run will fail loud`)
  if (missing.length === 0 && surface.refreshPluginDrafts !== undefined) void refreshDrafts(surface, wiring.log)
  return { wired: missing.length === 0, missing }
}

async function refreshDrafts(surface: CharacterEconomy, log: (message: string) => void): Promise<void> {
  try {
    const report = await surface.refreshPluginDrafts?.() as { readonly observed?: unknown; readonly draftsCreated?: unknown; readonly pendingOwner?: readonly unknown[] }
    log(`game-runner: plugin economy refresh observed=${String(report?.observed ?? 0)} draftsCreated=${String(report?.draftsCreated ?? 0)} pendingOwner=${String(report?.pendingOwner?.length ?? 0)}`)
  } catch (error: unknown) {
    log(`game-runner: refreshing plugin drafts failed: ${String(error)}`)
  }
}

function installSeams(wiring: EconomyWiring): void {
  installLicenseSeams({
    snapshotOf: async personId => await licenseSnapshotOf(wiring, personId),
    snapshotOfRun: async (runId, personId, pin) => await licenseSnapshotOf(wiring, personId, runId, pin),
    facts: wiring.facts as PluginFactsPort,
    ...wiring.snapshots === undefined ? {} : { snapshots: wiring.snapshots },
    report: wiring.report,
    ...wiring.recordFacts === undefined ? {} : { record: wiring.recordFacts },
  })
}

/** Map one trial request onto the domain version spec the trial limit rule reads. 把一次试用请求映射为试用上限规则读取的 domain 版本声明。 */
function domainVersionOf(input: EconomyTrialInput) {
  return {
    version: input.version, tools: input.versionSpec.tools,
    skills: (input.versionSpec.skills ?? []).map(skill => skillSpecOf(skill, input.offerName)),
    permissions: { writesOutsideWorkspace: false, credentials: [], network: [], externalWrites: false },
    compatibility: { dsh: '' }, knownIssues: [], changes: '', issues: [], testEvidence: [],
    tokenCost: input.versionSpec.tokenCost ?? 0, upgradeAdvice: '',
  }
}

export function trialSeatOf(input: EconomyTrialInput, workspaceRoot: string): TrialSeat {
  return {
    kind: input.kind, runKey: runKeyOf(input), personId: input.personId, offerName: input.offerName, version: input.version,
    license: {
      packageName: input.offerName, version: input.version,
      tools: input.versionSpec.tools.map(tool => ({ name: tool.name })),
      skills: (input.versionSpec.skills ?? []).map(skill => skillSpecOf(skill, input.offerName)),
    },
    limits: trialLimits(input.policy, domainVersionOf(input)),
    workspaceRoot,
  }
}

export function runKeyOf(input: EconomyTrialInput): string {
  return input.kind === 'trial' ? input.trialId ?? '' : input.testCaseId ?? ''
}
