/**
 * The media module's storage seams: the binary driver and the attachment ledger.
 *
 * The driver is a seam rather than an implementation because media.md lists five
 * backends (local, Aliyun OSS, Tencent COS, AWS S3, S3-compatible) and the design
 * says exactly one is active at a time. Keeping it behind an interface means the
 * billing rules below never learn which one it is.
 *
 * 媒体模块的存储接缝：二进制驱动与附件账本。
 *
 * 驱动是接缝而不是实现，因为 media.md 列了五种后端（本地、阿里云 OSS、腾讯云 COS、AWS S3、兼容 S3），并规定
 * 同一时刻只启用一种。把它放在接口之后，意味着下面的计费规则永远不需要知道是哪一种。
 *
 * @module @veren/forum-media/ports
 */

import type { AttachmentId, MemberId, Timestamp, TopicId } from '@veren/forum-domain'

/** Bytes to store and what they claim to be. 要存储的字节及其声明的类型。 */
export interface UploadPayload {
  /** The file name as the member supplied it; the extension is what matters. 成员提供的文件名；关键在扩展名。 */
  readonly fileName: string
  /** Content sniffed from the bytes, not from the client's claim. 由字节嗅探出的类型，而非客户端的声明。 */
  readonly contentType: string
  readonly size: number
  /** The bytes themselves, already buffered by the transport. 字节本身，已由传输层缓冲。 */
  readonly bytes: Uint8Array
}

/** Where a stored object ended up. 已存对象的落点。 */
export interface StoredObject {
  /** Storage key, useful for deletion and diagnostics. 存储键，用于删除与诊断。 */
  readonly key: string
  /** Publicly reachable URL, already joined with the configured base URL. 可公开访问的地址，已拼上配置的基地址。 */
  readonly url: string
}

/** The binary backend. 二进制后端。 */
export interface StorageDriver {
  /**
   * Store one object.
   * @param payload - the bytes and their declared type.
   * @returns where it landed.
   */
  put(payload: UploadPayload): Promise<StoredObject>
  /**
   * Remove one object; removing something already gone is a no-op.
   * @param key - the storage key.
   */
  remove(key: string): Promise<void>
}

/** One attachment as the ledger keeps it. 账本保存的一个附件。 */
export interface AttachmentRow {
  readonly id: AttachmentId
  /** `null` until bound to a topic. 绑定话题前为 `null`。 */
  readonly topicId: TopicId | null
  readonly uploaderId: MemberId
  readonly fileName: string
  readonly fileUrl: string
  readonly fileType: string
  readonly fileSize: number
  /** Points charged on download; `0` means free. 下载所需积分；`0` 表示免费。 */
  readonly downloadScore: number
  readonly downloadCount: number
  readonly status: 'active' | 'deleted'
  /** Storage key, so a deletion can reach the object. 存储键，使删除能触达对象。 */
  readonly storageKey: string
}

/** What binding attachment ids to a topic did. 把附件绑定到话题做了什么。 */
export interface BindOutcome {
  readonly bound: readonly AttachmentId[]
}

/** The attachment ledger. 附件账本。 */
export interface AttachmentStore {
  /**
   * Insert one attachment row.
   * @param row - the row to store.
   * @returns the stored row.
   */
  insert(row: AttachmentRow): Promise<AttachmentRow>
  /**
   * Read one attachment.
   * @param id - the attachment id.
   * @returns the row, or `undefined`.
   */
  find(id: AttachmentId): Promise<AttachmentRow | undefined>
  /**
   * Bind attachments to a topic in one transaction.
   *
   * Refuses any attachment that does not exist, belongs to someone else, or is
   * already bound — the whole set fails, never a partial bind.
   * 在一个事务里把附件绑定到话题。任何不存在、不属于调用者、或已绑定的附件都会让整组失败，绝不部分绑定。
   * @param input - the binding instruction.
   * @returns what was bound.
   */
  bind(input: {
    readonly topicId: TopicId
    readonly uploaderId: MemberId
    readonly attachmentIds: readonly AttachmentId[]
  }): Promise<BindOutcome>
  /**
   * Soft-delete every active attachment of one topic, in the same transaction as
   * the topic's own deletion.
   * 在一个话题自身删除的同一个事务里，软删除它全部生效中的附件。
   * @param topicId - the topic being deleted.
   */
  softDeleteByTopic(topicId: TopicId): Promise<void>
  /**
   * Read whether a member already purchased an attachment.
   * @param memberId - the member.
   * @param attachmentId - the attachment.
   * @returns true when a purchase record exists.
   */
  hasPurchased(memberId: MemberId, attachmentId: AttachmentId): Promise<boolean>
  /**
   * Read whether a topic exists and is not deleted, which download requires.
   * @param topicId - the topic.
   * @returns true when the topic is still readable.
   */
  topicReadable(topicId: TopicId): Promise<boolean>
  /**
   * Read one member's points balance.
   * @param memberId - the member.
   * @returns the balance.
   */
  scoreOf(memberId: MemberId): Promise<number>
  /**
   * Charge a member and record the purchase in one transaction.
   *
   * The ledger entry and the purchase record must commit together, or a member
   * could be charged without a receipt and be charged again on the next try.
   * 在同一个事务里扣分并记录购买。流水与购买记录必须一起提交，否则成员可能被扣了钱却没有凭据，并在下次重试时
   * 再被扣一次。
   * @param input - the charge instruction.
   * @returns `true` when the charge happened, `false` when the purchase already existed.
   */
  charge(input: {
    readonly memberId: MemberId
    readonly attachmentId: AttachmentId
    readonly amount: number
    readonly at: Timestamp
  }): Promise<boolean>
  /**
   * Record a free download, which still needs a purchase record so the counter
   * does not count it twice.
   * @param input - the record instruction.
   * @returns `true` when the record was created.
   */
  recordDownload(input: {
    readonly memberId: MemberId
    readonly attachmentId: AttachmentId
    readonly at: Timestamp
  }): Promise<boolean>
  /**
   * Change an attachment's download price.
   * @param attachmentId - the attachment.
   * @param downloadScore - the new points cost.
   */
  setDownloadScore(attachmentId: AttachmentId, downloadScore: number): Promise<void>
  /**
   * Increment an attachment's download counter.
   * @param attachmentId - the attachment.
   */
  incrementDownloadCount(attachmentId: AttachmentId): Promise<void>
}

/** An id minter, so tests can pin ids and the host can use a random one. id 生成器，测试可钉住、宿主可随机。 */
export type MediaIdMinter = () => string

/** The whole media seam, as the upload and download paths consume it. 上传与下载路径消费的完整媒体接缝。 */
export interface MediaDeps {
  readonly driver: StorageDriver
  readonly attachments: AttachmentStore
}
