/**
 * Trials: a bounded, restricted real run that lets somebody judge an offer before buying. The
 * character side books the limited terms (token budget, minutes, isolated workspace, tool
 * whitelist), then asks the injected `TrialRunnerPort` for a real run and goal. Without that port
 * the command refuses with 503 instead of inventing an id; the finished trial never becomes a
 * license or an order, and the runner reports the outcome through a callback that applies once.
 *
 * 试用：一次受限的真实运行，让人在购买前判断商品。角色侧登记受限条款（token 预算、分钟、隔离工作区、工具
 * 白名单），再向注入的 `TrialRunnerPort` 请求真实 run 与 goal。没有该端口就以 503 拒绝而不是编造 id；试用结束
 * 绝不变成授权或订单，运行器通过回调回报结果且每个试用只生效一次。
 *
 * @module @veren/game-character/plugin-trials
 */

import type { EntityManager } from '@veren/orm'
import { PluginTrialSchema, PluginVersionSchema, type PluginTrialEntity } from './entities.ts'
import { refuse } from './errors.ts'
import { readOffer } from './plugin-drafts.ts'
import { currentVersionWithin, onSale } from './plugin-publishing.ts'
import { BASE_TOOL_NAMES } from './plugin-rules.ts'
import { runnerInputOf, type TrialRunnerPort } from './plugin-run-port.ts'
import type { AtomicWriter } from './tx.ts'

export type { PluginRunKind, TrialRunnerInput, TrialRunnerPort } from './plugin-run-port.ts'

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

/** What the runner reports when a trial run reaches a terminal state. 试用运行到达终局时运行器回报的内容。 */
export interface TrialOutcome {
  readonly trialId: string
  readonly runId: string
  readonly status: 'completed' | 'failed' | 'stopped'
  readonly tokens: number
  readonly durationMs: number
  readonly evidence: readonly string[]
  readonly failureLog?: string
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

/** The dependencies trial commands need. 试用命令所需的依赖。 */
export interface PluginTrialDeps {
  readonly writer: AtomicWriter
  readonly now: () => number
  readonly newId: (prefix: string) => string
  readonly runner?: TrialRunnerPort
}

/** Map one trial row onto its view. 把试用行映射为视图。 */
export function trialViewOf(row: PluginTrialEntity): TrialView {
  return {
    id: row.id, personId: row.person_id, offerName: row.offer_name, version: row.version,
    runId: row.run_id, goalId: row.goal_id, workspace: row.workspace, status: row.status,
    tokens: Number(row.tokens), durationMs: Number(row.duration_ms),
  }
}

/** Read one trial row. 读一行试用。 */
async function trialOf(manager: EntityManager, trialId: string): Promise<PluginTrialEntity | undefined> {
  return await manager.getRepository(PluginTrialSchema).findOneBy({ id: trialId })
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

/**
 * Start one bounded trial of a public offer version; it grants nothing by itself.
 * 启动一次公开商品版本的受限试用；它本身不授予任何东西。
 * @param deps - the writer, clock, id factory and runner port.
 * @param personId - the trial taker.
 * @param offerName - the public offer.
 * @param requestId - the idempotency key.
 * @returns the booked trial and its limits.
 */
export async function startTrial(
  deps: PluginTrialDeps, personId: string, offerName: string, requestId: string,
): Promise<{ readonly trial: TrialView; readonly limits: TrialLimits }> {
  if (deps.runner === undefined) throw refuse('GAME_TRIAL_UNAVAILABLE', 'no real runner is wired, so a trial cannot start', { offerName })
  const booked = await deps.writer.run({
    businessKey: requestId, kind: 'plugin-trial', parts: [offerName, personId], scope: `person:${personId}`,
  }, async manager => await startTrialCore(deps, manager, personId, offerName))
  if (!booked.applied) return { trial: await currentTrial(deps, booked.value.trial.id), limits: booked.value.limits }
  if (booked.value.trial.runId !== '') return { trial: booked.value.trial, limits: booked.value.limits }
  return await startOnRunner(deps, booked.value.trial, booked.value.limits)
}

/** Re-read the trial row so a replay never starts a second run. 重读试用行，使重放绝不启动第二次运行。 */
async function currentTrial(deps: PluginTrialDeps, trialId: string): Promise<TrialView> {
  const row = await trialOf(deps.writer.source.manager, trialId)
  if (row === undefined) throw refuse('GAME_NOT_FOUND', `no trial ${trialId}`, { trialId })
  return trialViewOf(row)
}

/** Ask the runner for a real run, then persist its ids; a run is started at most once. 向运行器请求真实运行再落库其 id；一次试用最多启动一次。 */
async function startOnRunner(
  deps: PluginTrialDeps, trial: TrialView, limits: TrialLimits,
): Promise<{ readonly trial: TrialView; readonly limits: TrialLimits }> {
  const runner = deps.runner
  if (runner === undefined) throw refuse('GAME_TRIAL_UNAVAILABLE', 'no real runner is wired, so a trial cannot start', {})
  const manager = deps.writer.source.manager
  const input = await runnerInputOf(manager, {
    kind: 'trial', trialId: trial.id, personId: trial.personId, offerName: trial.offerName,
    version: trial.version, workspace: trial.workspace,
  })
  const started = await runner.startTrial(input)
  if (typeof started.runId !== 'string' || started.runId.trim() === '') {
    throw refuse('GAME_TRIAL_UNAVAILABLE', 'the runner returned no real run id', { offerName: trial.offerName })
  }
  const row = await trialOf(manager, trial.id)
  if (row === undefined) throw refuse('GAME_NOT_FOUND', `trial ${trial.id} vanished`, { trialId: trial.id })
  const running: PluginTrialEntity = { ...row, run_id: started.runId, goal_id: started.goalId, status: 'running', update_time: deps.now() }
  await manager.getRepository(PluginTrialSchema).save(running)
  return { trial: trialViewOf(running), limits }
}

/** The transaction body of one trial booking; it writes the trial row only. 一次试用登记的事务体；只写试用行。 */
async function startTrialCore(
  deps: PluginTrialDeps, manager: EntityManager, personId: string, offerName: string,
): Promise<{ readonly trial: TrialView; readonly limits: TrialLimits }> {
  const offer = await readOffer(manager, offerName)
  if (offer === undefined || !onSale(offer)) throw refuse('GAME_NOT_FOUND', `no public plugin ${offerName}`, { offerName })
  const resolved = await currentVersionWithin(manager, offerName)
  const declaredTools = await currentToolsOf(manager, offerName, resolved.version)
  const trialId = deps.newId('trial')
  const limits = trialLimitsOf({
    trialTokens: Number(offer.trial_tokens), trialMinutes: Number(offer.trial_minutes),
    declaredTools, personId, trialId,
  })
  const row: PluginTrialEntity = {
    id: trialId, person_id: personId, offer_name: offerName, version: resolved.version,
    run_id: '', goal_id: '', workspace: limits.workspace, status: 'created', tokens: 0, duration_ms: 0,
    result_json: JSON.stringify(limits), create_time: deps.now(), update_time: deps.now(),
  }
  await manager.getRepository(PluginTrialSchema).insert({ ...row })
  return { trial: trialViewOf(row), limits }
}

/** The declared tool names of the offer's current version, read from its version row. 从版本行读取商品当前版本声明的工具名。 */
async function currentToolsOf(manager: EntityManager, offerName: string, version: string): Promise<readonly string[]> {
  const row = await manager.getRepository(PluginVersionSchema).findOneBy({ offer_name: offerName, version })
  if (row === undefined) return []
  try {
    const parsed = JSON.parse(row.tools_json) as readonly { readonly name?: unknown }[]
    return parsed.map(tool => typeof tool.name === 'string' ? tool.name : '').filter(name => name !== '')
  } catch {
    return []
  }
}

/**
 * Record one terminal outcome the runner observed; a trial never grants a license or money.
 * A repeated callback for the same trial is a no-op after the first terminal write.
 * 记录运行器观察到的一次终局结果；试用绝不授予授权或金钱。同一试用的重复回调在第一次终局写入后不再生效。
 * @param deps - the writer and clock.
 * @param outcome - the run id, terminal status, tokens, duration, evidence and optional failure log.
 */
export async function reportTrialOutcome(
  deps: Pick<PluginTrialDeps, 'writer' | 'now'>, outcome: TrialOutcome,
): Promise<void> {
  const manager = deps.writer.source.manager
  const row = await trialOf(manager, outcome.trialId)
  if (row === undefined) throw refuse('GAME_NOT_FOUND', `no trial ${outcome.trialId}`, { trialId: outcome.trialId })
  if (row.run_id !== '' && outcome.runId !== '' && row.run_id !== outcome.runId) {
    throw refuse('GAME_CONFLICT', `trial ${outcome.trialId} belongs to run ${row.run_id}, not ${outcome.runId}`, { trialId: outcome.trialId })
  }
  if (row.status === 'passed' || row.status === 'failed' || row.status === 'stopped') return
  const next: PluginTrialEntity = {
    ...row, status: trialStatusOf(outcome.status), run_id: outcome.runId === '' ? row.run_id : outcome.runId,
    tokens: outcome.tokens, duration_ms: outcome.durationMs, update_time: deps.now(),
    result_json: JSON.stringify({ evidence: outcome.evidence, failureLog: outcome.failureLog ?? '' }),
  }
  await manager.getRepository(PluginTrialSchema).save(next)
}

/** Map one runner terminal status onto the stored trial status. 把运行器终局状态映射为存储的试用状态。 */
function trialStatusOf(status: TrialOutcome['status']): string {
  if (status === 'completed') return 'passed'
  if (status === 'failed') return 'failed'
  return 'stopped'
}

/** List one person's trials, newest first. 列出某人的试用，新的在前。 */
export async function trialsOf(deps: PluginTrialDeps, personId: string): Promise<readonly TrialView[]> {
  const rows = await deps.writer.source.manager.getRepository(PluginTrialSchema).findBy({ person_id: personId })
  return rows.map(trialViewOf).sort((left, right) => Number(right.tokens) - Number(left.tokens))
}
