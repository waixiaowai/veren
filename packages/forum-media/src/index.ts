/**
 * The media module: byte intake, storage adaptation, and attachment billing.
 *
 * media.md gives this module one boundary — 它不决定内容能否发布 — and one failure
 * promise: 存储不可用时发布可以退化为纯文本，但附件功能不可用. Both hold here by
 * construction: nothing in this package touches a topic row except to read
 * whether it is still readable, and a driver failure propagates as a refusal
 * rather than as a half-written attachment.
 *
 * 媒体模块：字节接收、存储适配与附件计费。
 *
 * media.md 给本模块一条边界——它不决定内容能否发布——和一条失败承诺：存储不可用时发布可以退化为纯文本，但附件
 * 功能不可用。两者都由构造成立：本包除读取话题是否仍可读外不碰任何话题行，驱动失败以拒绝的形式传播，而不是
 * 半写一个附件。
 *
 * @module @veren/forum-media
 */

export type {
  AttachmentRow, AttachmentStore, BindOutcome, MediaDeps, MediaIdMinter, StorageDriver, StoredObject,
  UploadPayload,
} from './ports.ts'

export {
  assertDownloadScore, assertExtensionAllowed, assertFileName, assertSizeWithin, extensionOf,
  FILE_NAME_MAX_CHARS, sniffImageType,
} from './policy.ts'

export type { DownloadDeps, DownloadGrant } from './download.ts'
export { asAttachment, asTopic, downloadAttachment } from './download.ts'

export type { UploadDeps, UploadedAttachment, UploadedImage } from './upload.ts'
export { updateDownloadScore, uploadAttachment, uploadImage } from './upload.ts'

export { asAttachmentId, asTopicId } from '@veren/forum-domain'
