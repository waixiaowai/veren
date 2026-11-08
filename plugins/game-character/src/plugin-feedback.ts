/**
 * Buyer feedback: private by default, shared only when the reporter explicitly authorises it,
 * de-duplicated per (offer, version, reporter, real run) so one failed run cannot be reported
 * twice. Only the verified offer author may acknowledge, resolve or close; resolving needs a
 * passing test case for the offer's version, so neither a buyer nor a model can mark a bug
 * fixed by itself.
 *
 * 买方反馈：默认私有，只有报告者显式授权才公开；按（商品、版本、报告者、真实 run）去重，因此一次失败运行不会被
 * 提交两次。只有已认证作者可以确认、解决或关闭；解决需要该商品版本存在通过的测试案例，因此买方或模型都不能自行
 * 把缺陷标成已修复。
 *
 * @module @veren/game-character/plugin-feedback
 */

import type { EntityManager } from '@veren/orm'
import { PluginFeedbackSchema, PluginTestCaseSchema, type PluginFeedbackEntity } from './entities.ts'
import { refuse, requireText } from './errors.ts'
import { readOffer } from './plugin-drafts.ts'
import { requireVerifiedAuthor } from './plugin-claims.ts'
import { compareSemver } from './plugin-rules.ts'
import type { RunFactPort } from './run-facts.ts'
import type { AtomicWriter } from './tx.ts'

/** The feedback kinds the world accepts. 世界接受的反馈类型。 */
const FEEDBACK_KINDS: ReadonlySet<string> = new Set(['bug', 'idea', 'question', 'praise'])

/** The dependencies feedback commands need. 反馈命令所需的依赖。 */
export interface PluginFeedbackDeps {
  readonly writer: AtomicWriter
  readonly now: () => number
  readonly newId: (prefix: string) => string
  /** The kernel facts port proving the reporter owns the run; absent fails loud with 503. 证明报告者拥有运行的内核事实端口；缺失则 503 明确失败。 */
  readonly runFacts?: RunFactPort
}

/** What one report declares. 一次反馈声明的内容。 */
export interface FeedbackInput {
  readonly offerName: string
  readonly version: string
  /** The real run that showed the problem; required so duplicates can be detected. 暴露问题的真实 run；必填以便去重。 */
  readonly runId: string
  readonly trialId?: string
  readonly kind: string
  readonly title: string
  readonly body: string
  /** Only an explicit true publishes the report; default is private. 只有显式 true 才公开报告；默认私有。 */
  readonly public?: boolean
}

/** One feedback report as callers read it. 调用方读到的反馈。 */
export interface FeedbackView {
  readonly id: string
  readonly offerName: string
  readonly version: string
  readonly reporter: string
  readonly authorPerson: string
  readonly runId: string
  readonly kind: string
  readonly title: string
  readonly body: string
  readonly status: string
  readonly resolution: string
  readonly visibility: string
  /** The case version that proved the fix; empty until resolved. 证明修复的案例版本；解决前为空。 */
  readonly fixedVersion: string
  readonly sharedAt: number
  readonly createTime: number
}

/** Map one feedback row onto its view. 把反馈行映射为视图。 */
export function feedbackViewOf(row: PluginFeedbackEntity): FeedbackView {
  return {
    id: row.id, offerName: row.offer_name, version: row.version, reporter: row.reporter,
    authorPerson: row.author_person, runId: row.run_id, kind: row.kind, title: row.title,
    body: row.body, status: row.status, resolution: row.resolution, visibility: row.visibility,
    fixedVersion: row.fixed_version, sharedAt: Number(row.shared_at), createTime: Number(row.create_time),
  }
}

/** Read one feedback row. 读一行反馈。 */
export async function feedbackOf(manager: EntityManager, feedbackId: string): Promise<PluginFeedbackEntity | undefined> {
  return await manager.getRepository(PluginFeedbackSchema).findOneBy({ id: feedbackId })
}

/** Read the row of one (offer, version, reporter, run) if it already exists. 读某（商品、版本、报告者、run）已有行。 */
async function existingReport(
  manager: EntityManager, input: FeedbackInput, reporter: string,
): Promise<PluginFeedbackEntity | undefined> {
  return await manager.getRepository(PluginFeedbackSchema).findOneBy({
    offer_name: input.offerName, version: input.version, reporter, run_id: input.runId,
  })
}

/**
 * Report one problem against one public offer version; a repeated report of the same real
 * run by the same person returns the first row instead of creating a second one.
 * 针对一个公开商品版本报告问题；同一人对同一真实 run 的重复报告返回第一行而不是新建第二行。
 * @param deps - the writer, clock and id factory.
 * @param reporter - the reporting person.
 * @param input - the report.
 * @param requestId - the idempotency key.
 * @returns the stored report.
 */
export async function reportFeedback(
  deps: PluginFeedbackDeps, reporter: string, input: FeedbackInput, requestId: string,
): Promise<FeedbackView> {
  const runFacts = deps.runFacts
  if (runFacts === undefined) {
    throw refuse('GAME_TRIAL_UNAVAILABLE', 'no kernel facts are wired, so a feedback run cannot be verified', {
      runId: input.runId,
    })
  }
  const runId = requireText(input.runId, 'runId')
  if (!FEEDBACK_KINDS.has(input.kind)) throw refuse('GAME_INVALID_INPUT', `unknown feedback kind ${input.kind}`, { kind: input.kind })
  const title = requireText(input.title, 'title')
  const result = await deps.writer.run({
    businessKey: requestId, kind: 'plugin-feedback',
    parts: [input.offerName, input.version, reporter, runId, input.kind, title], scope: `person:${reporter}`,
  }, async manager => await reportCore(deps, runFacts, manager, reporter, { ...input, runId, title }))
  return result.value
}

/** The transaction body of one report, de-duplicated by the unique key. 一次反馈的事务体，由唯一键去重。 */
async function reportCore(
  deps: PluginFeedbackDeps, runFacts: RunFactPort, manager: EntityManager, reporter: string, input: FeedbackInput,
): Promise<FeedbackView> {
  const offer = await readOffer(manager, input.offerName)
  if (offer === undefined) throw refuse('GAME_NOT_FOUND', `no plugin offer ${input.offerName}`, { offerName: input.offerName })
  const duplicate = await existingReport(manager, input, reporter)
  if (duplicate !== undefined) return feedbackViewOf(duplicate)
  await assertRunOwnership(runFacts, reporter, input)
  const now = deps.now()
  const shared = input.public === true
  const row: PluginFeedbackEntity = {
    id: deps.newId('feedback'), offer_name: input.offerName, version: input.version, reporter,
    author_person: offer.author_person, run_id: input.runId, trial_id: input.trialId ?? '', kind: input.kind,
    title: input.title, body: input.body, status: 'open', resolution: '', visibility: shared ? 'public' : 'private',
    fixed_version: '', shared_at: shared ? now : 0, create_time: now, update_time: now,
  }
  try {
    await manager.getRepository(PluginFeedbackSchema).insert({ ...row })
  } catch (error: unknown) {
    if (error instanceof Error && /UNIQUE constraint failed/i.test(error.message)) {
      const raced = await existingReport(manager, input, reporter)
      if (raced !== undefined) return feedbackViewOf(raced)
    }
    throw error
  }
  return feedbackViewOf(row)
}

/** One passing case that proves one feedback. 一个能证明某条反馈的通过案例。 */
interface PassingCase {
  readonly version: string
}

/**
 * Find the passing case that proves exactly this feedback: it must belong to the feedback, keep
 * the same offer, and its version must be at least the reported version (SemVer). Another
 * feedback's passing case never proves this one, and a lower-version case never does either.
 * 找到恰好证明该反馈的通过案例：它必须属于该反馈、商品一致，且版本不低于所报版本（SemVer）。其他反馈的通过案例
 * 永远不能证明这一条，更低版本的案例也不能。
 * @param manager - the transaction/manager.
 * @param feedbackId - the feedback being resolved.
 * @param offerName - the reported offer.
 * @param version - the reported version.
 * @returns the passing case version a resolve writes into `fixed_version`.
 */
async function passingCaseForFeedback(
  manager: EntityManager, feedbackId: string, offerName: string, version: string,
): Promise<PassingCase> {
  const rows = await manager.getRepository(PluginTestCaseSchema).findBy({
    feedback_id: feedbackId, offer_name: offerName, status: 'pass',
  })
  const candidates = rows.filter(row => compareSemver(row.version, version) >= 0)
  candidates.sort((left, right) => compareSemver(right.version, left.version))
  const best = candidates[0]
  if (best === undefined) {
    throw refuse('GAME_CONFLICT', `feedback ${feedbackId} of ${offerName}@${version} has no passing test case`, {
      feedbackId, neededVersion: version,
    })
  }
  return { version: best.version }
}

/** The author-only lifecycle actions. 仅作者可用的生命周期动作。 */
export type FeedbackAction = 'ack' | 'resolve' | 'close'

/**
 * Move one report through its author-only lifecycle. Acknowledging and closing are
 * idempotent; resolving requires a passing test case that belongs to this feedback and keeps
 * the offer at the reported version or a higher one, and writes its version into ixed_version.
 * 把一条反馈推进作者专属生命周期。确认与关闭幂等；解决要求存在属于该反馈、商品一致且版本不低于所报版本的通过
 * 测试案例，并把该案例版本写入 ixed_version。
 * @param deps - the writer, clock and id factory.
 * @param actor - the acting person; must be the verified author.
 * @param feedbackId - the report.
 * @param action - ack / resolve / close.
 * @param requestId - the idempotency key.
 * @param resolution - the author's explanation for resolve/close.
 * @returns the updated report.
 */
export async function actOnFeedback(
  deps: PluginFeedbackDeps, actor: string, feedbackId: string, action: FeedbackAction, requestId: string, resolution = '',
): Promise<FeedbackView> {
  const result = await deps.writer.run({
    businessKey: requestId, kind: `plugin-feedback-${action}`, parts: [feedbackId, action, resolution], scope: `person:${actor}`,
  }, async manager => await actCore(deps, manager, actor, feedbackId, action, resolution))
  return result.value
}

/** The transaction body of one author action. 一次作者动作的事务体。 */
async function actCore(
  deps: PluginFeedbackDeps, manager: EntityManager, actor: string, feedbackId: string, action: FeedbackAction, resolution: string,
): Promise<FeedbackView> {
  const row = await feedbackOf(manager, feedbackId)
  if (row === undefined) throw refuse('GAME_NOT_FOUND', `no feedback ${feedbackId}`, { feedbackId })
  await requireVerifiedAuthor(manager, row.offer_name, actor)
  const now = deps.now()
  const fixed = action === 'resolve' ? await passingCaseForFeedback(manager, feedbackId, row.offer_name, row.version) : undefined
  const status = nextStatusOf(row.status, action)
  const next: PluginFeedbackEntity = {
    ...row, status, resolution: resolution === '' ? row.resolution : resolution,
    ...fixed === undefined ? {} : { fixed_version: fixed.version }, update_time: now,
  }
  await manager.getRepository(PluginFeedbackSchema).save(next)
  return feedbackViewOf(next)
}

/** The next status of one action, refusing impossible transitions. 某动作的下一状态，拒绝不可能的迁移。 */
function nextStatusOf(current: string, action: FeedbackAction): string {
  if (action === 'ack') {
    if (current === 'acked') return current
    if (current !== 'open') throw refuse('GAME_CONFLICT', `feedback is ${current}, not open`, {})
    return 'acked'
  }
  if (action === 'resolve') {
    if (current === 'resolved') return current
    if (current === 'closed') throw refuse('GAME_CONFLICT', 'feedback is closed', {})
    return 'resolved'
  }
  if (current === 'closed') return current
  return 'closed'
}

/**
 * Prove the reporter really owns the run before any report row exists: the run must exist, its
 * goal must have been created by the reporter, and the run's own plugin fact must name this
 * person, offer and version (a run carrying `run.pluginScope` instead must list the exact
 * package version it installed). A mismatch is a 422 with the expected and actual values.
 * 在写入任何反馈行之前证明报告者真实拥有该运行：运行必须存在，其目标必须由报告者创建，运行自身的插件事实必须
 * 点名此人、此商品与此版本（若运行只有 `run.pluginScope`，则其 installed 必须含精确包版本）。不一致即 422 并
 * 带上期望值与实际值。
 * @param runFacts - the kernel facts port (already required by the caller).
 * @param reporter - the reporting person.
 * @param input - the report naming the run, offer and version.
 */
async function assertRunOwnership(runFacts: RunFactPort, reporter: string, input: FeedbackInput): Promise<void> {
  const run = await runFacts.run(input.runId)
  if (run === undefined) throw refuse('GAME_NOT_FOUND', `no run ${input.runId}`, { runId: input.runId })
  const creator = await runFacts.goalCreatedBy(run.goalId)
  if (creator === undefined) throw refuse('GAME_NOT_FOUND', `no goal ${run.goalId}`, { runId: input.runId, goalId: run.goalId })
  if (creator !== reporter) {
    throw refuse('GAME_NOT_OWNER', `${reporter} did not create the goal of run ${input.runId}`, {
      runId: input.runId, expected: reporter, actual: creator,
    })
  }
  const pluginRun = await runFacts.lastFact(input.runId, 'run.pluginRun')
  if (pluginRun !== undefined) {
    assertPluginRunMatches(reporter, input, pluginRun)
    return
  }
  const scope = await runFacts.lastFact(input.runId, 'run.pluginScope')
  assertScopeInstalled(reporter, input, scope)
}

/** Refuse a `run.pluginRun` fact whose person, offer or version differs from the report. 拒绝与反馈不一致的 `run.pluginRun` 事实。 */
function assertPluginRunMatches(reporter: string, input: FeedbackInput, fact: Readonly<Record<string, unknown>>): void {
  const actual = {
    personId: String(fact['personId'] ?? ''), offerName: String(fact['offerName'] ?? ''),
    version: String(fact['version'] ?? ''),
  }
  const expected = { personId: reporter, offerName: input.offerName, version: input.version }
  if (actual.personId === expected.personId && actual.offerName === expected.offerName && actual.version === expected.version) return
  throw refuse('GAME_INVALID_INPUT', `run ${input.runId} belongs to another plugin run than ${input.offerName}@${input.version}`, {
    runId: input.runId, expected: JSON.stringify(expected), actual: JSON.stringify(actual),
  })
}

/** Refuse a run whose `run.pluginScope` did not install the exact offer version. 拒绝未安装精确商品版本的 `run.pluginScope` 运行。 */
function assertScopeInstalled(reporter: string, input: FeedbackInput, scope: Readonly<Record<string, unknown>> | undefined): void {
  const expected = { packageName: input.offerName, version: input.version }
  const installed = Array.isArray(scope?.['installed']) ? scope['installed'] : []
  const found = installed.some(entry => typeof entry === 'object' && entry !== null
    && (entry as Readonly<Record<string, unknown>>)['packageName'] === expected.packageName
    && (entry as Readonly<Record<string, unknown>>)['version'] === expected.version)
  if (found) return
  throw refuse('GAME_INVALID_INPUT', `run ${input.runId} did not install ${input.offerName}@${input.version}`, {
    runId: input.runId, expected: JSON.stringify(expected),
    actual: JSON.stringify({ reporter, installed: installed.length }),
  })
}
