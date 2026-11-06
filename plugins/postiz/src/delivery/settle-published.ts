/**
 * 主帖回执的落定与推进：已发布回执、成功通知、链条装载与重复链推进。
 * 承担 delivery.md 的"已受理后禁止再投递"——一旦账行 published，任何后续
 * 异常都只记录，不重投。
 * The root receipt's landing and advancement: the published receipt, the
 * success notification, chain loading and the repeat chain. Carries
 * delivery.md's "no redelivery after acceptance": once the ledger row turns
 * published, any later exception is only recorded, never redelivered.
 * @module @veren/postiz/delivery/settle-published
 */
import type { DeliveryPayload } from '../domain/inputs.ts'
import { chainDueAt } from './chain-time.ts'
import type { IntegrationRow, PostRow } from '../store/rows.ts'
import type { RunnerFaces } from './runner.ts'
import { chainItemsOf, settleAttempt } from './helpers.ts'

/**
 * 落定一次已发布回执：账行 published → 主帖行状态 → 通知 → 链条与重复链。
 * Lands one published receipt: the ledger row, the main post's state, the
 * notification, then the chain and the repeat chain.
 */
export async function settlePublished(
  faces: RunnerFaces,
  root: PostRow,
  _integration: IntegrationRow,
  attemptId: string,
  receipt: { platformPostId: string; releaseUrl: string },
  chainIndex: number,
): Promise<void> {
  const publishedAt = faces.nowUtc()
  await settleAttempt(faces, root, attemptId, 'published', receipt.platformPostId, receipt.releaseUrl)
  const published: PostRow = {
    ...root,
    state: 'PUBLISHED',
    releaseId: receipt.platformPostId,
    releaseUrl: receipt.releaseUrl,
    publishedAt,
    error: undefined,
    repeatCount: (root.repeatCount ?? 0) + (root.intervalInDays !== undefined ? 1 : 0),
  }
  await faces.store.putPost(published)
  await faces.notifyPublished(published, receipt)
  await faces.advanceRepeat(published, publishedAt)
  await advanceChain(faces, published, chainIndex, receipt.platformPostId)
}

/**
 * 链条装载：还有下一项就换载荷重入队（延迟由 chain 阶段用 Later 等）。
 * Loads the chain: with a next item, re-enqueues with the advancing payload
 * (the delay waits inside the chain stage via Later).
 */
export async function advanceChain(faces: RunnerFaces, root: PostRow, nextIndex: number, parentPlatformId: string): Promise<void> {
  const items = chainItemsOf(faces, root.id)
  if (items[nextIndex] === undefined) return
  const payload: DeliveryPayload = {
    rootPostId: root.id,
    stage: 'chain',
    chainIndex: nextIndex,
    parentPlatformId,
    dueAtUtc: chainDueAt(items, nextIndex),
  }
  await faces.requeue(payload)
}

/**
 * 投递阶段回执的推进器（pending 换载荷重入队；published 走落定）。
 * The receipt advancer used by the delivering stage (a pending receipt
 * re-enqueues with the new stage; a published receipt lands).
 */
export async function advance(
  faces: RunnerFaces,
  root: PostRow,
  integration: IntegrationRow,
  attemptId: string,
  receipt: { platformPostId: string; releaseUrl: string; status: 'published' | 'pending'; pendingToken?: string },
  chainIndex: number,
): Promise<void> {
  if (receipt.status === 'pending' && receipt.pendingToken !== undefined) {
    await faces.requeue({
      rootPostId: root.id,
      stage: 'pending',
      pendingToken: receipt.pendingToken,
      parentPlatformId: receipt.platformPostId,
      checks: 0,
    })
    return
  }
  await settlePublished(faces, root, integration, attemptId, receipt, chainIndex)
}
