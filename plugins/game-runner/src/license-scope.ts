/**
 * The license-driven assembly seam. One dispatch installs exactly the licensed plugin
 * versions into the agent's own cordis scope, proves the declared tools really appeared in
 * that scope's tool enumeration, records the fact as run.pluginScope, and uninstalls
 * everything in reverse when any step refuses. The five refusal codes are stable:
 * PLUGIN_NOT_INSTALLED, PLUGIN_NOT_LICENSED, PLUGIN_VERSION_INCOMPATIBLE,
 * PLUGIN_PERMISSION_DENIED and PLUGIN_TOOL_NOT_REGISTERED.
 *
 * license 驱动装配接缝：只把已授权的确切插件版本装进该 agent 自己的 cordis 作用域，安装后在该作用域的真实
 * 工具枚举里证明声明的工具确实出现，把事实记为 run.pluginScope，任一步拒绝就逆序卸载全部已装内容。五个稳定
 * 拒绝码：PLUGIN_NOT_INSTALLED、PLUGIN_NOT_LICENSED、PLUGIN_VERSION_INCOMPATIBLE、
 * PLUGIN_PERMISSION_DENIED、PLUGIN_TOOL_NOT_REGISTERED。
 *
 * @module @veren/game-runner/license-scope
 */

import type { Plugin } from '@deepseek-ai/cordis'
import { TRIAL_DENIED_TOOLS, type TrialLimits } from '@veren/game-domain'
import type { RunFence } from '@veren/game-kernel'
import type { LicenseSnapshot, LicenseSource, RunnerLicense } from './license-plan.ts'
import { PluginScopeError, type PluginScopeCode, type PluginScopeOutcome } from './license-codes.ts'
import type { SnapshotPort } from './license-install.ts'
export type { SnapshotPort } from './license-install.ts'
import { assertNoVersionConflict, rememberVersion } from './license-version-guard.ts'
import { requireInstalled, type PluginFactsPort, type VerifiedInstall } from './license-install.ts'
import { installPlugin, uninstallPlugins, visibleTools, type ToolScopeTarget } from './tool-scope.ts'

export { PluginScopeError } from './license-codes.ts'
export type { PluginScopeCode, PluginScopeOutcome } from './license-codes.ts'
export type { InstalledPlugin, PluginFactsPort, PluginInstallAttempt, VerifiedInstall } from './license-install.ts'

/** One licensed package that this assembly really installed. 本次装配真正装上的一个授权包。 */
export interface PluginScopePlugin {
  readonly packageName: string
  readonly version: string
  readonly tools: readonly string[]
}

/** The trial caps and deadline this assembly ran under. 本次装配所处的试用上限与截止时刻。 */
export interface PluginScopeTrial {
  readonly tokenBudget: number
  readonly minutes: number
  readonly deadline: number
  readonly workspace: string
}

/** The fact recorded as run.pluginScope once the surface is proven. 工具面被证明后记为 run.pluginScope 的事实。 */
export interface PluginScopeRecord {
  readonly runId: string
  readonly personId: string
  readonly installed: readonly PluginScopePlugin[]
  readonly visibleBefore: readonly string[]
  readonly appliedAt: number
  readonly trial?: PluginScopeTrial
}

/** The seams the runner service installs once the character side exists. 角色侧出现后由运行器服务安装的接缝。 */
export interface LicenseSeams {
  readonly snapshotOf: LicenseSource
  readonly facts: PluginFactsPort
  /** The character side's immutable snapshots, when composed. 角色侧的不可变快照端口（已组合时）。 */
  readonly snapshots?: SnapshotPort
  readonly now?: () => number
  readonly report?: (outcome: PluginScopeOutcome) => void
  /** Resolve the licence snapshot of one exact run, so two trials of one person never cross. 解析某个确切运行的授权快照，同一个人的两个试用因此不会串号。 */
  readonly snapshotOfRun?: (runId: string, personId: string, pin?: unknown) => Promise<LicenseSnapshot | undefined>
  /** Persist one assembly fact on the run, so a failure is queryable from the kernel. 把一条装配事实落盘到运行，失败也可从内核查到。 */
  readonly record?: (runId: string, kind: string, payload: string) => Promise<void>
}

/** The failure a trial hit at its deadline, as the kernel records it. 试用在截止时刻遇到的失败，按内核算术记录。 */
export const TRIAL_DEADLINE_REASON = 'the trial deadline passed'

let seams: LicenseSeams | undefined
const trialHandlers = new Set<(runId: string) => void>()

/** Install (or lift) the license seams the dispatch path reads. 安装（或移除）派发路径读取的 license 接缝。 */
export function installLicenseSeams(next: LicenseSeams | undefined): void {
  seams = next
}

/** Read the installed seams, if the character side is wired. 读取已安装的接缝（角色侧已接线时）。 */
export function licenseSeamsOf(): LicenseSeams | undefined {
  return seams
}

/** Register the one handler that fails a trial run at its deadline; the disposer unregisters it. 注册试用到期判失败的处理器；释放器注销它。 */
export function onTrialExpired(handler: (runId: string) => void): () => void {
  trialHandlers.add(handler)
  return (): void => { trialHandlers.delete(handler) }
}

/** The handler a trial timer calls, or undefined when nothing listens. 试用定时器调用的处理器；无人监听时为空。 */
export function trialExpiredHandler(): ((runId: string) => void) | undefined {
  if (trialHandlers.size === 0) return undefined
  return (runId: string): void => {
    for (const handler of [...trialHandlers]) {
      try {
        handler(runId)
      } catch (error: unknown) {
        void error
      }
    }
  }
}

/** Report one assembly outcome to the economy side, when it listens. 把一次装配结果回报给经济侧（有人监听时）。 */
export function reportOutcome(installed: LicenseSeams | undefined, outcome: PluginScopeOutcome): void {
  installed?.report?.(outcome)
}

/**
 * Assemble exactly the licensed plugins into the agent scope and prove their tools.
 * @param target - the live agent scope.
 * @param snapshot - the person's license snapshot.
 * @param facts - the host install facts.
 * @param runId - the run being assembled.
 * @param now - the current time in milliseconds.
 * @param recordFacts - where the install attempt facts go.
 * @returns the record, the disposer that lifts everything, and the trial deadline.
 */
export async function applyLicenseScope(
  target: ToolScopeTarget, snapshot: LicenseSnapshot, facts: PluginFactsPort, runId: string, now: number,
  recordFacts?: (runId: string, kind: string, payload: string) => Promise<void>,
  snapshots?: SnapshotPort,
): Promise<{ readonly record: PluginScopeRecord; readonly dispose: () => void; readonly trialDeadline?: number }> {
  const licenses = dedupeLicenses(snapshot.licenses)
  assertTrialTools(licenses, snapshot.trial)
  const visibleBefore = visibleTools(target)
  const installed: PluginScopePlugin[] = []
  const uninstallers: (() => void)[] = []
  try {
    for (const license of licenses) {
      const one = await assembleOne(target, license, facts, runId, recordFacts, snapshots)
      uninstallers.push(one.uninstaller)
      installed.push(one.plugin)
    }
  } catch (error: unknown) {
    uninstallPlugins(uninstallers)
    throw error
  }
  const trial = snapshot.trial === undefined ? undefined : trialOf(snapshot.trial, now)
  return {
    record: {
      runId, personId: snapshot.personId, installed, visibleBefore, appliedAt: now,
      ...trial === undefined ? {} : { trial },
    },
    dispose: () => { uninstallPlugins(uninstallers) },
    ...trial === undefined ? {} : { trialDeadline: trial.deadline },
  }
}

/** Assemble one licensed package into the scope: refuse a mixed version, verify, install, prove its tools. 把一个授权包装进作用域：拒绝混装版本、校验、安装、证明其工具。 */
async function assembleOne(
  target: ToolScopeTarget, license: RunnerLicense, facts: PluginFactsPort, runId: string,
  recordFacts: ((runId: string, kind: string, payload: string) => Promise<void>) | undefined, snapshots: SnapshotPort | undefined,
): Promise<{ readonly plugin: PluginScopePlugin; readonly uninstaller: () => void }> {
  assertNoVersionConflict(target, license)
  const fact = await requireInstalled(license, facts, runId, recordFacts, snapshots)
  const uninstaller = await install(target, fact, license)
  if (fact.snapshot !== undefined && recordFacts !== undefined) await recordSnapshotFact(recordFacts, runId, license, fact.snapshot)
  const missing = toolsOf(license).filter(name => !visibleTools(target).includes(name))
  if (missing.length > 0) {
    uninstaller()
    throw new PluginScopeError('PLUGIN_TOOL_NOT_REGISTERED', `${license.packageName} did not register ${missing[0] ?? ''}`, {
      packageName: license.packageName, missing: missing[0] ?? '',
    })
  }
  rememberVersion(target, license)
  return { plugin: { packageName: license.packageName, version: fact.version, tools: toolsOf(license) }, uninstaller }
}

/** Persist run.pluginScope for one run; a storage refusal is a warning, not a crash. 为一次运行落盘 run.pluginScope；存储拒绝只是告警，不崩溃。 */
export async function recordPluginScopeFact(
  kernel: { recordFact(runId: string, kind: string, payload: string): Promise<unknown> },
  runId: string, record: PluginScopeRecord, warn: (message: string) => void,
): Promise<void> {
  try {
    await kernel.recordFact(runId, 'run.pluginScope', JSON.stringify(record))
  } catch (error: unknown) {
    warn(`recording run.pluginScope failed: ${String(error)}`)
  }
}

/** One run as the trial failer reads it. 失败判定读取的一次运行。 */
export interface TrialRunRow {
  readonly state: string
  readonly attempt: number
  readonly sessionId: string
}

/** The kernel side of a trial deadline: read, fail and release one run. 试用截止时刻的内核侧：读取、判失败与释放一次运行。 */
export interface TrialRunPorts {
  run(runId: string): Promise<TrialRunRow | undefined>
  fail(runId: string, reason: string, fence: RunFence): Promise<unknown>
  release(runId: string): void
  warn(message: string): void
}

/** Build the run ports of a kernel and a release channel. 用内核与释放通道构建运行端口。 */
export function trialPortsOf(
  kernel: {
    run(runId: string): Promise<TrialRunRow | undefined>
    fail(runId: string, reason: string, fence: RunFence): Promise<unknown>
  },
  release: (runId: string) => void,
  warn: (message: string) => void,
): TrialRunPorts {
  return { run: async runId => await kernel.run(runId), fail: async (runId, reason, fence) => await kernel.fail(runId, reason, fence), release, warn }
}

/** Fail one run whose bounded deadline passed, then release its scope. 让超过受限截止时刻的运行失败，再释放其作用域。 */
export async function failTrialRun(ports: TrialRunPorts, runId: string, reason = TRIAL_DEADLINE_REASON): Promise<void> {
  const run = await ports.run(runId)
  if (run === undefined) return
  if (run.state !== 'dispatched' && run.state !== 'retryable') {
    ports.warn(`trial ${runId} is ${run.state}; the deadline cannot fail it`)
    return
  }
  try {
    await ports.fail(runId, reason, { attempt: run.attempt, sessionId: run.sessionId })
  } catch (error: unknown) {
    ports.warn(`failing trial ${runId} at its deadline failed: ${String(error)}`)
  }
  ports.release(runId)
}

/** Dedupe the licenses by package name, keeping the last one the snapshot published. 按包名去重授权，保留快照发布的最后一份。 */
function dedupeLicenses(licenses: readonly RunnerLicense[]): readonly RunnerLicense[] {
  const byName = new Map<string, RunnerLicense>()
  for (const license of licenses) byName.set(license.packageName, license)
  return [...byName.values()]
}

/** The tool names one license declares. 一份授权声明的工具名。 */
function toolsOf(license: RunnerLicense): readonly string[] {
  return license.tools.map(tool => tool.name)
}

/** Refuse a trial that would install a tool outside its whitelist, before anything is installed. 在安装任何内容之前，拒绝会装出白名单之外工具的试用。 */
function assertTrialTools(licenses: readonly RunnerLicense[], trial: TrialLimits | undefined): void {
  if (trial === undefined) return
  const allowed = trial.tools
  for (const license of licenses) {
    for (const tool of toolsOf(license)) {
      if (allowed.includes(tool) || TRIAL_DENIED_TOOLS.includes(tool as never)) continue
      throw new PluginScopeError('PLUGIN_PERMISSION_DENIED', `tool ${tool} is outside this trial whitelist`, {
        packageName: license.packageName, tool,
      })
    }
  }
}

/** The trial caps and the deadline the record carries. 记录携带的试用上限与截止时刻。 */
function trialOf(trial: TrialLimits, now: number): PluginScopeTrial {
  return {
    tokenBudget: trial.trialTokens, minutes: trial.trialMinutes,
    deadline: now + trial.trialMinutes * 60_000, workspace: trial.workspace,
  }
}

/** Install one module into the agent scope, mapping an activation refusal onto the stable install code. 把模块装进 agent 作用域，并把激活拒绝映射为稳定安装码。 */
async function install(target: ToolScopeTarget, fact: VerifiedInstall, license: RunnerLicense): Promise<() => void> {
  try {
    return await installPlugin(target, fact.module as Plugin, license.packageName)
  } catch (error: unknown) {
    if (error instanceof PluginScopeError) throw error
    throw new PluginScopeError('PLUGIN_NOT_INSTALLED', `${license.packageName}@${license.version} could not be activated: ${String(error)}`, {
      packageName: license.packageName,
    })
  }
}

/** The install facts the assembly needs, re-exported for callers that build a port. 装配所需的安装事实类型，供构建端口的调用方复用。 */
export type { PluginScopeCode as LicenseRefusalCode }

/** Persist the verified snapshot identity of one assembled package. 落盘一个已装配包的已校验快照身份。 */
async function recordSnapshotFact(
  record: (runId: string, kind: string, payload: string) => Promise<void>, runId: string,
  license: RunnerLicense, snapshot: { readonly contentHash: string; readonly entryLocator: string },
): Promise<void> {
  try {
    await record(runId, 'run.pluginSnapshot', JSON.stringify({
      packageName: license.packageName, version: license.version,
      contentHash: snapshot.contentHash, entryLocator: snapshot.entryLocator, verified: true,
    }))
  } catch (error: unknown) {
    void error
  }
}
