/**
 * One package's install decision for the licence economy: prove the exact licensed version
 * is really installed, keep the load failure's reason for diagnosis, and persist the
 * attempt on the run before refusing. It also defines the fact port the adapter (and a
 * test) implements, so "installed" has exactly one meaning.
 *
 * 授权经济中的一个包安装判定：证明确切授权版本确实已装、保留加载失败原因供诊断、并在拒绝前把尝试落盘到运行。
 * 这里同时定义适配器（与测试桩）实现的事实端口，因此「已安装」只有一个含义。
 *
 * @module @veren/game-runner/license-install
 */

import type { Plugin } from '@deepseek-ai/cordis'
import type { RunnerLicense } from './license-plan.ts'
import { PluginScopeError } from './license-codes.ts'

/** One package the host really has installed. 宿主真正已安装的一个包。 */
export interface InstalledPlugin {
  readonly version: string
  readonly module: Plugin
}

/** One install attempt with the load failure's reason, so a refusal is diagnosable instead of silent. 一次安装尝试及其加载失败原因，拒绝因此可诊断而非静默。 */
export interface PluginInstallAttempt {
  readonly found: boolean
  readonly version?: string
  readonly moduleLoaded: boolean
  readonly moduleError?: string
  /** The matched Loader entry, exactly as the adapter read it. 命中的 Loader entry 原文。 */
  readonly entry?: { readonly moduleName: string; readonly baseUrl?: string; readonly version?: string }
  /** The loaded module, present only when the import succeeded; never persisted. 已加载模块，仅导入成功时存在；绝不落盘。 */
  readonly module?: Plugin
}

/** The host's formal install lookup; the deployment adapter reads Loader facts, tests stub it. 宿主的正式安装查询；部署适配器读 Loader 事实，测试用替身。 */
export interface PluginFactsPort {
  installed(packageName: string): Promise<InstalledPlugin | undefined>
  /** Read the last attempt with its failure reason, when the adapter can state it. 适配器可说明时读取最近一次尝试及失败原因。 */
  attempt?(packageName: string): Promise<PluginInstallAttempt>
}

/** The verified module and version one licence may assemble. 一份授权可装配的已校验模块与版本。 */
export interface VerifiedInstall {
  readonly version: string
  readonly module: Plugin
}

/**
 * Prove the host really installs this package at the licensed version, or refuse. The
 * attempt is persisted as `run.pluginFacts` before the decision, so "not installed" always
 * carries the real load error instead of only a log line.
 * 证明宿主确实按授权版本安装该包，否则拒绝。判定之前先把尝试落盘为 `run.pluginFacts`，因此「未安装」总是带上
 * 真实加载错误，而不只是一行日志。
 * @param license - the exact licensed package and version.
 * @param facts - the host install facts.
 * @param runId - the run being assembled.
 * @param record - where the attempt fact goes.
 * @returns the verified module.
 */
export async function requireInstalled(
  license: RunnerLicense, facts: PluginFactsPort, runId: string,
  record?: (runId: string, kind: string, payload: string) => Promise<void>,
): Promise<VerifiedInstall> {
  const attempt = facts.attempt === undefined ? undefined : await facts.attempt(license.packageName)
  if (attempt !== undefined && record !== undefined) await recordSafely(record, runId, attempt, license)
  const fact = attempt?.moduleLoaded === true && attempt.version !== undefined && attempt.module !== undefined
    ? { version: attempt.version, module: attempt.module }
    : await facts.installed(license.packageName)
  if (fact === undefined) {
    throw new PluginScopeError('PLUGIN_NOT_INSTALLED', `${license.packageName} is not installed in this host${attempt?.moduleError === undefined ? '' : `: ${attempt.moduleError}`}`, {
      packageName: license.packageName,
      ...attempt?.moduleError === undefined ? {} : { moduleError: attempt.moduleError },
    })
  }
  if (fact.version !== license.version) {
    throw new PluginScopeError('PLUGIN_VERSION_INCOMPATIBLE', `${license.packageName}@${license.version} is not installed; this host has ${fact.version}`, {
      packageName: license.packageName, licensed: license.version, installed: fact.version,
    })
  }
  return fact
}

/** Persist one attempt fact; a storage refusal must not hide the assembly decision. 落盘一次尝试事实；存储拒绝不得掩盖装配判定。 */
async function recordSafely(
  record: (runId: string, kind: string, payload: string) => Promise<void>, runId: string,
  attempt: PluginInstallAttempt, license: RunnerLicense,
): Promise<void> {
  try {
    await record(runId, 'run.pluginFacts', JSON.stringify({
      packageName: license.packageName, found: attempt.found, version: attempt.version ?? '',
      moduleLoaded: attempt.moduleLoaded, ...attempt.moduleError === undefined ? {} : { moduleError: attempt.moduleError },
      ...attempt.entry === undefined ? {} : { entry: attempt.entry },
    }))
  } catch (error: unknown) {
    void error
  }
}
