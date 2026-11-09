/**
 * The stable refusal vocabulary of license-driven assembly, kept separate so the seam and
 * its diagnosis can share it without one file owning every concern.
 *
 * license 驱动装配的稳定拒绝词汇，单独成文件，让装配接缝与诊断共用而不让一个文件承担全部职责。
 *
 * @module @veren/game-runner/license-codes
 */

/** The stable refusal codes of license-driven assembly. license 驱动装配的稳定拒绝码。 */
export type PluginScopeCode =
  | 'PLUGIN_NOT_INSTALLED'
  | 'PLUGIN_NOT_LICENSED'
  | 'PLUGIN_VERSION_INCOMPATIBLE'
  | 'PLUGIN_VERSION_UNAVAILABLE'
  | 'PLUGIN_VERSION_MISMATCH'
  | 'PLUGIN_VERSION_CONFLICT'
  | 'PLUGIN_PERMISSION_DENIED'
  | 'PLUGIN_TOOL_NOT_REGISTERED'

/** One refused assembly step, carrying the stable code and machine-readable fields. 一个被拒的装配步骤，带稳定码与机器可读字段。 */
export class PluginScopeError extends Error {
  readonly code: PluginScopeCode
  readonly details: Readonly<Record<string, string | readonly string[]>>

  /**
   * @param code - the stable refusal code.
   * @param message - the human-readable reason.
   * @param details - the machine-readable fields of the refusal.
   */
  constructor(code: PluginScopeCode, message: string, details: Readonly<Record<string, string | readonly string[]>> = {}) {
    super(message)
    this.name = 'PluginScopeError'
    this.code = code
    this.details = details
  }
}

/** One assembly outcome reported back to the economy side. 回传给经济侧的一次装配结果。 */
export interface PluginScopeOutcome {
  readonly status: 'installed' | 'refused'
  readonly personId: string
  /** The run this outcome belongs to, present even when assembly produced no record. 本结果所属运行；装配未产出记录时也在。 */
  readonly runId?: string
  readonly code?: PluginScopeCode
  readonly message?: string
  /** The proven surface, present when assembly succeeded. 装配成功时的已证明工具面。 */
  readonly record?: {
    readonly runId: string
    readonly personId: string
    readonly installed: readonly { readonly packageName: string; readonly version: string; readonly tools: readonly string[] }[]
  }
}
