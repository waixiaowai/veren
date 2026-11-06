/**
 * Webhook 投递的验收锁（SY19）：发布不受影响、失败有记录、重试有上限、
 * 连续失败熔断端点；签名可被接收方用同一密钥校验。
 * Acceptance locks for webhook delivery (SY19): publishing is unaffected, a
 * failure leaves a record, retries are capped, consecutive failures trip the
 * circuit, and the receiver can verify the signature with the same secret.
 * @module @veren/postiz/tests/webhook.spec
 */
import { afterEach, describe, expect, it } from 'vitest'
import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import { PublishingStorage } from '../src/store/store.ts'
import { fakeDomainStore } from './helpers/fake-storage.ts'
import { dispatchWebhookEvent } from '../src/webhook/dispatch.ts'
import { runWebhookDelivery, WEBHOOK_CIRCUIT_THRESHOLD, WEBHOOK_MAX_ATTEMPTS } from '../src/webhook/handler.ts'
import { verifyDelivery } from '../src/webhook/sign.ts'
import type { WebhookRow, WebhookEvent } from '../src/store/rows.ts'

/** 一个本地接收端：记录请求、可配置状态码 / a local receiver: records requests, configurable status */
interface Receiver {
  readonly url: string
  readonly seen: Array<{ headers: Record<string, string | string[] | undefined>, body: string }>
  setStatus: (status: number) => void
  close: () => Promise<void>
}

/** 起一个接收端 / starts a receiver */
async function startReceiver(initialStatus = 200): Promise<Receiver> {
  const seen: Receiver['seen'] = []
  let status = initialStatus
  const server = createServer((request: IncomingMessage, response: ServerResponse) => {
    const chunks: Buffer[] = []
    request.on('data', (chunk: Buffer) => chunks.push(chunk))
    request.on('end', () => {
      seen.push({ headers: request.headers, body: Buffer.concat(chunks).toString('utf8') })
      response.statusCode = status
      response.end('{}')
    })
  })
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })
  const address = server.address()
  const port = typeof address === 'object' && address !== null ? address.port : 0
  return {
    url: `http://127.0.0.1:${String(port)}/hook`,
    seen,
    setStatus: (next: number) => { status = next },
    close: () => new Promise<void>((resolve, reject) => { server.close((error) => { error === undefined ? resolve() : reject(error) }) }),
  }
}

/** 起着的接收端 / the running receiver */
let receiver: Receiver | undefined

afterEach(async () => {
  await receiver?.close()
  receiver = undefined
})

/** 造一套 webhook 装备 / builds the webhook rig */
async function rigOf(options: { events?: WebhookEvent[], enabled?: boolean, secret?: string } = {}) {
  const tables = fakeDomainStore()
  const ctx = {
    storageDomain: { get: () => undefined, open: tables.open },
    logger: { info: () => undefined, warn: () => undefined },
  } as unknown as Context
  const storage = new PublishingStorage()
  await storage.open(ctx)
  receiver = await startReceiver()
  const webhook: WebhookRow = {
    id: 'wh-1', organizationId: 'main', url: receiver.url, secret: options.secret ?? 's'.repeat(32),
    events: options.events ?? ['published', 'failed'], enabled: options.enabled ?? true, failureCount: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
  }
  await storage.putWebhook(webhook)
  const enqueued: string[] = []
  const faces = {
    store: storage,
    enqueue: async (id: string) => { enqueued.push(id) },
    nowUtc: () => '2026-01-02T09:30:00.000Z',
  }
  const jobFaces = {
    store: storage,
    fetchImpl: globalThis.fetch.bind(globalThis),
    nowUtc: () => '2026-01-02T09:30:00.000Z',
    nowMs: () => Date.parse('2026-01-02T09:30:00.000Z'),
    logger: { warn: () => undefined },
  }
  return { storage, faces, jobFaces, enqueued }
}

describe('webhook dispatch', () => {
  it('writes nothing when no endpoint subscribes to the event', async () => {
    const { storage, faces, enqueued } = await rigOf({ events: ['failed'] })
    const result = await dispatchWebhookEvent(faces, 'published', { organizationId: 'main', postId: 'p-1' })
    expect(result.deliveries).toBe(0)
    expect(storage.webhookDeliveries()).toHaveLength(0)
    expect(enqueued).toHaveLength(0)
  })

  it('lands a pending delivery record and enqueues it for a subscriber', async () => {
    const { storage, faces, enqueued } = await rigOf()
    const result = await dispatchWebhookEvent(faces, 'published', {
      organizationId: 'main', postId: 'p-1', provider: 'mock', releaseUrl: 'https://mock.platform/post/1',
    })
    expect(result.deliveries).toBe(1)
    expect(storage.webhookDeliveries()[0]).toMatchObject({ webhookId: 'wh-1', event: 'published', status: 'pending', attempts: 0 })
    expect(enqueued).toHaveLength(1)
  })

  it('never sends an event of another organization', async () => {
    const { faces, enqueued } = await rigOf()
    const result = await dispatchWebhookEvent(faces, 'published', { organizationId: 'other', postId: 'p-1' })
    expect(result.deliveries).toBe(0)
    expect(enqueued).toHaveLength(0)
  })
})

describe('webhook delivery', () => {
  it('delivers a signed envelope the receiver can verify', async () => {
    const { storage, faces, jobFaces, enqueued } = await rigOf()
    await dispatchWebhookEvent(faces, 'published', { organizationId: 'main', postId: 'p-1' })
    await runWebhookDelivery(jobFaces, { deliveryId: enqueued[0]! })
    expect(storage.webhookDeliveries()[0]?.status).toBe('delivered')
    const seen = receiver?.seen[0]
    expect(seen?.headers['x-postiz-event']).toBe('published')
    const signature = String(seen?.headers['x-postiz-signature'])
    expect(verifyDelivery('s'.repeat(32), seen?.body ?? '', signature, Date.parse('2026-01-02T09:30:00.000Z'))).toBe(true)
    expect(verifyDelivery('wrong-secret', seen?.body ?? '', signature, Date.parse('2026-01-02T09:30:00.000Z'))).toBe(false)
  })

  it('keeps a failure on record and rethrows so the queue retries', async () => {
    const { storage, faces, jobFaces, enqueued } = await rigOf()
    receiver?.setStatus(500)
    await dispatchWebhookEvent(faces, 'failed', { organizationId: 'main', postId: 'p-1', code: 'PLATFORM_REJECTED', message: 'nope' })
    await expect(runWebhookDelivery(jobFaces, { deliveryId: enqueued[0]! })).rejects.toThrow(/attempt 1 failed/)
    expect(storage.webhookDeliveries()[0]).toMatchObject({ status: 'pending', attempts: 1 })
    expect(storage.webhookDeliveries()[0]?.lastError).toContain('HTTP 500')
  })

  it('marks the record failed at the attempt cap and grows the failure count', async () => {
    const { storage, faces, jobFaces, enqueued } = await rigOf()
    receiver?.setStatus(500)
    await dispatchWebhookEvent(faces, 'published', { organizationId: 'main', postId: 'p-1' })
    const deliveryId = enqueued[0]!
    for (let attempt = 1; attempt < WEBHOOK_MAX_ATTEMPTS; attempt += 1) {
      await expect(runWebhookDelivery(jobFaces, { deliveryId })).rejects.toThrow()
    }
    await runWebhookDelivery(jobFaces, { deliveryId })
    expect(storage.webhookDeliveries()[0]?.status).toBe('failed')
    expect(storage.webhooks()[0]?.failureCount).toBe(1)
  })

  it('trips the circuit after enough consecutive failures', async () => {
    const { storage, faces, jobFaces, enqueued } = await rigOf()
    receiver?.setStatus(500)
    for (let delivery = 0; delivery < WEBHOOK_CIRCUIT_THRESHOLD; delivery += 1) {
      await dispatchWebhookEvent(faces, 'published', { organizationId: 'main', postId: `p-${String(delivery)}` })
      const deliveryId = enqueued[enqueued.length - 1]!
      for (let attempt = 0; attempt < WEBHOOK_MAX_ATTEMPTS; attempt += 1) {
        await runWebhookDelivery(jobFaces, { deliveryId }).catch(() => undefined)
      }
    }
    expect(storage.webhooks()[0]).toMatchObject({ enabled: false, failureCount: WEBHOOK_CIRCUIT_THRESHOLD })
    expect(storage.webhooks()[0]?.disabledAt).toBeDefined()
  })

  it('does not deliver to a disabled endpoint (a delivery already queued ends failed)', async () => {
    const { storage, faces, jobFaces, enqueued } = await rigOf({ enabled: true })
    await dispatchWebhookEvent(faces, 'published', { organizationId: 'main', postId: 'p-1' })
    const disabled = { ...storage.webhooks()[0]!, enabled: false }
    await storage.putWebhook(disabled)
    await runWebhookDelivery(jobFaces, { deliveryId: enqueued[0]! })
    expect(storage.webhookDeliveries()[0]).toMatchObject({ status: 'failed' })
    expect(receiver?.seen).toHaveLength(0)
  })
})
