/**
 * 投递前的媒体可用性闸门（media.md 业务规则 3 / M3）：只有 `ready` 的素材才可投递。
 * 处理中、失败、已删、或库里根本不存在的引用，一律按渠道拒绝并把原因说清。
 * The readiness gate before delivery (media.md rule 3 / M3): only `ready` assets
 * may be delivered. A processing, failed, deleted or unknown reference refuses
 * the channel with a sentence that says which.
 * @module @veren/postiz/media/readiness
 */
import { DomainError } from '../domain/errors.ts'
import type { MediaRef } from '../domain/contract.ts'
import type { PublishingStorage } from '../store/store.ts'
import type { MediaRow } from '../store/rows.ts'

/** 一个媒体引用的判定 / one media reference's verdict */
export interface MediaReadiness {
  readonly path: string
  readonly ok: boolean
  readonly reason?: string
}

/**
 * 判定一组媒体引用。素材按 `path` 在库里找；找不到即"未知引用"。
 * Judges a set of media references: each is found in the library by its `path`;
 * a miss is an unknown reference.
 */
export function judgeMediaRefs(store: PublishingStorage, refs: readonly MediaRef[]): MediaReadiness[] {
  const assets = store.media()
  return refs.map((ref) => {
    const asset = assets.find((row) => row.path === ref.path)
    return verdictOf(ref.path, asset)
  })
}

/** 单个引用的判定 / one reference's verdict */
function verdictOf(path: string, asset: MediaRow | undefined): MediaReadiness {
  if (asset === undefined) return { path, ok: false, reason: `媒体 ${path} 不在素材库里（可能已被删除或从未上传）` }
  if (asset.deletedAt !== undefined) return { path, ok: false, reason: `媒体 ${asset.name} 已删除，请重新上传` }
  if (asset.status === 'processing') return { path, ok: false, reason: `媒体 ${asset.name} 仍在处理中，处理完成后才能投递` }
  if (asset.status === 'error') return { path, ok: false, reason: `媒体 ${asset.name} 处理失败：${asset.processingError ?? '原因未知'}` }
  return { path, ok: true }
}

/**
 * 投递/排期前的硬闸门：有任一引用不可用即抛 `MEDIA_INVALID`（携带逐条原因）。
 * 草稿不入闸门——设计允许把处理中的素材先存成草稿（M3）。
 * The hard gate before delivery/scheduling: any unusable reference throws
 * `MEDIA_INVALID` (with per-item reasons). Drafts skip the gate — the design lets
 * a processing asset be saved as a draft (M3).
 */
export function assertMediaReady(store: PublishingStorage, refs: readonly MediaRef[]): void {
  if (refs.length === 0) return
  const verdicts = judgeMediaRefs(store, refs)
  const refused = verdicts.filter((verdict) => !verdict.ok)
  if (refused.length === 0) return
  throw new DomainError('MEDIA_INVALID', {
    message: `媒体不可用：${refused.map((verdict) => verdict.reason ?? verdict.path).join('；')}`,
  })
}
