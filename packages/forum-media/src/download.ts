/**
 * Uploads and billed downloads.
 *
 * media.md's key decisions are the shape of this file: **先鉴权再出地址** (the URL is
 * never handed to someone who has not paid), **扣分与下载记录同事务** (no charge
 * without a receipt), and **扩展名白名单由配置给出** (default deny). The download
 * path is ordered so a member can never be charged and then told the file is gone
 * — the topic and attachment are checked before the charge, not after.
 *
 * 上传与计费下载。
 *
 * media.md 的关键决策就是本文件的形状：**先鉴权再出地址**（地址绝不交给还没付钱的人）、**扣分与下载记录
 * 同事务**（没有凭据的扣费不存在）、**扩展名白名单由配置给出**（默认拒绝）。下载路径的顺序保证成员绝不会在
 * 被扣钱之后才被告知文件不存在——话题与附件在扣费之前检查，而不是之后。
 *
 * @module @veren/forum-media/download
 */

import type { ConfigService } from '@veren/forum-config'
import {
  asAttachmentId, asTopicId, domainError,
  type AttachmentId, type MemberId, type Timestamp, type TopicId,
} from '@veren/forum-domain'
import type { AttachmentStore } from './ports.ts'

/** The seams a billed download needs. 计费下载所需的接缝。 */
export interface DownloadDeps {
  readonly store: AttachmentStore
  readonly config: ConfigService
  /** Current epoch milliseconds. 当前毫秒时间戳。 */
  readonly now: () => Timestamp
}

/** Where a permitted download points. 一次被允许的下载指向何处。 */
export interface DownloadGrant {
  /** The storage URL the response should redirect to. 响应应重定向到的存储地址。 */
  readonly url: string
  /** Whether points changed hands for this download. 本次下载是否发生了积分变动。 */
  readonly charged: number
}

/**
 * Authorise and settle one attachment download.
 *
 * The check order (media.md §4) is: attachment exists and is active → its topic
 * is still readable → already purchased → free or own → charge. Every branch but
 * the last needs no transaction, which is why a repeat download cannot double
 * charge: the purchase record short-circuits before the charge is attempted.
 * 授权并结算一次附件下载。检查顺序（media.md §4）是：附件存在且生效 → 它的话题仍可读 → 已购买 → 免费或本人 →
 * 扣费。除最后一条外每个分支都不需要事务，这正是重复下载不会重复扣费的原因：购买记录在尝试扣费之前就短路了。
 * @param deps - store, configuration and clock.
 * @param input - who downloads what.
 * @returns the URL to redirect to and what it cost.
 * @throws ForumError - generic when the target is gone, the balance is short, or the member is not allowed.
 */
export async function downloadAttachment(
  deps: DownloadDeps,
  input: { readonly memberId: MemberId; readonly attachmentId: AttachmentId },
): Promise<DownloadGrant> {
  const found = await deps.store.find(input.attachmentId)
  if (found === undefined || found.status !== 'active') throw domainError('附件不存在或已删除')
  const attachment = found

  const readable = attachment.topicId === null
    ? false
    : await deps.store.topicReadable(asTopicId(attachment.topicId))
  if (!readable) throw domainError('附件不存在或已删除')

  const now = deps.now()
  if (await deps.store.hasPurchased(input.memberId, input.attachmentId)) {
    await deps.store.incrementDownloadCount(input.attachmentId)
    return { url: attachment.fileUrl, charged: 0 }
  }

  const free = attachment.uploaderId === input.memberId || attachment.downloadScore <= 0
  if (free) {
    await deps.store.recordDownload({ memberId: input.memberId, attachmentId: input.attachmentId, at: now })
    await deps.store.incrementDownloadCount(input.attachmentId)
    return { url: attachment.fileUrl, charged: 0 }
  }

  const balance = await deps.store.scoreOf(input.memberId)
  if (balance < attachment.downloadScore) throw domainError('积分不足，无法下载该附件', { field: 'downloadScore' })

  const charged = await deps.store.charge({
    memberId: input.memberId,
    attachmentId: input.attachmentId,
    amount: attachment.downloadScore,
    at: now,
  })
  // 并发的第二个请求会在扣费调用里发现购买记录已存在，因此这里按已购买处理而不是再扣一次。
  // A concurrent second request finds the purchase record already there, so it is
  // treated as already purchased rather than charged twice.
  await deps.store.incrementDownloadCount(input.attachmentId)
  return { url: attachment.fileUrl, charged: charged ? attachment.downloadScore : 0 }
}

/**
 * Brand a raw attachment id at the validating boundary.
 * @param raw - the raw id from a request.
 * @returns the branded id.
 */
export function asAttachment(raw: string): AttachmentId {
  return asAttachmentId(raw)
}

/**
 * Brand a raw topic id at the validating boundary.
 * @param raw - the raw id from a request.
 * @returns the branded id.
 */
export function asTopic(raw: string): TopicId {
  return asTopicId(raw)
}
