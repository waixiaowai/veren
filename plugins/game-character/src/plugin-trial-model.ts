/**
 * Trial model: the bounded terms one trial runs under and the view callers read. The tool
 * whitelist and workspace shape are the security-relevant part — a trial never gets publishing,
 * credential or external-write tools — so they live in one model module the command imports.
 *
 * 试用模型：一次试用运行的受限条款与调用方读到的视图。工具白名单与工作区形状是安全相关部分——试用绝不获得
 * 发布、凭据或外部写入工具——因此集中在一个模型模块里供命令导入。
 *
 * @module @veren/game-character/plugin-trial-model
 */

import type { PluginTrialEntity } from './entities.ts'
import { BASE_TOOL_NAMES } from './plugin-rules.ts'

/** The base tools a trial may always use because every preset owns them. 试用始终可用的基础工具，因为每个 preset 都拥有。 */
const TRIAL_SAFE_TOOLS: readonly string[] = ['read', 'write', 'edit', 'glob', 'grep', 'todo_write']

/** Tool-name fragments a trial never gets: publishing, credentials, external writes. 试用绝不获得的工具名片段：发布、凭据、外部写入。 */
const TRIAL_DENIED_FRAGMENTS: readonly string[] = ['publish', 'credential', 'secret', 'external', 'deploy', 'web_fetch']

/** The bounded terms of one trial. 一次试用的受限条款。 */
export interface TrialLimits {
  readonly tokens: number
  readonly minutes: number
  /** The isolated workspace root of this trial. 本次试用的隔离工作区根。 */
  readonly workspace: string
  readonly tools: readonly string[]
}

/** One trial as callers read it. 调用方读到的试用。 */
export interface TrialView {
  readonly id: string
  readonly personId: string
  readonly offerName: string
  readonly version: string
  readonly runId: string
  readonly goalId: string
  readonly workspace: string
  readonly status: string
  readonly tokens: number
  readonly durationMs: number
}

/** Map one trial row onto its view. 把试用行映射为视图。 */
export function trialViewOf(row: PluginTrialEntity): TrialView {
  return {
    id: row.id, personId: row.person_id, offerName: row.offer_name, version: row.version,
    runId: row.run_id, goalId: row.goal_id, workspace: row.workspace, status: row.status,
    tokens: Number(row.tokens), durationMs: Number(row.duration_ms),
  }
}

/**
 * Compute the limited terms of one trial from the offer policy and the declared tools.
 * 从商品政策与声明工具计算一次试用的受限条款。
 * @param trialTokens - the token budget cap.
 * @param trialMinutes - the wall-clock cap.
 * @param declaredTools - the tools the version declares.
 * @param personId - whose workspace the trial runs in.
 * @param trialId - the trial whose isolated directory this is.
 * @returns the bounded terms, with dangerous tools removed rather than trusted.
 */
export function trialLimitsOf(input: {
  readonly trialTokens: number
  readonly trialMinutes: number
  readonly declaredTools: readonly string[]
  readonly personId: string
  readonly trialId: string
}): TrialLimits {
  const candidates = [...TRIAL_SAFE_TOOLS, ...input.declaredTools]
  const safe = candidates.filter(name => TRIAL_SAFE_TOOLS.includes(name)
    || (!BASE_TOOL_NAMES.has(name) && !TRIAL_DENIED_FRAGMENTS.some(fragment => name.toLowerCase().includes(fragment))))
  return {
    tokens: input.trialTokens, minutes: input.trialMinutes,
    workspace: `trials/${input.personId}/${input.trialId}`, tools: [...new Set(safe)].sort(),
  }
}
