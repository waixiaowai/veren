/**
 * @veren/game-runner — the host side of the game kernel.
 *
 * It composes the kernel with a real `HostWorker` (resume or create a restricted
 * Agent session through the host, bind it to the run's person, deliver one
 * attempt-stamped work message, confirm persistence), a planner that turns a goal
 * into the acceptance and execution plan the run must honour, and a deterministic
 * `FileVerifier` that only accepts files written inside the workspace during this
 * run. A light expiry pump drives due work, and a durable outbox replays settlement
 * exactly once after a crash.
 *
 * @veren/game-runner — 游戏内核的宿主侧。
 *
 * 把内核与真实 `HostWorker`（经宿主恢复/创建受限 Agent 会话、绑定该运行的人、投递带尝试号的工作消息、确认持久化）、
 * 计划者（把目标变成运行必须遵守的验收项与执行计划）以及确定性 `FileVerifier`（只接受本次运行在工作区内写入的文件）
 * 组合起来。轻量到期泵推进到期工作，持久 outbox 在崩溃后恰好一次地重放结算。
 *
 * @module @veren/game-runner
 */

import { GameRunnerService } from './service.ts'

export { GameRunnerService, name as GAME_RUNNER_NAME } from './service.ts'
export { Config } from './contracts.ts'
export type { Config as RunnerConfig, StartGoalInput, StartGoalResult } from './contracts.ts'
export { HostWorker, SessionRecoveryError, promptFor } from './host-worker.ts'
export { PumpRunner, SerialPass, recoveryAction, releaseEnded, releaseRun } from './pump.ts'
export type { PumpKernel, PumpPorts, PumpWorker, RecoveryAction, RecoveryView } from './pump.ts'
export { VerificationRunner } from './verification.ts'
export type { TokenBuckets, VerifyKernel, VerifyOutcome, VerifyPorts } from './verification.ts'
export type { HostWorkerSettings, SessionRecoveryCode } from './host-worker.ts'
export { FileVerifier, parseAcceptance, resolveInside } from './verifier.ts'
export type { AcceptanceItem, AcceptanceKind, FileVerifierSettings } from './verifier.ts'
export { plannerOf } from './planner.ts'
export type { PlannerOptions } from './planner.ts'
export { licensePlanOf, runPlanOf } from './license-plan.ts'
export type { LicenseSnapshot, LicenseSource, RunnerLicense } from './license-plan.ts'
export { installLicenseSeams, licenseSeamsOf, onTrialExpired, PluginScopeError, reportOutcome } from './license-scope.ts'
export { barePackageName, HostPluginFacts, matchesPackage, pathPackageName, resolveTarget } from './plugin-facts.ts'
export { HostPluginSnapshot, SnapshotPluginFacts, hostPluginFacts, hostPluginSnapshot } from './plugin-snapshot.ts'
export { pluginFactsDiagnosis } from './plugin-facts-diagnosis.ts'
export type { PluginFactsDiagnosis, RawLoaderEntry } from './plugin-facts-diagnosis.ts'
export type { DeclaredCapability } from './plugin-snapshot.ts'
export { attachPluginEconomy, characterEconomyOf, licenseOf, licenseSnapshotOf, runKeyOf, trialSeatOf } from './character-economy.ts'
export type {
  CharacterEconomy, EconomyAttachment, EconomyCharacterState, EconomyFactsEntry, EconomyFactsPort, EconomyLicense,
  EconomyPolicy, EconomySkillFact, EconomyTestCaseOutcome, EconomyToolFact, EconomyTrialInput, EconomyTrialOutcome,
  EconomyTrialRunner, EconomyVersionSpec, PluginRunKind, TrialSeat,
} from './character-economy.ts'
export { EconomyBridge } from './economy-bridge.ts'
export { boundedGoalOf } from './economy-goals.ts'
export type { BridgeDeps, BridgeKernel, BridgeStartInput } from './economy-bridge.ts'
export type { EntryFact, FactsReads } from './plugin-facts.ts'
export type {
  InstalledPlugin, LicenseSeams, PluginFactsPort, PluginScopeCode, PluginScopeRecord, PluginScopeTrial, TrialRunPorts,
} from './license-scope.ts'
export { RUNNER_HTTP_PREFIX } from './http.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** The game runner service. 游戏运行服务。 */
    gameRunner: GameRunnerService
  }
}

/** The Loader entry: the service class is the plugin. Loader 入口：服务类即插件。 */
export default GameRunnerService
