/**
 * 投递作业体的共享工具：尝试账 guard、回执落定、错误落定与链条推进。
 * 每个函数 ≤30 行，供 runner / settle 两侑调用；"先账后投"的护栏在这里集中。
 * Shared job-body utilities: the attempt-ledger guard, receipt landing,
 * failure landing and chain advancement. Every function stays ≤30 lines; the
 * "ledger before delivery" guard concentrates here.
 * @module @veren/postiz/delivery/helpers
 */
import type { ChannelAdapter, MediaRef, PublishItem } from '../domain/contract.ts'
import type { ClassifiedFailure } from './classify.ts'
import { classifyDeliveryError } from './classify.ts'
import type { RunnerFaces } from './runner.ts'
import type { AttemptRow, IntegrationRow, PostRow } from '../store/rows.ts'
import type { PublishingStorage } from '../store/store.ts'

/** store 读取面（runner 的 faces 类型从这里走，避免互相拖家带口）/
 * the store read face (the runner's faces type rides through here) */
export type StoreFace = PublishingStorage

/** 渠道行（带 token）/ the integration row (with the token) */
export function integrationsOf(faces: RunnerFaces, integrationId: string): IntegrationRow | undefined {
  return faces.store.integrations().find((row) => row.id === integrationId)
}

/** 渠道不可用的稳定码 / the stable code for an unusable channel */
export function stateCodeOf(integration: IntegrationRow): string {
  return integration.state === 'REFRESH_NEEDED' ? 'RECONNECT_REQUIRED' : 'CHANNEL_DISABLED'
}

/** 组内链条子项（按落库时刻序 = 累积延迟序）/ the group's chain children (in stored moment order = cumulative-delay order) */
export function chainItemsOf(faces: RunnerFaces, rootId: string): PostRow[] {
  return faces.store.posts()
    .filter((row) => row.parentPostId === rootId && row.deletedAt === undefined)
    .sort((one, other) => one.publishAtUtc.localeCompare(other.publishAtUtc))
}

/** 内容项的通用投递形状 / the generic delivery shape of one item */
export function publishItemOf(row: PostRow): PublishItem {
  return {
    postId: row.id,
    content: row.content,
    media: row.media as readonly MediaRef[],
    settings: (row.settings ?? { __type: row.providerIdentifier }) as PublishItem['settings'],
  }
}

/**
 * 打开一次尝试：先写 running 账行（"活动已开始"的心跳），await 落盘后再投。
 * Opens one attempt: the `running` ledger row lands first (the "activity
 * started" heartbeat), awaited and persisted before the delivery.
 */
export async function beginAttempt(faces: RunnerFaces, item: PostRow, attemptNo: number): Promise<AttemptRow> {
  const attempt: AttemptRow = {
    attemptId: `${item.id}::${attemptNo}`,
    postId: item.id,
    attemptNo,
    startedAtUtc: faces.nowUtc(),
    outcome: 'running',
  }
  await faces.store.putAttempt(attempt)
  return attempt
}

/**
 * 结算一次尝试的账行；published 时回填平台标识与链接。
 * Settles one attempt's ledger row; on `published` it backfills the platform id and url.
 */
export function settleAttempt(
  faces: RunnerFaces,
  item: PostRow,
  attemptId: string,
  outcome: AttemptRow['outcome'],
  platformPostId?: string,
  releaseUrl?: string,
): Promise<void> {
  const attempt: AttemptRow = {
    attemptId,
    postId: item.id,
    attemptNo: attemptNumberOf(attemptId),
    startedAtUtc: faces.nowUtc(),
    outcome,
    platformPostId,
    releaseUrl,
  }
  return faces.store.putAttempt(attempt)
}

/** 账行 id → 序号（`<postId>::<n>`）/ the attempt id → its number */
function attemptNumberOf(attemptId: string): number {
  return Number.parseInt(attemptId.split('::')[1] ?? '1', 10) || 1
}

/** 尝试异常：分类 → 账行 → 错误账 → 状态落定 / one failed attempt: class → ledger → error row → state landing */
export async function failAttempt(
  faces: RunnerFaces,
  root: PostRow,
  integration: IntegrationRow,
  attemptId: string,
  error: unknown,
): Promise<void> {
  const classified = classifyDeliveryError(error)
  await settleAttempt(faces, root, attemptId, classified.classification === 'unknown' ? 'unconfirmed' : 'failed', undefined, undefined)
  await writeErrorRow(faces, root, integration, classified, error)
  await landFailure(faces, root, classified.code, classified.message)
}

/** 错误账追加：平台原文只进排查视图 / appends the failure ledger: the raw platform body only reaches diagnostics */
export async function writeErrorRow(
  faces: RunnerFaces,
  item: PostRow,
  integration: IntegrationRow,
  classified: ClassifiedFailure,
  error: unknown,
): Promise<void> {
  await faces.store.putPostError({
    id: `${item.id}::${faces.nowUtc()}`,
    organizationId: item.organizationId,
    postId: item.id,
    platform: item.providerIdentifier,
    classification: classified.classification,
    code: classified.code,
    message: classified.message.slice(0, 500),
    body: JSON.stringify({ raw: rawBodyOf(classified, error), integrationId: integration.id }),
    createdAt: faces.nowUtc(),
  })
}

/** 账里的原文：优先取适配器给的平台原文，其次才是异常文本 /
 * the ledger's raw text: the adapter's platform body first, the error text second */
function rawBodyOf(classified: ClassifiedFailure, error: unknown): string {
  return (classified.platformBody ?? String(error)).slice(0, 2000)
}

/** 失败落定：状态 ERROR + 失败原因 + 通知（不重试、不悬置）/
 * lands a failure: the ERROR state, the reason and a notification (no retry, never suspended) */
export async function landFailure(faces: RunnerFaces, root: PostRow, code: string, message: string): Promise<void> {
  await faces.notifyFailed(root, code, message)
  await markPostState(faces, root, 'ERROR', message)
}

/** 内容行状态落定 / lands a post state */
export function markPostState(faces: RunnerFaces, item: PostRow, state: PostRow['state'], error?: string): Promise<void> {
  return faces.store.putPost({ ...item, state, error })
}

/** 链条项回执落定 / lands one chain item's receipt */
export function settleChainItem(faces: RunnerFaces, item: PostRow, receipt: { platformPostId: string; releaseUrl: string }): Promise<void> {
  return faces.store.putPost({
    ...item,
    state: 'PUBLISHED',
    releaseId: receipt.platformPostId,
    releaseUrl: receipt.releaseUrl,
    publishedAt: faces.nowUtc(),
    error: undefined,
  })
}

/** 重复链推进：下一次发生走独立作业（scheduling 层绑定实现）/ the repeat chain advance: the next occurrence as an independent job (scheduling binds it) */
export function advanceRepeatOrSkip(faces: RunnerFaces, root: PostRow): Promise<boolean> {
  return faces.advanceRepeat(root, faces.nowUtc())
}

export type { ChannelAdapter }
