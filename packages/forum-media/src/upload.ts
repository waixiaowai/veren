/**
 * Media uploads: images and attachments, each through its own policy.
 *
 * Two paths, on purpose. An image is sniffed and stored for a public URL, with no
 * ledger row and no billing — glossary.md draws that line explicitly ("附件与图片
 * 不同：图片走图片上传，不参与计费"). An attachment is whitelisted by extension, capped
 * by size and count, recorded in the ledger and later billed on download.
 *
 * 媒体上传：图片与附件，各自走自己的策略。
 *
 * 刻意两条路径。图片被嗅探后存为公开地址，没有账本行也不计费——glossary.md 明确划了这条线（「附件与图片不同：
 * 图片走图片上传，不参与计费」）。附件按扩展名白名单、受大小与数量上限约束、记入账本、日后下载时计费。
 *
 * @module @veren/forum-media/upload
 */

import type { ConfigService } from '@veren/forum-config'
import {
  asAttachmentId, domainError,
  type AttachmentId, type MemberId, type Timestamp,
} from '@veren/forum-domain'
import type { AttachmentRow, MediaDeps } from './ports.ts'
import {
  assertDownloadScore, assertExtensionAllowed, assertFileName, assertSizeWithin, sniffImageType,
} from './policy.ts'

/** What an upload produced, before any binding. 上传产生的成果，尚未绑定。 */
export interface UploadedImage {
  readonly url: string
  readonly key: string
}

/** An uploaded attachment as the upload response reports it. 上传响应所报告的附件。 */
export interface UploadedAttachment {
  readonly id: AttachmentId
  readonly fileName: string
  readonly fileSize: number
  readonly fileType: string
  readonly downloadScore: number
  readonly url: string
}

/** The seams an upload needs. 上传所需的接缝。 */
export interface UploadDeps extends MediaDeps {
  readonly config: ConfigService
  /** Current epoch milliseconds. 当前毫秒时间戳。 */
  readonly now: () => Timestamp
}

/**
 * Upload one image.
 *
 * The declared type is ignored entirely: the bytes decide, and a payload that is
 * not a recognised image is refused rather than stored under a guess.
 * 上传一张图片。声明类型被完全忽略：由字节决定，无法识别的载荷被拒绝而不是按猜测存下。
 * @param deps - storage, configuration and clock.
 * @param input - who uploads what.
 * @returns the stored URL and key.
 * @throws ForumError - generic when the size cap is exceeded or the bytes are not an image.
 */
export async function uploadImage(
  deps: UploadDeps,
  input: { readonly memberId: MemberId; readonly fileName: string; readonly bytes: Uint8Array },
): Promise<UploadedImage> {
  const snapshot = await deps.config.snapshot()
  assertFileName(input.fileName)
  assertSizeWithin(input.bytes.length, snapshot.attachment.maxSizeMB)
  const contentType = sniffImageType(input.bytes)
  if (contentType === undefined) throw domainError('只允许上传图片文件', { field: 'file' })
  const stored = await deps.driver.put({
    fileName: input.fileName, contentType, size: input.bytes.length, bytes: input.bytes,
  })
  return { url: stored.url, key: stored.key }
}

/**
 * Upload one attachment.
 *
 * The count limit is enforced by the caller at binding time, because an upload
 * has no topic yet; the whitelist, the size cap and the score are enforced here,
 * where the bytes are.
 * 上传一个附件。数量上限由调用方在绑定阶段执行，因为上传时还没有话题；白名单、大小上限与积分在这里执行，因为
 * 字节在这里。
 * @param deps - storage, ledger, configuration and clock.
 * @param input - who uploads what, and what it will cost to download.
 * @returns the stored attachment row's view.
 * @throws ForumError - generic for a refused extension, size, name or score.
 */
export async function uploadAttachment(
  deps: UploadDeps,
  input: {
    readonly memberId: MemberId
    readonly fileName: string
    readonly id: string
    readonly bytes: Uint8Array
    readonly downloadScore?: number | undefined
    readonly contentType: string
  },
): Promise<UploadedAttachment> {
  const snapshot = await deps.config.snapshot()
  if (!snapshot.attachment.enabled) throw domainError('本站未开启附件功能')
  const downloadScore = assertUploadShape(input, snapshot.attachment.allowedTypes, snapshot.attachment.maxSizeMB)

  const stored = await deps.driver.put({
    fileName: input.fileName,
    contentType: input.contentType,
    size: input.bytes.length,
    bytes: input.bytes,
  })
  const row = await deps.attachments.insert(attachmentRowOf(input, stored, downloadScore))
  return {
    id: row.id,
    fileName: row.fileName,
    fileSize: row.fileSize,
    fileType: row.fileType,
    downloadScore: row.downloadScore,
    url: row.fileUrl,
  }
}

/** What one upload request carries, as the checks and the row both read it. 一次上传请求携带的事实，供检查与行共同读取。 */
interface UploadShape {
  readonly memberId: MemberId
  readonly fileName: string
  readonly id: string
  readonly bytes: Uint8Array
  readonly downloadScore?: number | undefined
  readonly contentType: string
}

/**
 * Refuse an upload that breaks the site's rules, answering the price it will carry.
 *
 * Every check runs before the driver writes a byte: a refused upload leaves no orphan object in
 * storage, which is the whole reason this is separate from the write.
 * 拒绝不合站点规则的上传，并给出它将携带的价格。每一项检查都在驱动写入任何字节之前运行：被拒的上传不会在存储里留下
 * 孤儿对象，而这正是它与写入分开的全部理由。
 * @param input - the upload request.
 * @param allowedTypes - the extensions the site accepts.
 * @param maxSizeMB - the largest accepted upload, in megabytes.
 * @returns the download price.
 */
function assertUploadShape(input: UploadShape, allowedTypes: readonly string[], maxSizeMB: number): number {
  assertFileName(input.fileName)
  assertExtensionAllowed(input.fileName, allowedTypes)
  assertSizeWithin(input.bytes.length, maxSizeMB)
  const downloadScore = input.downloadScore ?? 0
  assertDownloadScore(downloadScore)
  return downloadScore
}

/**
 * Project one upload onto the stored attachment row.
 * @param input - the upload request.
 * @param stored - where the driver put the bytes.
 * @param downloadScore - the price the checks settled.
 * @returns the row.
 */
function attachmentRowOf(
  input: UploadShape,
  stored: { readonly url: string, readonly key: string },
  downloadScore: number,
): AttachmentRow {
  return {
    id: asAttachmentId(input.id),
    topicId: null,
    uploaderId: input.memberId,
    fileName: input.fileName,
    fileUrl: stored.url,
    fileType: input.contentType,
    fileSize: input.bytes.length,
    downloadScore,
    downloadCount: 0,
    status: 'active',
    storageKey: stored.key,
  }
}

/**
 * Allow only the uploader to change an attachment's download price.
 *
 * permissions.md grants "修改下载积分" to 附件上传者本人 and nobody else, so an
 * operator cannot quietly make someone else's file expensive.
 * 只允许上传者本人修改附件的下载积分。permissions.md 把「修改下载积分」给到附件上传者本人且不给别人，因此运营者
 * 不能悄悄把别人的文件变贵。
 * @param deps - the ledger seam.
 * @param input - who is changing which attachment's price.
 * @returns the updated row.
 * @throws ForumError - `2` when the member is not the uploader.
 */
export async function updateDownloadScore(
  deps: MediaDeps,
  input: { readonly memberId: MemberId; readonly attachmentId: AttachmentId; readonly downloadScore: number },
): Promise<void> {
  assertDownloadScore(input.downloadScore)
  const row = await deps.attachments.find(input.attachmentId)
  if (row === undefined || row.status !== 'active') throw domainError('附件不存在或已删除')
  if (row.uploaderId !== input.memberId) throw domainError('只能修改自己上传的附件')
  await deps.attachments.setDownloadScore(input.attachmentId, input.downloadScore)
}
