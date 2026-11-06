/**
 * Webhook 投递的作业体（automation 模块的对外面，SY19）：
 * 一次投递 = 一次 HTTP POST，失败重试由 effects 队列负责，超过上限记 failed；
 * 端点连续失败达阈值即熔断（停用端点并留痕），但**绝不影响发布结果**。
 * The webhook delivery job body (the automation module's outward face, SY19):
 * one delivery is one HTTP POST; the effects queue owns the retries; past the
 * cap the record is `failed`; an endpoint that keeps failing trips a circuit
 * (disabled with the reason on record) — and publishing is never affected.
 * @module @veren/postiz/webhook/handler
 */
import type { PublishingStorage } from '../store/store.ts'
import type { WebhookDeliveryRow, WebhookRow } from '../store/rows.ts'
import { signDelivery } from './sign.ts'
import type { WebhookPayload } from './sign.ts'

/** 一次投递尝试的超时 / one delivery attempt's timeout */
export const WEBHOOK_TIMEOUT_MS = 10_000
/** Webhook 投递的重试节奏（毫秒）/ the webhook retry cadence (ms) */
export const WEBHOOK_RETRY_MS = 10_000
/** 单次投递的最大尝试次数 / the maximum attempts per delivery */
export const WEBHOOK_MAX_ATTEMPTS = 3
/** 连续失败多少条后熔断端点 / consecutive failed deliveries before the circuit trips */
export const WEBHOOK_CIRCUIT_THRESHOLD = 5

/** 投递作业依赖 / the delivery job's faces */
export interface WebhookFaces {
  readonly store: PublishingStorage
  readonly fetchImpl: typeof fetch
  readonly nowUtc: () => string
  readonly nowMs: () => number
  readonly logger: { warn: (message: string) => void }
}

/** 投递作业载荷（队列里只有一个 id）/ the job payload (the queue carries just the id) */
export interface WebhookPayloadRef {
  readonly deliveryId: string
}

/**
 * 跑一次投递：2xx 即 delivered；否则记一次失败并把异常抛回去让队列重试；
 * 达到上限即 failed 且累加端点失败计数（到阈值熔断）。
 * Runs one delivery: 2xx means delivered; anything else records one failed
 * attempt and rethrows so the queue retries; at the cap the record turns
 * `failed` and the endpoint's failure count grows (tripping the circuit at the
 * threshold).
 */
export async function runWebhookDelivery(faces: WebhookFaces, payload: WebhookPayloadRef): Promise<void> {
  const delivery = faces.store.webhookDeliveries().find((row) => row.id === payload.deliveryId)
  if (delivery === undefined) return /* 记录已删：随处理成功结束 */
  const webhook = faces.store.webhooks().find((row) => row.id === delivery.webhookId)
  if (webhook === undefined || !webhook.enabled) {
    await settle(faces, delivery, 'failed', '端点已被删除或停用')
    return
  }
  const result = await postOnce(faces, webhook, delivery)
  if (result.ok) {
    await settle(faces, delivery, 'delivered')
    await resetFailures(faces, webhook)
    return
  }
  const attempts = delivery.attempts + 1
  if (attempts >= WEBHOOK_MAX_ATTEMPTS) {
    await settle(faces, { ...delivery, attempts }, 'failed', result.error)
    await noteFailure(faces, webhook)
    return
  }
  await settle(faces, { ...delivery, attempts }, 'pending', result.error)
  throw new Error(`webhook delivery ${delivery.id} attempt ${String(attempts)} failed: ${result.error}`)
}

/** 一次 HTTP 投递 / one HTTP delivery attempt */
async function postOnce(faces: WebhookFaces, webhook: WebhookRow, delivery: WebhookDeliveryRow): Promise<{ ok: true } | { ok: false, error: string }> {
  const body = JSON.parse(delivery.payload) as WebhookPayload
  const signed = signDelivery(webhook.secret, { ...body, deliveryId: delivery.id }, Math.floor(faces.nowMs() / 1000))
  const controller = new AbortController()
  const timer = globalThis.setTimeout(() => { controller.abort() }, WEBHOOK_TIMEOUT_MS)
  try {
    const response = await faces.fetchImpl(webhook.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-postiz-event': delivery.event,
        'x-postiz-delivery': delivery.id,
        'x-postiz-timestamp': signed.timestamp,
        'x-postiz-signature': signed.signature,
      },
      body: signed.body,
      signal: controller.signal,
    })
    if (!response.ok) return { ok: false, error: `HTTP ${String(response.status)}` }
    return { ok: true }
  } catch (error: unknown) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  } finally {
    globalThis.clearTimeout(timer)
  }
}

/** 落一条投递记录 / lands one delivery record */
async function settle(faces: WebhookFaces, delivery: WebhookDeliveryRow, status: WebhookDeliveryRow['status'], lastError?: string): Promise<void> {
  await faces.store.putWebhookDelivery({
    ...delivery,
    status,
    updatedAt: faces.nowUtc(),
    ...(lastError === undefined ? {} : { lastError: lastError.slice(0, 300) }),
  })
}

/** 成功一次即清零连续失败 / one success clears the consecutive-failure count */
async function resetFailures(faces: WebhookFaces, webhook: WebhookRow): Promise<void> {
  if (webhook.failureCount === 0) return
  await faces.store.putWebhook({ ...webhook, failureCount: 0 })
}

/** 记一次端点失败；到阈值熔断（停用 + 留痕）/ records one endpoint failure; trips the circuit at the threshold */
async function noteFailure(faces: WebhookFaces, webhook: WebhookRow): Promise<void> {
  const failureCount = webhook.failureCount + 1
  const trip = failureCount >= WEBHOOK_CIRCUIT_THRESHOLD
  if (trip) faces.logger.warn(`postiz: webhook ${webhook.id} disabled after ${String(failureCount)} consecutive failures`)
  await faces.store.putWebhook({
    ...webhook,
    failureCount,
    lastFailureAt: faces.nowUtc(),
    ...(trip ? { enabled: false, disabledAt: faces.nowUtc() } : {}),
  })
}
