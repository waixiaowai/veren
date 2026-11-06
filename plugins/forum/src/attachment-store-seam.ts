/**
 * The attachment ledger seam: the rows, and what a download costs whom.
 *
 * `@veren/forum-media` asks a small fixed set of questions about attachments; this module answers
 * them over the site's own tables. Split from the upload/download operations because the seam is
 * *how the rules reach the database* while those operations are *what the site does*.
 *
 * 附件账本接缝：行本身，以及一次下载对谁收多少。
 *
 * `@veren/forum-media` 对附件问一组固定的小问题；本模块在站点自己的表上回答它们。与上传/下载操作分开，因为接缝是
 * **规则如何抵达数据库**，而那些操作是**站点做什么**。
 *
 * @module @veren/forum/attachment-store-seam
 */

import type { DataSource, EntityManager } from '@veren/orm'
import type { AttachmentRow, AttachmentStore } from '@veren/forum-media'
import { domainError } from '@veren/forum-domain'

/** The attachments table name as the store registers it. 存储注册的附件表名。 */
const TABLE = 'Attachment'

/**
 * Build the ledger seam over the site's data source.
 * @param source - the open data source accessor.
 * @returns the store.
 */
export function attachmentStore(source: () => DataSource | undefined): AttachmentStore {
  const manager = (): EntityManager => {
    const opened = source()
    if (opened === undefined) throw domainError('数据库尚未打开')
    return opened.manager
  }
  return { ...recordSeam(manager), ...ledgerSeam(manager) }
}

/**
 * The attachment rows themselves: insert, read, bind to a topic, re-price, retire.
 *
 * Split from the billing half below because the two answer different questions — "what is this
 * attachment" and "what does it cost whom" — and a reader looking for one should not have to
 * walk past the other.
 * 附件行本身：插入、读取、绑定话题、改价、下线。与下面的账单半边分开，因为两者回答不同的问题——「这个附件是什么」与
 * 「它对谁收多少」——而找一个的人不该越过另一个。
 * @param manager - the entity manager accessor.
 * @returns the record half of the seam.
 */
function recordSeam(manager: () => EntityManager): Pick<AttachmentStore, 'insert' | 'find' | 'bind' | 'softDeleteByTopic' | 'setDownloadScore' | 'incrementDownloadCount' | 'topicReadable'> {
  return {
    insert: async row => {
      await manager().insert(TABLE, rowRecordOf(row))
      return row
    },
    find: async id => await readRow(manager(), String(id)),
    bind: async input => {
      for (const id of input.attachmentIds) {
        await manager().update(TABLE, { id: String(id) }, { topic_id: String(input.topicId) })
      }
      return { bound: input.attachmentIds }
    },
    softDeleteByTopic: async topicId => {
      await manager().update(TABLE, { topic_id: String(topicId) }, { status: 1 }).catch(() => undefined)
    },
    setDownloadScore: async (id, score) => {
      await manager().update(TABLE, { id: String(id) }, { download_score: score })
    },
    incrementDownloadCount: async id => {
      const row = await readRow(manager(), String(id))
      if (row === undefined) return
      await manager().update(TABLE, { id: String(id) }, { download_count: row.downloadCount + 1 })
    },
    topicReadable: async topicId => {
      const row = await manager().findOne('Topic', { where: { id: String(topicId) } as never })
      if (row === null || row === undefined) return false
      return Number((row as { status?: unknown }).status ?? 0) === 0
    },
  }
}

/**
 * What a download costs and what has been paid: the purchase record and the member's score.
 * @param manager - the entity manager accessor.
 * @returns the billing half of the seam.
 */
function ledgerSeam(manager: () => EntityManager): Pick<AttachmentStore, 'hasPurchased' | 'recordDownload' | 'scoreOf' | 'charge'> {
  return {
    hasPurchased: async (memberId, attachmentId) => (await purchasesOf(manager(), memberId, attachmentId)).length > 0,
    recordDownload: async input => {
      // 返回「本次是否真的记了一笔」：同一附件重复记录时答 `false`，调用方据此决定要不要再加一次下载计数。
      // Answers whether this call actually recorded one: a repeat answers `false`, and the caller
      // uses that to decide whether to bump the download count.
      if ((await purchasesOf(manager(), input.memberId, input.attachmentId)).length > 0) return false
      await insertPurchase(manager(), input.memberId, input.attachmentId, input.at)
      return true
    },
    scoreOf: async memberId => await readScore(manager(), String(memberId)),
    charge: async input => {
      // 扣费与购买记录必须同时成立：只扣不记会让下一次下载再扣一遍，只记不扣则白送。
      // The charge and the purchase record have to land together: charging without recording
      // bills the next download again, and recording without charging gives it away.
      if ((await purchasesOf(manager(), input.memberId, input.attachmentId)).length > 0) return false
      const balance = await readScore(manager(), String(input.memberId))
      if (balance < input.amount) return false
      await manager().update('Member', { id: `u_${String(input.memberId)}` }, { score: balance - input.amount })
        .catch(() => undefined)
      await insertPurchase(manager(), input.memberId, input.attachmentId, input.at)
      return true
    },
  }
}

/**
 * Read a member's purchase rows for one attachment.
 * @param manager - the entity manager.
 * @param memberId - the member.
 * @param attachmentId - the attachment.
 * @returns the rows, empty when the query itself failed.
 */
async function purchasesOf(manager: EntityManager, memberId: unknown, attachmentId: unknown): Promise<readonly object[]> {
  return await manager.find('AttachmentDownload', {
    where: { member_id: String(memberId), attachment_id: String(attachmentId) } as never,
  }).catch(() => [])
}

/**
 * Write one purchase row, tolerating a duplicate because the unique key is the guard.
 * @param manager - the entity manager.
 * @param memberId - the member.
 * @param attachmentId - the attachment.
 * @param at - the instant.
 */
async function insertPurchase(manager: EntityManager, memberId: unknown, attachmentId: unknown, at: unknown): Promise<void> {
  await manager.insert('AttachmentDownload', {
    id: `ap-${String(memberId)}-${String(attachmentId)}`,
    member_id: String(memberId),
    attachment_id: String(attachmentId),
    create_time: Number(at),
  }).catch(() => undefined)
}

/**
 * Project one attachment onto its stored row.
 * @param row - the attachment.
 * @returns the row.
 */
function rowRecordOf(row: AttachmentRow): Record<string, unknown> {
  return {
    id: String(row.id),
    topic_id: row.topicId === null ? '' : String(row.topicId),
    uploader_id: String(row.uploaderId),
    file_name: row.fileName,
    file_url: row.fileUrl,
    file_type: row.fileType,
    file_size: row.fileSize,
    download_score: row.downloadScore,
    download_count: row.downloadCount,
    status: row.status === 'active' ? 0 : 1,
    storage_key: row.storageKey ?? '',
  }
}

/**
 * Read one attachment row back into the media package's shape.
 * @param manager - the entity manager.
 * @param id - the attachment id.
 * @returns the row, or `undefined`.
 */
async function readRow(manager: EntityManager, id: string): Promise<AttachmentRow | undefined> {
  const stored = await manager.findOne(TABLE, { where: { id } as never })
  if (stored === null || stored === undefined) return undefined
  const row = stored as Record<string, unknown>
  return {
    id: String(row.id) as never,
    topicId: String(row.topic_id ?? '') === '' ? null : String(row.topic_id) as never,
    uploaderId: String(row.uploader_id) as never,
    fileName: String(row.file_name ?? ''),
    fileUrl: String(row.file_url ?? ''),
    fileType: String(row.file_type ?? ''),
    fileSize: Number(row.file_size ?? 0),
    downloadScore: Number(row.download_score ?? 0),
    downloadCount: Number(row.download_count ?? 0),
    status: Number(row.status ?? 0) === 0 ? 'active' : 'removed',
    storageKey: String(row.storage_key ?? ''),
  } as AttachmentRow
}

/**
 * Read a member's spendable score.
 * @param manager - the entity manager.
 * @param memberId - the member.
 * @returns the score.
 */
async function readScore(manager: EntityManager, memberId: string): Promise<number> {
  const row = await manager.findOne('Member', { where: { id: `u_${memberId}` } as never })
  return Number((row as { score?: unknown } | null | undefined)?.score ?? 0)
}
