/**
 * The runner's public contracts and deployment configuration: what a host configures,
 * and what a caller supplies when it starts one goal.
 *
 * They live apart from the service so the service file carries composition and
 * lifecycle only, while the configuration schema and the start request stay a single
 * authoritative definition.
 *
 * 运行器的公开契约与部署配置：宿主配置什么，以及调用方启动一个目标时提供什么。
 *
 * 它们与服务分开，使服务文件只承载组合与生命周期，而配置 schema 与启动请求保持唯一权威定义。
 *
 * @module @veren/game-runner/contracts
 */

import z from '@deepseek-ai/schemastery'
import type { GoalRow, RunRow, TickResult } from '@veren/game-kernel'

/** The runner configuration schema. 运行器配置 schema。 */
export interface Config {
  /** The preset a work session runs. 工作会话运行的 preset。 */
  readonly preset: string
  /** Base workspace when a goal names none. 目标未指定时的工作区。 */
  readonly cwd: string
  /** Optional provider override for work sessions. 工作会话可选的 provider 覆盖。 */
  readonly provider: string
  /** Optional model override for work sessions. 工作会话可选的 model 覆盖。 */
  readonly model: string
  /** How often the expiry pump looks for due work, in millis. 到期泵查看到期工作的间隔（毫秒）。 */
  readonly pumpMs: number
  /** Token an operator presents for scripted writes; empty refuses every operator write. 脚本写入使用的操作者令牌。 */
  readonly operatorToken: string
  /** Accept the DSH shell's authenticated browser cookie for writes. 接受 DSH 外壳已认证的浏览器 Cookie 写入。 */
  readonly browserSessionAuth: boolean
}

/** The schema the Loader validates. Loader 校验的 schema。 */
export const Config: z<Config> = z.object({
  preset: z.string().min(1).default('standard'),
  cwd: z.string().default(process.cwd()),
  provider: z.string().default(''),
  model: z.string().default(''),
  pumpMs: z.number().min(1_000).default(15_000),
  operatorToken: z.string().default(''),
  browserSessionAuth: z.boolean().default(false),
})

/** What a caller supplies to start one goal. 启动一个目标时调用方提供的内容。 */
export interface StartGoalInput {
  readonly title: string
  readonly description: string
  readonly acceptance: readonly string[]
  readonly createdBy: string
  readonly workspace?: string
  readonly questId?: string
  readonly contractId?: string
  readonly projectId?: string
  readonly budgetVc?: number
  readonly budgetTokens?: number
  readonly maxRuns?: number
  /** The bounded-run seat pin, persisted in goal metadata before activation so a concurrent tick can never plan without it. 受限运行席位 pin，在激活前写入目标元数据，并发 tick 因此绝不会在缺 pin 时计划。 */
  readonly pluginSeat?: Readonly<Record<string, unknown>>
}

/** What one start produced. 一次启动的结果。 */
export interface StartGoalResult {
  readonly goal: GoalRow
  readonly run: RunRow
  readonly tick: TickResult
}
