/**
 * Feedback visibility: the private report read for its reporter, the verified author and the
 * operator, the reporter-only public share, and the public list view that never carries the
 * run/trial identity. Sharing is idempotent: a second share returns the already public row.
 * 反馈可见性：报告者、该商品已认证作者与操作者才能读私有反馈；公开分享仅报告者可用且幂等；公开列表视图绝不
 * 携带运行/试用身份。
 *
 * @module @veren/game-character/plugin-feedback-access
 */

import type { EntityManager } from '@veren/orm'
import { AuthorClaimSchema, PluginFeedbackSchema, type PluginFeedbackEntity } from './entities.ts'
import { refuse } from './errors.ts'
import { feedbackOf } from './plugin-feedback.ts'
import { feedbackViewOf, type FeedbackView } from './plugin-feedback-model.ts'
import type { AtomicWriter } from './tx.ts'

/** Who reads a private feedback row. 谁在读取私有反馈行。 */
export interface FeedbackReader {
  readonly personId: string
  /** An operator may read any report. 操作者可读任何反馈。 */
  readonly canActForAny: boolean
}

/**
 * The public form of one report: no run id, no trial id, no workspace or log. The body and
 * title stay public because the reporter authorised sharing them when they made it public.
 * 反馈的公开形状：不含 run id、trial id、工作区或日志。正文与标题保持公开，因为报告者在公开时已授权分享它们。
 */
export interface PublicFeedbackView {
  readonly id: string
  readonly offerName: string
  readonly version: string
  readonly reporter: string
  readonly authorPerson: string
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

/** Project one stored report onto its public view, dropping the run identity. 把一条存储反馈投影为公开视图，去掉运行身份。 */
export function publicFeedbackViewOf(row: PluginFeedbackEntity): PublicFeedbackView {
  return {
    id: row.id, offerName: row.offer_name, version: row.version, reporter: row.reporter,
    authorPerson: row.author_person, kind: row.kind, title: row.title, body: row.body,
    status: row.status, resolution: row.resolution, visibility: row.visibility,
    fixedVersion: row.fixed_version, sharedAt: Number(row.shared_at), createTime: Number(row.create_time),
  }
}

/** List one offer's public reports, newest first, in the run-free public shape. 列出一个商品的公开反馈，新的在前，使用不含运行的公开形状。 */
export async function publicFeedbackOf(manager: EntityManager, offerName: string): Promise<readonly PublicFeedbackView[]> {
  const rows = await manager.getRepository(PluginFeedbackSchema).findBy({ offer_name: offerName, visibility: 'public' })
  return rows.map(publicFeedbackViewOf).sort((left, right) => right.createTime - left.createTime)
}

/** Whether one person is the verified author of one offer. 某人是否是该商品的已认证作者。 */
async function isVerifiedAuthorOf(manager: EntityManager, offerName: string, personId: string): Promise<boolean> {
  const claim = await manager.getRepository(AuthorClaimSchema).findOneBy({ package_name: offerName })
  return claim !== undefined && claim.status === 'verified' && claim.person_id === personId
}

/**
 * Read one report as its reporter, the offer's verified author or an operator; anyone else gets
 * 403. The check is a read, so it never mutates the report.
 * 以报告者、该商品已认证作者或操作者身份读一条反馈；其他人得到 403。该检查是只读的，绝不改动反馈。
 * @param manager - the transaction/manager.
 * @param feedbackId - the report.
 * @param reader - the authenticated reader.
 * @returns the full report view.
 */
export async function privateFeedbackOf(
  manager: EntityManager, feedbackId: string, reader: FeedbackReader,
): Promise<FeedbackView> {
  const row = await feedbackOf(manager, feedbackId)
  if (row === undefined) throw refuse('GAME_NOT_FOUND', `no feedback ${feedbackId}`, { feedbackId })
  if (!reader.canActForAny && row.reporter !== reader.personId
    && !await isVerifiedAuthorOf(manager, row.offer_name, reader.personId)) {
    throw refuse('GAME_NOT_OWNER', `${reader.personId} may not read feedback ${feedbackId}`, {
      feedbackId, actor: reader.personId,
    })
  }
  return feedbackViewOf(row)
}

/** The dependencies a share needs. 一次公开分享所需的依赖。 */
export interface FeedbackShareDeps {
  readonly writer: AtomicWriter
  readonly now: () => number
}

/**
 * Make one report public as its reporter, idempotently: a second share returns the already
 * public row without moving `sharedAt`, and another person is refused with 403.
 * 由报告者把一条反馈公开，幂等：第二次分享返回已公开行且不改 `sharedAt`，其他人以 403 拒绝。
 * @param deps - the writer and clock.
 * @param reporter - the acting person; must be the reporter.
 * @param feedbackId - the report.
 * @param requestId - the idempotency key.
 * @returns the shared report view.
 */
export async function shareFeedback(
  deps: FeedbackShareDeps, reporter: string, feedbackId: string, requestId: string,
): Promise<FeedbackView> {
  const result = await deps.writer.run({
    businessKey: requestId, kind: 'plugin-feedback-share', parts: [feedbackId], scope: `person:${reporter}`,
  }, async manager => {
    const row = await feedbackOf(manager, feedbackId)
    if (row === undefined) throw refuse('GAME_NOT_FOUND', `no feedback ${feedbackId}`, { feedbackId })
    if (row.reporter !== reporter) {
      throw refuse('GAME_NOT_OWNER', `${reporter} did not report ${feedbackId}`, { feedbackId, actor: reporter })
    }
    if (row.visibility === 'public') return feedbackViewOf(row)
    const now = deps.now()
    const next: PluginFeedbackEntity = { ...row, visibility: 'public', shared_at: now, update_time: now }
    await manager.getRepository(PluginFeedbackSchema).save(next)
    return feedbackViewOf(next)
  })
  return result.value
}
