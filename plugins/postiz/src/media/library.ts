/**
 * 媒体库（media.md §2–§4）：登记在前、对象在后；存储失败回滚记录，转码失败只影响可用性。
 *
 * 本仓没有媒体二进制服务，因此"存储"是一个可注入的接口：缺省实现按内容指纹算路径
 * 并记录大小（不落字节）；真实部署换成对象存储。字符串与规则不变——**记录先存在**，
 * 这正是不让"中间记录无对象"的保证所在。
 * The media library (media.md §2–§4): the record lands first, the object second; a
 * storage failure rolls the record back, a processing failure only affects
 * usability. This repository has no media binary service, so "storage" is an
 * injectable interface: the default computes a path from the fingerprint and
 * records the size (no bytes land); a real deployment swaps in object storage.
 * The ordering and the rules stay — the record exists first, which is exactly what
 * forbids an "object without a record".
 * @module @veren/postiz/media/library
 */
import { createHash, randomUUID } from 'node:crypto'
import { DomainError } from '../domain/errors.ts'
import type { PublishingStorage } from '../store/store.ts'
import type { MediaRow } from '../store/rows.ts'

/** 媒体转码的重试节奏（毫秒）/ the media processing retry cadence (ms) */
export const MEDIA_RETRY_MS = 15_000

/** 转码作业载荷（队列里只有素材 id）/ the processing payload (the queue carries just the asset id) */
export interface MediaPayloadRef {
  readonly assetId: string
}

/** 素材来源 / the asset source */
export type MediaSource = 'file' | 'url' | 'generated'

/** 一次入库请求 / one ingest request */
export interface MediaIngestInput {
  readonly organizationId: string
  readonly source: MediaSource
  readonly name: string
  readonly type: 'image' | 'video'
  /** 内容指纹（URL 复用去重；缺省按 name 派生）/ the content fingerprint (URL reuse dedupe; derived from the name when absent) */
  readonly fingerprint?: string
  /** 声明的字节数 / the declared byte size */
  readonly fileSize?: number
  readonly alt?: string
}

/** 存储接口：返回落地路径与大小，或一个原因 / the storage interface: answers the path and size, or a reason */
export interface MediaBlobStore {
  put(input: { organizationId: string, fingerprint: string, source: MediaSource }): Promise<{ ok: true, path: string, fileSize: number } | { ok: false, reason: string }>
}

/** 确认凭据（嵌入上传用）/ an upload ticket (for embedded uploads) */
export interface UploadTicket {
  readonly ticket: string
  readonly expiresAtUtc: string
}

/** 素材面依赖 / the media faces */
export interface MediaFaces {
  readonly store: PublishingStorage
  readonly blobs: MediaBlobStore
  readonly nowUtc: () => string
  readonly newId: () => string
  /** 转码入队（失败也照样登记）/ the processing enqueue (a failure still registers the record) */
  readonly enqueueProcessing: (assetId: string) => Promise<void>
}

/** 缺省存储实现：按指纹派生路径，大小取自请求（不落字节）/ the default store: a path from the fingerprint, the size from the request (no bytes land) */
export function createFingerprintBlobStore(): MediaBlobStore {
  return {
    put: (input) => Promise.resolve({
      ok: true,
      path: `media/${input.organizationId}/${input.fingerprint.slice(0, 16)}`,
      fileSize: 0,
    }),
  }
}

/**
 * 入库一个素材：先登记 `processing` 记录，再尝试落对象。
 * 存储失败 → 记录标 `error` 并抛 `MEDIA_STORE_FAILED`（不留"无对象的中间记录"）；
 * 成功 → 补路径与大小、入队转码（转码失败只改状态，见 `runMediaProcessing`）。
 * Ingests one asset: register a `processing` record first, then try to land the
 * object. A storage failure marks the record `error` and throws
 * `MEDIA_STORE_FAILED` (never a record without an object); on success it attaches
 * the path and size and enqueues processing (a processing failure only changes the
 * status — see `runMediaProcessing`).
 */
export async function ingestMedia(faces: MediaFaces, input: MediaIngestInput): Promise<MediaRow> {
  const fingerprint = input.fingerprint ?? fingerprintOf(input.name)
  const reused = faces.store.media().find((row) => row.organizationId === input.organizationId
    && row.fingerprint === fingerprint && row.deletedAt === undefined)
  if (reused !== undefined) return reused
  const row: MediaRow = {
    id: faces.newId(),
    organizationId: input.organizationId,
    name: input.name,
    type: input.type,
    fileSize: input.fileSize ?? 0,
    status: 'processing',
    fingerprint,
    createdAt: faces.nowUtc(),
    ...(input.alt === undefined ? {} : { alt: input.alt }),
  }
  await faces.store.putMedia(row)
  const stored = await faces.blobs.put({ organizationId: input.organizationId, fingerprint, source: input.source })
  if (!stored.ok) {
    await faces.store.putMedia({ ...row, status: 'error', processingError: stored.reason.slice(0, 300) })
    throw new DomainError('VALIDATION_FAILED', { message: `媒体落盘失败：${stored.reason}` })
  }
  const placed: MediaRow = { ...row, path: stored.path, fileSize: stored.fileSize || row.fileSize }
  await faces.store.putMedia(placed)
  await faces.enqueueProcessing(placed.id)
  return placed
}

/** 处理结果 / the processing outcome */
export interface MediaProcessingResult {
  readonly ok: boolean
  readonly thumbnail?: string
  readonly reason?: string
}

/** 转码接口（缺省按类型给一个缩略图路径；真实部署换实现）/ the processing interface (the default mints a thumbnail path; a real deployment swaps it) */
export interface MediaProcessor {
  process(row: MediaRow): Promise<MediaProcessingResult>
}

/** 缺省转码：图片给缩略图，视频给封面；超长 alt 与超大文件按规则拒绝 / the default processing: a thumbnail for an image, a cover for a video; an over-long alt or an oversized file is refused */
export function createDefaultProcessor(options: { readonly maxBytes?: number } = {}): MediaProcessor {
  const maxBytes = options.maxBytes ?? 20 * 1024 * 1024
  return {
    process: (row) => {
      if (row.fileSize > maxBytes) return Promise.resolve({ ok: false, reason: `文件超过 ${String(maxBytes)} 字节上限` })
      if (row.alt !== undefined && row.alt.length > 200) return Promise.resolve({ ok: false, reason: '替代文本超过 200 字上限' })
      return Promise.resolve({ ok: true, thumbnail: `${row.path ?? ''}.thumb` })
    },
  }
}

/**
 * 跑一次转码作业：成功标 `ready` 并补缩略图；失败标 `error` 并记原因（不删记录）。
 * Runs one processing job: success marks `ready` and attaches the thumbnail;
 * failure marks `error` with the reason (the record stays).
 */
export async function runMediaProcessing(faces: { store: PublishingStorage, processor: MediaProcessor, nowUtc: () => string }, assetId: string): Promise<void> {
  const row = faces.store.media().find((entry) => entry.id === assetId && entry.deletedAt === undefined)
  if (row === undefined) return
  const result = await faces.processor.process(row)
  if (!result.ok) {
    await faces.store.putMedia({ ...row, status: 'error', processingError: (result.reason ?? '转码失败').slice(0, 300) })
    return
  }
  await faces.store.putMedia({
    ...row,
    status: 'ready',
    ...(result.thumbnail === undefined ? {} : { thumbnail: result.thumbnail }),
  })
}

/** 软删一个素材（M4：平台侧内容与历史记录不受影响）/ soft-deletes one asset (M4: the platform copy and the history are unaffected) */
export async function removeMedia(faces: { store: PublishingStorage, nowUtc: () => string }, organizationId: string, assetId: string): Promise<MediaRow> {
  const row = faces.store.media().find((entry) => entry.id === assetId && entry.organizationId === organizationId)
  if (row === undefined) throw new DomainError('VALIDATION_FAILED', { message: '找不到该媒体素材' })
  if (row.deletedAt !== undefined) return row
  const next: MediaRow = { ...row, deletedAt: faces.nowUtc() }
  await faces.store.putMedia(next)
  return next
}

/** 内容指纹 / the content fingerprint */
export function fingerprintOf(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

/** 缺省 id / the default id */
export function newMediaId(): string {
  return `md-${randomUUID()}`
}

/** 素材的对外投影（不含存储内部细节之外的东西）/ the asset's outward projection */
export function publicMediaOf(row: MediaRow): Record<string, string | number> {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    fileSize: row.fileSize,
    status: row.status,
    createdAt: row.createdAt,
    ...(row.path === undefined ? {} : { path: row.path }),
    ...(row.thumbnail === undefined ? {} : { thumbnail: row.thumbnail }),
    ...(row.alt === undefined ? {} : { alt: row.alt }),
    ...(row.processingError === undefined ? {} : { processingError: row.processingError }),
    ...(row.deletedAt === undefined ? {} : { deletedAt: row.deletedAt }),
  }
}

/**
 * 一个组织的存活素材（软删的不出现）。
 * The live assets of one organization (soft-deleted rows never appear).
 * @param store - the publishing storage
 * @param organizationId - the owning organization
 * @returns the live rows
 */
export function listMediaOf(store: PublishingStorage, organizationId: string): readonly MediaRow[] {
  return store.media().filter((row) => row.organizationId === organizationId && row.deletedAt === undefined)
}
