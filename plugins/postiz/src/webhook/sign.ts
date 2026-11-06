/**
 * Webhook 事件的载荷与签名（notification/automation 的对外触达面）。
 *
 * 签名是 HMAC-SHA256(secret, `${timestamp}.${body}`)，与业界 webhook 惯例一致：
 * 接收方用自己持有的事件时间戳 + 原始正文重算即可校验，无需信任传输层。
 * The webhook event payload and signature (the outward reach of the notification
 * and automation faces). The signature is HMAC-SHA256(secret,
 * `${timestamp}.${body}`) — the industry convention: the receiver recomputes it
 * from the timestamp header plus the raw body, trusting no transport layer.
 * @module @veren/postiz/webhook/sign
 */
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import type { WebhookEvent } from '../store/rows.ts'

/** 事件正文（对外契约；不含令牌、不含内部路径）/ the event body (the outward contract; no tokens, no internal paths) */
export interface WebhookPayload {
  readonly event: WebhookEvent
  readonly deliveryId: string
  readonly organizationId: string
  readonly occurredAtUtc: string
  readonly data: WebhookData
}

/** 事件数据（三类事件各自的字段）/ the event data (each event's fields) */
export interface WebhookData {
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

/** 投递信封（发出去的完整 body）/ the delivery envelope (the complete outgoing body) */
export interface WebhookEnvelope {
  /** 秒级时间戳（签名覆盖它，防重放）/ the second-granularity timestamp (covered by the signature; anti-replay) */
  readonly timestamp: string
  readonly payload: WebhookPayload
}

/** 序列化好的正文与签名 / the serialized body and its signature */
export interface SignedBody {
  readonly body: string
  readonly timestamp: string
  readonly signature: string
}

/** 生成一个投递 id（同时也是幂等键）/ mints a delivery id (also the idempotency key) */
export function newDeliveryId(): string {
  return `wd-${randomUUID()}`
}

/**
 * 序列化并签名一次投递。正文里的键顺序固定，收发双方算出的字节一致。
 * Serializes and signs one delivery. The key order is fixed, so both sides hash
 * the same bytes.
 */
export function signDelivery(secret: string, payload: WebhookPayload, timestamp: number): SignedBody {
  const envelope: WebhookEnvelope = { timestamp: String(timestamp), payload }
  const body = JSON.stringify(envelope)
  const signature = createHmac('sha256', secret).update(`${envelope.timestamp}.${body}`).digest('hex')
  return { body, timestamp: envelope.timestamp, signature }
}

/**
 * 校验一次投递（接收方/测试用）：签名必须与重算值一致，且时刻不得超前 5 分钟。
 * Verifies one delivery (for receivers and tests): the signature must equal the
 * recomputed value, and the timestamp must not be more than five minutes ahead.
 */
export function verifyDelivery(secret: string, body: string, signature: string, nowMs: number): boolean {
  const parsed = parseEnvelope(body)
  if (parsed === undefined) return false
  const expected = createHmac('sha256', secret).update(`${parsed.timestamp}.${body}`).digest('hex')
  if (expected.length !== signature.length) return false
  if (!timingSafeEqual(Buffer.from(expected, 'utf8'), Buffer.from(signature, 'utf8'))) return false
  const stampMs = Number.parseInt(parsed.timestamp, 10) * 1000
  return Number.isFinite(stampMs) && Math.abs(nowMs - stampMs) <= 5 * 60_000
}

/** 解析信封（坏正文返回 undefined）/ parses the envelope (a malformed body answers undefined) */
function parseEnvelope(body: string): WebhookEnvelope | undefined {
  try {
    const value = JSON.parse(body) as Partial<WebhookEnvelope>
    return typeof value.timestamp === 'string' && value.payload !== undefined ? value as WebhookEnvelope : undefined
  } catch {
    return undefined
  }
}
