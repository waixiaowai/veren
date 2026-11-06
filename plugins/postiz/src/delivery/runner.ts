/**
 * 发布执行（delivery.md §2–§4 的作业体）：到点投递、异步回执推进、转发链、
 * 失败落定与未确认语义。
 * 防重复投递的唯一防线：尝试账里的"已开始"行——账有 running 行即绝不重投。
 * The delivery runner (the job body of delivery.md §2–§4): on-time delivery,
 * async-receipt advancement, the comment chain, failure landing and the
 * unconfirmed semantics. The only redelivery defense: the attempt ledger's
 * "started" row — with a `running` row present, delivery never repeats.
 * @module @veren/postiz/delivery/runner
 */
import { Later } from '@veren/effects'
import { classifyDeliveryError } from './classify.ts'
import { isAtOrBefore } from '../domain/time.ts'
import type { DeliveryPayload } from '../domain/inputs.ts'
import type { IntegrationRow, PostRow } from '../store/rows.ts'
import {
  beginAttempt, chainItemsOf, failAttempt, integrationsOf, landFailure,
  markPostState, publishItemOf, settleAttempt, settleChainItem, stateCodeOf, writeErrorRow,
} from './helpers.ts'
import { advance, advanceChain, settlePublished } from './settle-published.ts'
import type { ChannelContext } from '../domain/contract.ts'
/** 适配器调用上下文：自建实例地址随渠道行一起传给适配器 / the adapter call context: the custom instance url travels with the channel row */
function contextOf(integration: IntegrationRow): ChannelContext {
  return integration.instanceUrl === undefined ? {} : { instanceUrl: integration.instanceUrl }
}


/** 首记账节的暂缓粒度（毫秒）；触发延迟 ≤60s 的目标由此保证 / the first tick's deferment (ms); the ≤60s trigger-latency target rides on it */
export const TICK_DEFER_MS = 30_000
/** 异步处理查询预算（90 次 × 20s ≈ 30 分钟）/ the async-processing check budget (90 × 20s ≈ 30 minutes) */
export const MAX_PENDING_CHECKS = 90

/**
 * 重新入队一个载荷（改 stage 等于换载荷；同 kind+key 合并覆盖）。
 * Re-enqueues one payload (changing the stage means a new payload; the same
 * kind+key coalesces).
 */
export type Requeue = (payload: DeliveryPayload) => Promise<void>

/** 运行时依赖 / the runner's runtime faces */
export interface RunnerFaces {
  readonly store: import('./helpers.ts').StoreFace
  readonly adapterOf: (providerIdentifier: string) => import('../domain/contract.ts').ChannelAdapter | undefined
  readonly notifyPublished: (root: PostRow, receipt: { platformPostId: string; releaseUrl: string }) => Promise<void>
  readonly notifyFailed: (row: PostRow, code: string, message: string) => Promise<void>
  /** 重复链推进（scheduling 绑定；无重复返回 false）/ the repeat-chain advance (scheduling's binding; false = no repeat) */
  readonly advanceRepeat: (root: PostRow, publishedAtUtc: string) => Promise<boolean>
  /** 载荷重入队（stage 步进的关键）/ the payload requeue (the key to stage stepping) */
  readonly requeue: Requeue
  /**
   * 令牌刷新（C6：投递时未授权 → 刷新一次再试一次）。缺席表示该部署不做运行时刷新。
   * The token refresh (C6: refresh once and retry once on an unauthorized
   * response). Absent means the deployment performs no runtime refresh.
   */
  readonly refreshIntegration?: (integration: IntegrationRow) => Promise<{ readonly integration: IntegrationRow; readonly retryable: boolean }>
  readonly nowUtc: () => string
}

/**
 * 作业体总入口（effects 的 `deliver` handle）。
 * The job body's entry (effects' `deliver` handle).
 */
export async function runDeliveryJob(faces: RunnerFaces, payload: DeliveryPayload): Promise<void> {
  const root = liveRoot(faces, payload.rootPostId)
  if (root === undefined) return /* 内容已删：本行随处理成功删除 */
  /** 转发链载荷在根已 PUBLISHED 之后仍要跑（链是根的后续）；其余载荷只认 QUEUE */
  if (payload.stage === 'chain') return await stageChain(faces, root, payload)
  if (root.state !== 'QUEUE') return /* 已发布/草稿/失败/正在重排：不再投递 */
  switch (payload.stage) {
    case 'pending': return await stagePending(faces, root, payload)
    default: return await stageSend(faces, root, payload)
  }
}

/** 存活根（软删与不存在都算缺）/. the live root (soft-deleted and absent both count as missing) */
function liveRoot(faces: RunnerFaces, postId: string): PostRow | undefined {
  return faces.store.posts().find((row) => row.id === postId && row.deletedAt === undefined && row.parentPostId === undefined)
}

/** send 阶段：时刻未到抛 Later（TICK_DEFER_MS 粒度），到了做可用性前置再投递 /
 * the send stage: not-yet-due throws Later (TICK_DEFER_MS granules); due runs the availability gate then delivers */
async function stageSend(faces: RunnerFaces, root: PostRow, payload: DeliveryPayload): Promise<void> {
  /** 重复发生作业带 dueAtUtc：锚点无法用 publishAtUtc 判定到期，用载荷时刻 */
  const dueAt = payload.dueAtUtc ?? root.publishAtUtc
  if (!isAtOrBefore(dueAt, faces.nowUtc())) {
    throw new Later(`waiting for the scheduled moment ${dueAt}`)
  }
  await stageDeliver(faces, root)
}

/** 可用性前置 + 适配器解析：命中不可用直接落定失败，不发起投递 /
 * the availability gate plus the adapter resolve: an unusable channel lands a failure without any delivery */
async function stageDeliver(faces: RunnerFaces, root: PostRow): Promise<void> {
  const integration = integrationsOf(faces, root.integrationId)
  if (integration === undefined || integration.state !== 'ACTIVE') {
    const code = integration === undefined ? 'CHANNEL_NOT_FOUND' : stateCodeOf(integration)
    await landFailure(faces, root, code, '投递前检查：渠道当前不可用，请重新连接或启用后重新排期')
    return
  }
  const adapter = faces.adapterOf(root.providerIdentifier)
  if (adapter === undefined) {
    await landFailure(faces, root, 'CHANNEL_NOT_FOUND', `找不到渠道 ${root.providerIdentifier} 的适配器`)
    return
  }
  await deliverRoot(faces, root, integration, adapter)
}

/**
 * 已到点的主帖投递：先账后投；回执 pending 就地转查询 stage。
 * 命中未授权时刷新一次再试一次（C6）；刷新被拒即转"需重连"落定失败。
 * Delivers a due root: ledger first, delivery second; a pending receipt turns
 * into the polling stage inline. An unauthorized response refreshes once and
 * retries once (C6); a refused refresh lands as "reconnect needed".
 */
async function deliverRoot(faces: RunnerFaces, root: PostRow, integration: IntegrationRow, adapter: import('../domain/contract.ts').ChannelAdapter): Promise<void> {
  const attempt = await beginAttempt(faces, root, 1)
  try {
    const receipt = await adapter.publish(publishItemOf(root), integration.token, contextOf(integration))
    await advance(faces, root, integration, attempt.attemptId, receipt, 0)
  } catch (error) {
    await retryAfterRefresh(faces, root, integration, adapter, attempt.attemptId, error)
  }
}

/** 分类后的重试决策：仅"未授权"刷新一次；其余直接落定 / the classified retry decision: only "unauthorized" refreshes once; anything else lands */
async function retryAfterRefresh(
  faces: RunnerFaces,
  root: PostRow,
  integration: IntegrationRow,
  adapter: import('../domain/contract.ts').ChannelAdapter,
  attemptId: string,
  error: unknown,
): Promise<void> {
  const classified = classifyDeliveryError(error)
  if (classified.classification !== 'retry') {
    await failAttempt(faces, root, integration, attemptId, error)
    return
  }
  /** 限流类：只等不刷新，直接做那唯一一次重投（不消耗刷新，也不进入刷新被拒分支）/
   * a throttle: wait, don't refresh — straight to the single retry (no refresh consumed) */
  if (!classified.refreshFirst) {
    await retryPublishOnce(faces, root, integration, adapter, attemptId)
    return
  }
  if (faces.refreshIntegration === undefined) {
    await failAttempt(faces, root, integration, attemptId, error)
    return
  }
  const refreshed = await faces.refreshIntegration(integration)
  if (!refreshed.retryable) {
    await attemptUnauthorized(faces, root, refreshed.integration, attemptId, error)
    return
  }
  await retryPublishOnce(faces, root, refreshed.integration, adapter, attemptId)
}

/** 刷新后的一次重投（唯一允许的自动重试）/ the single retry after a refresh (the only automatic retry) */
async function retryPublishOnce(
  faces: RunnerFaces,
  root: PostRow,
  integration: IntegrationRow,
  adapter: import('../domain/contract.ts').ChannelAdapter,
  attemptId: string,
): Promise<void> {
  try {
    const receipt = await adapter.publish(publishItemOf(root), integration.token, contextOf(integration))
    await advance(faces, root, integration, attemptId, receipt, 0)
  } catch (error) {
    await failAttempt(faces, root, integration, attemptId, error)
  }
}

/** 刷新被拒：落定失败并明确要重连（不重投）/ a refused refresh: land a failure that names the reconnect, never redeliver */
async function attemptUnauthorized(
  faces: RunnerFaces,
  root: PostRow,
  integration: IntegrationRow,
  attemptId: string,
  error: unknown,
): Promise<void> {
  await writeErrorRow(faces, root, integration, classifyDeliveryError(error), error)
  await settleAttempt(faces, root, attemptId, 'failed', undefined, undefined)
  await landFailure(faces, root, 'RECONNECT_REQUIRED', '渠道授权已失效，请重新连接该渠道后重新排期')
}

/**
 * pending 阶段：只读状态查询推进；预算耗尽标未确认（PENDING_UNRESOLVED），
 * 不发起第二次投递。
 * The pending stage: a read-only check drives progress; an exhausted budget
 * marks unconfirmed and never redelivers.
 */
async function stagePending(faces: RunnerFaces, root: PostRow, payload: DeliveryPayload): Promise<void> {
  if (payload.pendingToken === undefined) return
  const integration = integrationsOf(faces, root.integrationId)
  if (integration === undefined || integration.state !== 'ACTIVE') {
    await landFailure(faces, root, 'CHANNEL_NOT_FOUND', '异步处理期间渠道已不可用')
    return
  }
  const adapter = faces.adapterOf(root.providerIdentifier)
  if (adapter === undefined) {
    await landFailure(faces, root, 'CHANNEL_NOT_FOUND', `找不到渠道 ${root.providerIdentifier} 的适配器`)
    return
  }
  await pollPending(faces, root, integration, adapter, payload, (payload.checks ?? 0) + 1)
}

/** 一次 pending 查询的推进决策 / advances one pending check */
async function pollPending(
  faces: RunnerFaces,
  root: PostRow,
  integration: IntegrationRow,
  adapter: import('../domain/contract.ts').ChannelAdapter,
  payload: DeliveryPayload,
  checks: number,
): Promise<void> {
  const verdict = await adapter.checkStatus(integration.token, payload.pendingToken ?? '', contextOf(integration))
  if (verdict.status === 'pending') {
    if (checks >= MAX_PENDING_CHECKS) {
      await landFailure(faces, root, 'PENDING_UNRESOLVED', '平台仍在处理，无法确认结果；请先到平台核对，再决定是否重发')
      return
    }
    throw new Later(`pending check #${checks}`)
  }
  await resolveFinal(faces, root, integration, adapter, verdict, payload.pendingToken ?? '')
}

/** ready → 收尾变更；completed → 直接落定 / a ready verdict finalizes; a completed verdict lands directly */
async function resolveFinal(
  faces: RunnerFaces,
  root: PostRow,
  integration: IntegrationRow,
  adapter: import('../domain/contract.ts').ChannelAdapter,
  verdict: import('../domain/contract.ts').PendingVerdict,
  pendingToken: string,
): Promise<void> {
  const final = verdict.status === 'ready'
    ? await adapter.finalize(integration.token, verdict.pendingToken ?? pendingToken, contextOf(integration))
    : verdict
  if (final.platformPostId === undefined || final.releaseUrl === undefined) {
    await landFailure(faces, root, 'PENDING_UNRESOLVED', '收尾查询无结果，无法确认是否发布；请先到平台核对')
    return
  }
  await settlePublished(faces, root, integration, `${root.id}::1`, { platformPostId: final.platformPostId, releaseUrl: final.releaseUrl }, 0)
}

/**
 * chain 阶段：到点后把下一项作为上一条的回复投递；渠道不支持转发链即止。
 * The chain stage: at the moment, the next item goes out as a reply to the
 * last one; a channel without comments ends the chain.
 */
async function stageChain(faces: RunnerFaces, root: PostRow, payload: DeliveryPayload): Promise<void> {
  const integration = integrationsOf(faces, root.integrationId)
  if (integration === undefined || integration.state !== 'ACTIVE') return /* 主帖已成功；链条中断只记录，不回滚 */
  const adapter = faces.adapterOf(root.providerIdentifier)
  if (adapter === undefined || !adapter.capability.acceptsComments) return
  const index = payload.chainIndex ?? 0
  const item = chainItemsOf(faces, root.id)[index]
  if (item === undefined) return /* 链条已尽：主帖行的落定已完结整组 */
  if (!isAtOrBefore(payload.dueAtUtc ?? item.publishAtUtc, faces.nowUtc())) {
    throw new Later(`chain item #${index} waits for its delay`)
  }
  await deliverChainItem(faces, root, integration, adapter, index, item, payload.parentPlatformId ?? '')
}

/** 链条逐项投递：同"先账后投"，失败不阻断主帖 / delivers one chain item: ledger-first like the root; a failure never rolls back the main post */
async function deliverChainItem(
  faces: RunnerFaces,
  root: PostRow,
  integration: IntegrationRow,
  adapter: import('../domain/contract.ts').ChannelAdapter,
  index: number,
  item: PostRow,
  parentPlatformId: string,
): Promise<void> {
  const attempt = await beginAttempt(faces, item, index + 2)
  try {
    const receipt = await adapter.comment(parentPlatformId, publishItemOf(item), integration.token, contextOf(integration))
    await settleChainItem(faces, item, receipt)
  } catch (error) {
    const classified = classifyDeliveryError(error)
    await writeErrorRow(faces, item, integration, classified, error)
    await settleAttempt(faces, item, attempt.attemptId, 'failed', undefined, undefined)
    await markPostState(faces, item, 'ERROR', classified.message)
  }
  await advanceChain(faces, root, index + 1, item.releaseId ?? parentPlatformId)
}
