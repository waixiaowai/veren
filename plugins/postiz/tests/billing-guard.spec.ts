/**
 * 计费与端点安全的外围验收锁：内容组月配额（P2）、自建模式全部放行（P4）、
 * Webhook 拒内网地址（T5）。
 * Acceptance locks for billing and endpoint safety: the monthly content-group cap
 * (P2), self-hosted mode allowing everything (P4), and the webhook refusing an
 * internal address (T5).
 * @module @veren/postiz/tests/billing-guard.spec
 */
import { describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { PublishingStorage } from '../src/store/store.ts'
import { fakeDomainStore } from './helpers/fake-storage.ts'
import { assertContentQuota, CONTENT_QUOTA, effectivePlan, quotaSnapshot } from '../src/billing/quota.ts'
import { judgeWebhookAddress } from '../src/webhook/guard.ts'
import { upsertWebhook, dispatchWebhookEvent } from '../src/webhook/dispatch.ts'
import { FIXED_NOW } from './helpers/rig.ts'

/** 造一个空存储 / builds an empty storage */
async function storageOf(): Promise<PublishingStorage> {
  const tables = fakeDomainStore()
  const ctx = {
    storageDomain: { get: () => undefined, open: tables.open },
    logger: { info: () => undefined, warn: () => undefined },
  } as unknown as Context
  const storage = new PublishingStorage()
  await storage.open(ctx)
  return storage
}

/** 播一条某月的内容行 / seeds one post row in a given month */
async function seedPostIn(storage: PublishingStorage, id: string, groupId: string, createdAt: string): Promise<void> {
  await storage.putPost({
    id, organizationId: 'main', state: 'DRAFT', publishAtUtc: createdAt, integrationId: 'int-a',
    providerIdentifier: 'mock', groupId, content: 'x', delayMinutes: 0, media: [], tags: [],
    creationMethod: 'WEB', approval: 'NO', createdAt,
  })
}

describe('P2 monthly content cap', () => {
  it('counts groups, not rows, and refuses past the cap', async () => {
    const storage = await storageOf()
    const faces = { store: storage, planOf: () => 'FREE' as const, nowUtc: () => FIXED_NOW }
    /** FREE=10 组：同组两行只算一组 / FREE allows 10 groups: two rows of one group count once */
    for (let index = 0; index < 9; index += 1) {
      await seedPostIn(storage, `p-${String(index)}`, `g-${String(index)}`, FIXED_NOW)
    }
    await seedPostIn(storage, 'p-extra', 'g-0', FIXED_NOW)
    expect(() => assertContentQuota(faces, 'main')).not.toThrow()
    await seedPostIn(storage, 'p-10', 'g-10', FIXED_NOW)
    expect(() => assertContentQuota(faces, 'main')).toThrow(/本月已达上限/)
  })

  it('only counts the current month and the organization', async () => {
    const storage = await storageOf()
    const faces = { store: storage, planOf: () => 'FREE' as const, nowUtc: () => FIXED_NOW }
    for (let index = 0; index < CONTENT_QUOTA.FREE; index += 1) {
      await seedPostIn(storage, `old-${String(index)}`, `go-${String(index)}`, '2025-12-15T00:00:00.000Z')
    }
    expect(() => assertContentQuota(faces, 'main')).not.toThrow()
    const snapshot = quotaSnapshot({ store: storage, planOf: () => 'FREE' }, 'main')
    expect(snapshot.contentLimit).toBe(CONTENT_QUOTA.FREE)
  })
})

describe('P4 self-hosted billing', () => {
  it('reports the highest tier and allows beyond the configured one', async () => {
    expect(effectivePlan('selfhost', 'FREE')).toBe('ULTIMATE')
    expect(effectivePlan('configured', 'FREE')).toBe('FREE')
    const storage = await storageOf()
    const snapshot = quotaSnapshot({ store: storage, planOf: () => effectivePlan('selfhost', 'FREE') }, 'main')
    expect(snapshot.plan).toBe('ULTIMATE')
  })
})

describe('T5 webhook address guard', () => {
  it('refuses loopback, private and link-local addresses with a reason', () => {
    for (const url of ['http://localhost/hook', 'http://127.0.0.1:8080/x', 'http://10.0.0.5/h', 'http://192.168.1.2/h',
      'http://172.20.1.1/h', 'http://169.254.169.254/latest', 'http://[::1]/h', 'http://[fd00::1]/h', 'http://foo.internal/x']) {
      const verdict = judgeWebhookAddress(url)
      expect(verdict.ok, url).toBe(false)
      if (!verdict.ok) expect(verdict.reason).toContain('内网')
    }
  })

  it('refuses non-http(s) and malformed addresses', () => {
    expect(judgeWebhookAddress('ftp://example.com/h').ok).toBe(false)
    expect(judgeWebhookAddress('file:///etc/passwd').ok).toBe(false)
    expect(judgeWebhookAddress('not a url').ok).toBe(false)
  })

  it('accepts a public https address', () => {
    expect(judgeWebhookAddress('https://hooks.example.com/postiz')).toEqual({ ok: true })
  })

  it('refuses to save an internal endpoint (T5)', async () => {
    const storage = await storageOf()
    const faces = { newWebhookId: () => 'wh-1', newSecret: () => 's'.repeat(32), nowUtc: () => FIXED_NOW }
    await expect(upsertWebhook(storage, 'main', { url: 'http://127.0.0.1:9/hook', events: ['published'] }, faces))
      .rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(storage.webhooks()).toHaveLength(0)
  })

  it('still accepts a public endpoint and dispatches to it', async () => {
    const storage = await storageOf()
    const faces = { newWebhookId: () => 'wh-1', newSecret: () => 's'.repeat(32), nowUtc: () => FIXED_NOW }
    const row = await upsertWebhook(storage, 'main', { url: 'https://hooks.example.com/x', events: ['published'] }, faces)
    expect(row.id).toBe('wh-1')
    const enqueued: string[] = []
    const result = await dispatchWebhookEvent(
      { store: storage, enqueue: async (id) => { enqueued.push(id) }, nowUtc: () => FIXED_NOW },
      'published',
      { organizationId: 'main', postId: 'p-1' },
    )
    expect(result.deliveries).toBe(1)
    expect(enqueued).toHaveLength(1)
  })
})
