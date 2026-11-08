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
import type { AtomicWriter } from './tx.ts'

/** The feedback kinds the world accepts. 世界接受的反馈类型。 */
const FEEDBACK_KINDS: ReadonlySet<string> = new Set(['bug', 'idea', 'question', 'praise'])

/** The dependencies feedback commands need. 反馈命令所需的依赖。 */
export interface PluginFeedbackDeps {
  readonly writer: AtomicWriter
  readonly now: () => number
  readonly newId: (prefix: string) => string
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
  readonly sharedAt: number
  readonly createTime: number
}

/** Map one feedback row onto its view. 把反馈行映射为视图。 */
export function feedbackViewOf(row: PluginFeedbackEntity): FeedbackView {
  return {
    id: row.id, offerName: row.offer_name, version: row.version, reporter: row.reporter,
    authorPerson: row.author_person, runId: row.run_id, kind: row.kind, title: row.title,
    body: row.body, status: row.status, resolution: row.resolution, visibility: row.visibility,
    sharedAt: Number(row.shared_at), createTime: Number(row.create_time),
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
  const runId = requireText(input.runId, 'runId')
  if (!FEEDBACK_KINDS.has(input.kind)) throw refuse('GAME_INVALID_INPUT', `unknown feedback kind ${input.kind}`, { kind: input.kind })
  const title = requireText(input.title, 'title')
  const result = await deps.writer.run({
    businessKey: requestId, kind: 'plugin-feedback',
    parts: [input.offerName, input.version, reporter, runId, input.kind, title], scope: `person:${reporter}`,
  }, async manager => await reportCore(deps, manager, reporter, { ...input, runId, title }))
  return result.value
}

/** The transaction body of one report, de-duplicated by the unique key. 一次反馈的事务体，由唯一键去重。 */
async function reportCore(
  deps: PluginFeedbackDeps, manager: EntityManager, reporter: string, input: FeedbackInput,
): Promise<FeedbackView> {
  const offer = await readOffer(manager, input.offerName)
  if (offer === undefined) throw refuse('GAME_NOT_FOUND', `no plugin offer ${input.offerName}`, { offerName: input.offerName })
  const duplicate = await existingReport(manager, input, reporter)
  if (duplicate !== undefined) return feedbackViewOf(duplicate)
  const now = deps.now()
  const shared = input.public === true
  const row: PluginFeedbackEntity = {
    id: deps.newId('feedback'), offer_name: input.offerName, version: input.version, reporter,
    author_person: offer.author_person, run_id: input.runId, trial_id: input.trialId ?? '', kind: input.kind,
    title: input.title, body: input.body, status: 'open', resolution: '', visibility: shared ? 'public' : 'private',
    shared_at: shared ? now : 0, create_time: now, update_time: now,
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

/** Require the offer to have a passing test case for this version before it may be resolved. 解决前要求该商品该版本存在通过的测试案例。 */
async function requirePassingCase(manager: EntityManager, offerName: string, version: string): Promise<void> {
  const cases = await manager.getRepository(PluginTestCaseSchema).findBy({ offer_name: offerName, version, status: 'pass' })
  if (cases.length === 0) {
    throw refuse('GAME_CONFLICT', `feedback of ${offerName}@${version} has no passing test case`, { offerName, version })
  }
}

/** The author-only lifecycle actions. 仅作者可用的生命周期动作。 */
export type FeedbackAction = 'ack' | 'resolve' | 'close'

/**
 * Move one report through its author-only lifecycle. Acknowledging and closing are
 * idempotent; resolving requires a passing test case for the offer version.
 * 把一条反馈推进作者专属生命周期。确认与关闭幂等；解决要求该商品版本有通过测试案例。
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
  if (action === 'resolve') await requirePassingCase(manager, row.offer_name, row.version)
  const status = nextStatusOf(row.status, action)
  const next: PluginFeedbackEntity = {
    ...row, status, resolution: resolution === '' ? row.resolution : resolution, update_time: now,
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

/** List one offer's public reports, newest first; private reports stay private. 列出一个商品的公开反馈，新的在前；私有保持私有。 */
export async function publicFeedbackOf(manager: EntityManager, offerName: string): Promise<readonly FeedbackView[]> {
  const rows = await manager.getRepository(PluginFeedbackSchema).findBy({ offer_name: offerName, visibility: 'public' })
  return rows.map(feedbackViewOf).sort((left, right) => right.createTime - left.createTime)
}
