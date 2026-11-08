/** The frozen character plugin-economy mirror: the runner wires licenses and bound runs through this one surface. 冻结的角色插件经济镜像：运行器只经这一面接线授权与受限运行。 */


import type { GameCharacterService } from '@veren/game-character'
import type { LearnedSkill, TrialLimits } from '@veren/game-domain'
import { trialLimits } from '@veren/game-domain'
import type { PluginFactsPort } from './license-scope.ts'
import { installLicenseSeams, type PluginScopeOutcome } from './license-scope.ts'
import type { LicenseSnapshot, RunnerLicense } from './license-plan.ts'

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
  /** The test-case steps the character side knows, when kind is testcase. 测试案例步骤（kind 为 testcase 时）。 */
  readonly caseSteps?: readonly string[]
  /** The expected behavior of the test case, when the character side knows it. 测试案例的预期行为（角色侧已知时）。 */
  readonly caseExpected?: string
}

export interface EconomyTrialOutcome {
  readonly trialId: string
  readonly runId: string
  readonly status: 'completed' | 'failed' | 'stopped'
  readonly tokens: number
  readonly durationMs: number
  readonly evidence: readonly string[]
  readonly failureLog?: string
}

/** What the runner reports when a test-case run reaches a terminal state. 测试案例到达终局时运行器回报的内容。 */
export interface EconomyTestCaseOutcome {
  readonly testCaseId: string
  readonly runId: string
  readonly passed: boolean
  /** The real terminal state, so a stopped run can be re-run instead of counted as a failure. 真实终局状态，停止的运行因此可重跑而不是算失败。 */
  readonly status?: 'completed' | 'failed' | 'stopped'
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

/** The frozen character plugin-economy surface the runner wires. 运行器接线的冻结角色插件经济面。 */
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
  /** Persist one assembly fact on the run, so a refusal carries its real load error. 把一条装配事实落盘到运行，拒绝因此带上真实加载错误。 */
  readonly recordFacts?: (runId: string, kind: string, payload: string) => Promise<void>
  readonly trialSeatOf: (personId: string) => TrialSeat | undefined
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

/** Install the license seams once every member exists. 全部成员存在后安装 license 接缝。 */
function installSeams(wiring: EconomyWiring): void {
  installLicenseSeams({
    snapshotOf: async personId => await licenseSnapshotOf(wiring, personId),
    facts: wiring.facts as PluginFactsPort,
    report: wiring.report,
    ...wiring.recordFacts === undefined ? {} : { record: wiring.recordFacts },
  })
}

  /** Derive one person license snapshot; a live trial seat wins over bought licenses, and neither means no snapshot. 推导某人的授权快照；进行中的试用席位优先于已购授权，两者皆无则没有快照。 */
export async function licenseSnapshotOf(wiring: Pick<EconomyWiring, 'character' | 'surface' | 'trialSeatOf'>, personId: string): Promise<LicenseSnapshot | undefined> {
  const seat = wiring.trialSeatOf(personId)
  const licenses = seat === undefined ? await boughtLicenses(wiring, personId) : [seat.license]
  if (licenses.length === 0) return undefined
  const state = await readState(wiring.character, personId)
  if (state === undefined) return undefined
  return {
    personId, preset: state.profession, profession: state.profession, focus: state.attributes.focus,
    licenses, skills: state.skills ?? [],
    ...seat === undefined ? {} : { trial: seat.limits, trialWorkspace: seat.workspaceRoot },
  }
}

async function boughtLicenses(
  wiring: Pick<EconomyWiring, 'surface'>, personId: string,
): Promise<readonly RunnerLicense[]> {
  const plugins = wiring.surface.plugins
  if (plugins === undefined || plugins.licensesOf === undefined) return []
  return (await plugins.licensesOf(personId)).map(license => licenseOf(license.offerName, license))
}

export function licenseOf(offerName: string, license: EconomyLicense): RunnerLicense {
  return {
    packageName: offerName, version: license.version,
    tools: license.scope.tools.map(tool => ({ name: tool.name })),
    skills: (license.scope.skills ?? []).map(skill => skillSpecOf(skill, offerName)),
  }
}

function skillSpecOf(skill: EconomySkillFact, offerName: string) {
  return {
    id: skill.id, plugin: offerName, name: skill.name, minProficiency: 0,
    levelSteps: numericSteps(skill.levelSteps),
    ...skill.budgetBp === undefined ? {} : { budgetBonusBp: skill.budgetBp },
    ...skill.checks === undefined ? {} : { checks: skill.checks },
  }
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

function numericSteps(steps: Readonly<Record<string, readonly string[]>>): Readonly<Record<number, readonly string[]>> {
  const numeric: Record<number, readonly string[]> = {}
  for (const [key, value] of Object.entries(steps)) {
    const level = Number(key)
    if (Number.isInteger(level)) numeric[level] = value
  }
  return numeric
}

async function readState(character: GameCharacterService, personId: string): Promise<EconomyCharacterState | undefined> {
  try {
    const reads = character.reads as unknown as {
      state(personId: string): Promise<Partial<EconomyCharacterState> & { readonly attributes?: { readonly focus?: number } } | undefined>
    } | undefined
    if (reads === undefined) return undefined
    const raw = await reads.state(personId)
    if (raw === undefined || raw === null) return undefined
    return { profession: typeof raw.profession === 'string' ? raw.profession : '', attributes: { focus: raw.attributes?.focus ?? 0 }, skills: raw.skills ?? [] }
  } catch (error: unknown) {
    void error
    return undefined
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
