/**
 * Webhook 事件的产生与入队（SY19 的"发布不受影响"来自这里）：
 * 事件先落一条投递记录（pending），再入 effects 队列；投递失败只改投递记录与端点计数，
 * 发布库里的内容状态一个字节都不动。
 * Where webhook events are produced and enqueued (this is why SY19's publishing
 * is unaffected): the event first lands a `pending` delivery record, then enters
 * the effects queue; a failed delivery changes only that record and the
 * endpoint's counter — not one byte of a content state changes.
 * @module @veren/postiz/webhook/dispatch
 */
import type { PublishingStorage } from '../store/store.ts'
import type { WebhookEvent, WebhookRow } from '../store/rows.ts'
import { newDeliveryId, type WebhookPayload } from './sign.ts'
import { judgeWebhookAddress } from './guard.ts'
import { DomainError } from '../domain/errors.ts'

/** 事件来源行（内容行或渠道行的最小面）/ the event source row (the minimal face of a post or channel row) */
export interface WebhookSource {
  readonly organizationId: string
  readonly postId?: string
  readonly channelId?: string
  readonly provider?: string
  readonly content?: string
  readonly publishAtUtc?: string
  readonly releaseUrl?: string
  readonly platformPostId?: string
  readonly code?: string
  readonly message?: string
  readonly detailUrl?: string
}

/** 入队面：只要 enqueue 与时间（测试可注入）/ the enqueue face: just enqueue and the clock (tests inject both) */
export interface WebhookEnqueueFaces {
  readonly store: PublishingStorage
  readonly enqueue: (deliveryId: string) => Promise<void>
  readonly nowUtc: () => string
}

/** 入队结果（订阅该事件的端点数量）/ the enqueue result (how many endpoints subscribed) */
export interface DispatchResult {
  readonly deliveries: number
}

/**
 * 把一个事件送达所有订阅端点。没有订阅者就什么也不做（不写空记录）。
 * Delivers one event to every subscribed endpoint; with no subscriber it writes
 * nothing at all.
 */
export async function dispatchWebhookEvent(
  faces: WebhookEnqueueFaces,
  event: WebhookEvent,
  source: WebhookSource,
): Promise<DispatchResult> {
  const subscribers = faces.store.webhooks().filter((row) => row.organizationId === source.organizationId
    && row.enabled && row.events.includes(event))
  for (const webhook of subscribers) {
    const deliveryId = newDeliveryId()
    const payload: WebhookPayload = {
      event,
      deliveryId,
      organizationId: source.organizationId,
      occurredAtUtc: faces.nowUtc(),
      data: dataOf(source),
    }
    await faces.store.putWebhookDelivery({
      id: deliveryId,
      webhookId: webhook.id,
      event,
      status: 'pending',
      attempts: 0,
      payload: JSON.stringify(payload),
      createdAt: faces.nowUtc(),
      updatedAt: faces.nowUtc(),
    })
    await faces.enqueue(deliveryId)
  }
  return { deliveries: subscribers.length }
}

/** 事件数据：只带对外可说的字段 / the event data: only the fields that may leave the host */
function dataOf(source: WebhookSource): WebhookPayload['data'] {
  return {
    ...(source.postId === undefined ? {} : { postId: source.postId }),
    ...(source.channelId === undefined ? {} : { channelId: source.channelId }),
    ...(source.provider === undefined ? {} : { provider: source.provider }),
    ...(source.content === undefined ? {} : { content: source.content.slice(0, 200) }),
    ...(source.publishAtUtc === undefined ? {} : { publishAtUtc: source.publishAtUtc }),
    ...(source.releaseUrl === undefined ? {} : { releaseUrl: source.releaseUrl }),
    ...(source.platformPostId === undefined ? {} : { platformPostId: source.platformPostId }),
    ...(source.code === undefined ? {} : { code: source.code }),
    ...(source.message === undefined ? {} : { message: source.message.slice(0, 300) }),
    ...(source.detailUrl === undefined ? {} : { detailUrl: source.detailUrl }),
  }
}

/** 端点对外投影（密钥只给前 4 位）/ the endpoint's outward projection (the secret shows only its first 4 chars) */
export function publicWebhookOf(row: WebhookRow): Record<string, string | number | boolean | readonly string[]> {
  return {
    id: row.id,
    url: row.url,
    events: row.events,
    enabled: row.enabled,
    failureCount: row.failureCount,
    ...(row.lastFailureAt === undefined ? {} : { lastFailureAt: row.lastFailureAt }),
    ...(row.disabledAt === undefined ? {} : { disabledAt: row.disabledAt }),
    secretHint: `${row.secret.slice(0, 4)}…`,
    createdAt: row.createdAt,
  }
}

/** Webhook 端点的写入入参（工具面与网关面共用）/ the endpoint write input (shared by the tool and gateway faces) */
export interface WebhookUpsertInput {
  readonly url: string
  readonly events: readonly WebhookEvent[]
  readonly webhookId?: string
  readonly enabled?: boolean
  readonly secret?: string
}

/** 写入依赖（id/密钥生成与时钟）/ the write faces (id and secret generation plus the clock) */
export interface WebhookUpsertFaces {
  readonly newWebhookId: () => string
  readonly newSecret: () => string
  readonly nowUtc: () => string
}

/**
 * 新建或更新一个端点：更新保留 id 与失败计数；显式 enabled=true 会清掉熔断痕迹。
 * Creates or updates an endpoint: an update keeps the id and the failure count;
 * an explicit enabled=true clears the circuit trip.
 */
export async function upsertWebhook(
  store: PublishingStorage,
  organizationId: string,
  input: WebhookUpsertInput,
  faces: WebhookUpsertFaces,
): Promise<WebhookRow> {
  /** SSRF 防护（T5）：内网/本机/非 HTTP(S) 地址在保存时即拒绝 / the SSRF guard (T5): an internal, loopback or non-HTTP(S) address is refused at save time */
  const verdict = judgeWebhookAddress(input.url)
  if (!verdict.ok) throw new DomainError('VALIDATION_FAILED', { message: verdict.reason })
  const existing = input.webhookId === undefined
    ? undefined
    : store.webhooks().find((row) => row.id === input.webhookId && row.organizationId === organizationId)
  const row: WebhookRow = {
    id: existing?.id ?? faces.newWebhookId(),
    organizationId,
    url: input.url,
    secret: input.secret ?? existing?.secret ?? faces.newSecret(),
    events: [...input.events],
    enabled: input.enabled ?? existing?.enabled ?? true,
    failureCount: existing?.failureCount ?? 0,
    createdAt: existing?.createdAt ?? faces.nowUtc(),
    ...(existing?.lastFailureAt === undefined ? {} : { lastFailureAt: existing.lastFailureAt }),
  }
  const next = existing?.disabledAt === undefined || input.enabled === true ? row : { ...row, disabledAt: existing.disabledAt }
  await store.putWebhook(next)
  return next
}
