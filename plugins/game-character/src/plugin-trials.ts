/**
 * Trials: a bounded, restricted real run that lets somebody judge an offer before buying. The
 * character side books the limited terms (token budget, minutes, isolated workspace, tool
 * whitelist), then asks the injected `TrialRunnerPort` for a real run and goal. Without that port
 * the command refuses with 503 instead of inventing an id; the finished trial never becomes a
 * license or an order, and the runner reports the outcome through a callback that applies once.
 *
 * Every read that resolves the version — the storefront row, the buyer's licenses and the stored
 * snapshot — happens before the booking transaction, so the transaction only inserts one row and
 * two concurrent trials can never nest a second BEGIN on the single SQLite connection.
 *
 * 试用：一次受限的真实运行，让人在购买前判断商品。角色侧登记受限条款（token 预算、分钟、隔离工作区、工具
 * 白名单），再向注入的 `TrialRunnerPort` 请求真实 run 与 goal。没有该端口就以 503 拒绝而不是编造 id；试用结束
 * 绝不变成授权或订单，运行器通过回调回报结果且每个试用只生效一次。
 *
 * 解析版本所需的一切读取——在售行、买家授权与已存快照——都在登记事务之前完成，因此事务只插入一行，两个并发
 * 试用绝不可能在单条 SQLite 连接上嵌套第二个 BEGIN。
 *
 * @module @veren/game-character/plugin-trials
 */

import type { EntityManager } from '@veren/orm'
import { PluginTrialSchema, PluginVersionSchema, type PluginTrialEntity } from './entities.ts'
import { refuse } from './errors.ts'
import { readOffer, readVersion } from './plugin-drafts.ts'
import type { LicenseGrant } from './plugin-orders.ts'
import { onSale } from './plugin-publishing.ts'
import { runnerInputOf, type TrialRunnerPort } from './plugin-run-port.ts'
import type { PluginSnapshotPort } from './plugin-snapshot-store.ts'
import { trialLimitsOf, trialViewOf, type TrialLimits, type TrialView } from './plugin-trial-model.ts'
import type { AtomicWriter } from './tx.ts'

export type { PluginRunKind, TrialRunnerInput, TrialRunnerPort } from './plugin-run-port.ts'
export { trialLimitsOf, trialViewOf } from './plugin-trial-model.ts'
export type { TrialLimits, TrialView } from './plugin-trial-model.ts'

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

/** The dependencies trial commands need. 试用命令所需的依赖。 */
export interface PluginTrialDeps {
  readonly writer: AtomicWriter
  readonly now: () => number
  readonly newId: (prefix: string) => string
  readonly runner?: TrialRunnerPort
  /** The effective licenses of a person, including studio-shared grants, used to allow an owned old version. 某人的有效授权（含工作室共享），用于允许已持有的旧版本。 */
  readonly licensesOf?: (personId: string) => Promise<readonly LicenseGrant[]>
  /** The snapshot store; an explicit version without a stored snapshot is refused. 快照存储；显式版本缺快照即拒绝。 */
  readonly snapshots?: PluginSnapshotPort
}

/** Read one trial row. 读一行试用。 */
async function trialOf(manager: EntityManager, trialId: string): Promise<PluginTrialEntity | undefined> {
  return await manager.getRepository(PluginTrialSchema).findOneBy({ id: trialId })
}

/** The version one trial really runs plus what a refusal lists as owned. 一次试用真正运行的版本，以及拒绝时列出的已持有版本。 */
interface ResolvedTrialVersion {
  readonly version: string
  readonly currentVersion: string
  readonly owned: readonly string[]
}

/** Read the versions of one offer this person already owns, including studio-shared grants. 读此人已持有的该商品版本，含工作室共享授权。 */
async function ownedVersionsOf(deps: PluginTrialDeps, personId: string, offerName: string): Promise<readonly string[]> {
  if (deps.licensesOf === undefined) return []
  const licenses = await deps.licensesOf(personId)
  return [...new Set(licenses.filter(grant => grant.offerName === offerName).map(grant => grant.version))].sort()
}

/** Refuse one version that cannot be run, with the version lists in details. 拒绝一个无法运行的版本，details 带版本清单。 */
function refuseVersion(requestedVersion: string, currentVersion: string, owned: readonly string[], reason: string): never {
  throw refuse('GAME_RULE_REFUSED', `trial version ${requestedVersion} is not runnable (${reason})`, {
    requestedVersion, currentVersion, owned, reason,
  })
}

/**
 * Resolve which version one trial runs: absent means current, an explicit version must be current
 * or owned, and both must have a version row (plus a stored snapshot when the store is wired).
 * It runs entirely outside the booking transaction.
 * 解析一次试用运行的版本：缺省为当前版本；显式版本必须是当前版本或已持有；两者都必须有版本行（接线快照存储时
 * 还必须有已存快照）。该函数完全在登记事务之外运行。
 * @param deps - the trial dependencies.
 * @param manager - the read manager.
 * @param personId - the trial taker.
 * @param offerName - the public offer.
 * @param requested - the requested version, empty for current.
 * @returns the exact version to run and the version lists used by refusals.
 */
async function resolveTrialVersion(
  deps: PluginTrialDeps, manager: EntityManager, personId: string, offerName: string, requested: string,
): Promise<ResolvedTrialVersion> {
  const offer = await readOffer(manager, offerName)
  if (offer === undefined || !onSale(offer)) throw refuse('GAME_NOT_FOUND', `no public plugin ${offerName}`, { offerName })
  const currentVersion = offer.current_version.trim()
  const owned = await ownedVersionsOf(deps, personId, offerName)
  const version = requested === '' ? currentVersion : requested
  if (version === '') refuseVersion(version, currentVersion, owned, 'no-current-version')
  if (requested !== '' && version !== currentVersion && !owned.includes(version)) {
    refuseVersion(version, currentVersion, owned, 'not-current-and-not-owned')
  }
  if (await readVersion(manager, offerName, version) === undefined) refuseVersion(version, currentVersion, owned, 'no-version-row')
  if (deps.snapshots !== undefined && await deps.snapshots.snapshotOf(offerName, version) === undefined) {
    refuseVersion(version, currentVersion, owned, 'no-snapshot')
  }
  return { version, currentVersion, owned }
}

/**
 * Start one bounded trial of a public offer version; it grants nothing by itself. The version is
 * optional: absent means the offer's current storefront version, and an explicit version must be
 * either that current version or one this person already owns (a personal or studio-shared
 * license). An owned old version is what lets a buyer keep running what they paid for after the
 * host upgrades; the trial stays bounded and never turns into a license.
 * 启动一次公开商品版本的受限试用；它本身不授予任何东西。版本可选：缺省为商品在售当前版本；显式版本必须是在售
 * 当前版本或此人已持有（个人或工作室共享授权）的版本。已购旧版本正是宿主升级后买家仍能运行已付费内容的入口；
 * 试用始终受限，且绝不转为授权。
 * @param deps - the writer, clock, id factory, runner port, license reader and snapshot store.
 * @param personId - the trial taker.
 * @param offerName - the public offer.
 * @param requestId - the idempotency key.
 * @param version - the optional explicit version; empty means current.
 * @returns the booked trial and its limits.
 */
export async function startTrial(
  deps: PluginTrialDeps, personId: string, offerName: string, requestId: string, version = '',
): Promise<{ readonly trial: TrialView; readonly limits: TrialLimits }> {
  if (deps.runner === undefined) throw refuse('GAME_TRIAL_UNAVAILABLE', 'no real runner is wired, so a trial cannot start', { offerName })
  const requested = version.trim()
  const manager = deps.writer.source.manager
  const resolved = await resolveTrialVersion(deps, manager, personId, offerName, requested)
  const offer = await readOffer(manager, offerName)
  if (offer === undefined) throw refuse('GAME_NOT_FOUND', `no public plugin ${offerName}`, { offerName })
  const trialId = deps.newId('trial')
  const declaredTools = await toolsOfVersion(manager, offerName, resolved.version)
  const limits = trialLimitsOf({
    trialTokens: Number(offer.trial_tokens), trialMinutes: Number(offer.trial_minutes),
    declaredTools, personId, trialId,
  })
  const row: PluginTrialEntity = {
    id: trialId, person_id: personId, offer_name: offerName, version: resolved.version,
    run_id: '', goal_id: '', workspace: limits.workspace, status: 'created', tokens: 0, duration_ms: 0,
    result_json: JSON.stringify(limits), create_time: deps.now(), update_time: deps.now(),
  }
  const booked = await deps.writer.run({
    businessKey: requestId, kind: 'plugin-trial', parts: [offerName, personId, requested], scope: `person:${personId}`,
  }, async transaction => {
    await transaction.getRepository(PluginTrialSchema).insert({ ...row })
    return { trial: trialViewOf(row), limits }
  })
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

/** The declared tool names of one exact offer version, read from its version row. 从版本行读取某个确切商品版本声明的工具名。 */
async function toolsOfVersion(manager: EntityManager, offerName: string, version: string): Promise<readonly string[]> {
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
