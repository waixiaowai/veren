/**
 * 真实平台投递的端到端锁：Mastodon 适配器 + 真投递执行 + 本地 HTTP 假实例。
 * 这里没有 mock 适配器，投递真的走 HTTP 到那个实例，回执真的回写到发布库。
 * End-to-end locks for real-platform delivery: the Mastodon adapter plus the real
 * delivery runner against a local HTTP fake instance. No mock adapter is involved
 * — the delivery really speaks HTTP to that instance and the receipt really lands
 * in the publishing store.
 * @module @veren/postiz/tests/delivery-mastodon.spec
 */
import { afterEach, describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { runDeliveryJob } from '../src/delivery/runner.ts'
import type { RunnerFaces } from '../src/delivery/runner.ts'
import { createMastodonAdapter } from '../src/channel/mastodon.ts'
import { PublishingStorage } from '../src/store/store.ts'
import type { PostRow } from '../src/store/rows.ts'
import { fakeDomainStore } from './helpers/fake-storage.ts'
import { startFakeMastodon, type FakeMastodon } from './helpers/fake-mastodon.ts'

/** 起着的假实例 / the running fake instance */
let fake: FakeMastodon | undefined

afterEach(async () => {
  await fake?.close()
  fake = undefined
})

/** 造一套真实平台投递装备 / builds the real-platform delivery rig */
async function rigOf(options: { postStatus?: number } = {}) {
  const tables = fakeDomainStore()
  const ctx = {
    storageDomain: { get: () => undefined, open: tables.open },
    logger: { info: () => undefined, warn: () => undefined },
  } as unknown as Context
  const storage = new PublishingStorage()
  await storage.open(ctx)
  fake = await startFakeMastodon(options)
  const nowMs = Date.parse('2026-01-02T09:30:00.000Z')
  const adapter = createMastodonAdapter({
    clientId: 'cid', clientSecret: 'secret', redirectUri: 'http://127.0.0.1/cb', now: () => nowMs,
  })
  await storage.putIntegration({
    id: 'int-masto', organizationId: 'main', internalId: 'acct-42', providerIdentifier: 'mastodon',
    name: 'Alice', token: 'tok-access', refreshToken: 'tok-refresh', state: 'ACTIVE',
    postingTimes: [540], createdAt: '2026-01-01T00:00:00.000Z', instanceUrl: fake.baseUrl,
  })
  const published: Array<{ id: string, url: string }> = []
  const failed: Array<{ code: string, message: string }> = []
  const faces: RunnerFaces = {
    store: storage,
    adapterOf: () => adapter,
    notifyPublished: async (root, receipt) => { published.push({ id: root.id, url: receipt.releaseUrl }) },
    notifyFailed: async (_row, code, message) => { failed.push({ code, message }) },
    advanceRepeat: async () => false,
    requeue: async () => undefined,
    nowUtc: () => new Date(nowMs).toISOString(),
  }
  const root: PostRow = {
    id: 'p-masto', organizationId: 'main', state: 'QUEUE', publishAtUtc: '2026-01-02T09:00:00.000Z',
    integrationId: 'int-masto', providerIdentifier: 'mastodon', groupId: 'g-1', content: 'real platform hello',
    delayMinutes: 0, media: [], tags: [], creationMethod: 'WEB', approval: 'NO', createdAt: '2026-01-01T00:00:00.000Z',
  }
  await storage.putPost(root)
  return { storage, faces, published, failed, root }
}

describe('delivery through the Mastodon adapter', () => {
  it('publishes over HTTP and lands PUBLISHED with the platform link', async () => {
    const { storage, faces, published, root } = await rigOf()
    await runDeliveryJob(faces, { rootPostId: root.id, stage: 'send' })
    const row = storage.posts().find((entry) => entry.id === root.id)
    expect(row?.state).toBe('PUBLISHED')
    expect(row?.releaseUrl).toBe('https://example.test/@alice/status-1')
    expect(published).toEqual([{ id: root.id, url: 'https://example.test/@alice/status-1' }])
    expect(fake?.calls.find((call) => call.path === '/api/v1/statuses')?.authorization).toBe('Bearer tok-access')
  })

  it('lands a platform rejection as ERROR with the platform body in the ledger', async () => {
    const { storage, faces, root } = await rigOf({ postStatus: 422 })
    await runDeliveryJob(faces, { rootPostId: root.id, stage: 'send' })
    const row = storage.posts().find((entry) => entry.id === root.id)
    expect(row?.state).toBe('ERROR')
    expect(row?.error).toContain('平台拒绝了这条内容')
    const ledger = storage.postErrors().find((entry) => entry.postId === root.id)
    expect(ledger?.classification).toBe('rejected')
    expect(ledger?.body).toContain('refused')
  })

  it('treats a 5xx as an unknown outcome and never redelivers', async () => {
    const { storage, faces, root } = await rigOf({ postStatus: 503 })
    await runDeliveryJob(faces, { rootPostId: root.id, stage: 'send' })
    expect(storage.posts().find((entry) => entry.id === root.id)?.state).toBe('ERROR')
    expect(storage.attempts().map((attempt) => attempt.outcome)).toContain('unconfirmed')
    const deliveries = fake?.calls.filter((call) => call.path === '/api/v1/statuses').length ?? 0
    expect(deliveries).toBe(1)
  })
})
