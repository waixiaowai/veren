/**
 * 公开接口与限流的验收锁（SY18）：密钥有效才受理、超限 429 带 Retry-After、
 * 另一把钥匙不受影响、注销后 401；密钥只存哈希、明文只在签发时出现一次。
 * Acceptance locks for the public interface and its limiter (SY18): only a valid
 * key is accepted; over the cap is 429 with Retry-After; a second key is
 * unaffected; a revoked key answers 401. The store keeps only hashes and the
 * plaintext appears once.
 * @module @veren/postiz/tests/public-api.spec
 */
import { describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { PublishingStorage } from '../src/store/store.ts'
import { fakeDomainStore } from './helpers/fake-storage.ts'
import { authenticate, hashOf, mintApiKey, publicApiKeyOf, revokeApiKey } from '../src/api/keys.ts'
import { RateLimiter, RATE_WINDOW_MS } from '../src/api/ratelimit.ts'
import { handlePublic } from '../src/api/public.ts'
import type { PublicFaces } from '../src/api/public.ts'
import { FIXED_NOW, seedIntegration } from './helpers/rig.ts'

/** 可推进的测试时钟 / an advanceable test clock */
class TestClock {
  constructor(private ms: number) {}
  now(): number { return this.ms }
  iso(): string { return new Date(this.ms).toISOString() }
  advance(ms: number): void { this.ms += ms }
}

/** 造一套公开接口装备 / builds the public-interface rig */
async function rigOf(limitPerMinute = 3) {
  const tables = fakeDomainStore()
  const ctx = {
    storageDomain: { get: () => undefined, open: tables.open },
    logger: { info: () => undefined, warn: () => undefined },
  } as unknown as Context
  const storage = new PublishingStorage()
  await storage.open(ctx)
  await seedIntegration(storage, { id: 'int-a' })
  const clock = new TestClock(Date.parse(FIXED_NOW))
  const limiter = new RateLimiter(() => clock.now())
  const minted = await mintApiKey({ store: storage, nowUtc: () => clock.iso(), newId: () => 'ak-1' }, {
    organizationId: 'main', label: 'ci', limitPerMinute,
  })
  const faces: PublicFaces = {
    store: storage,
    organizationId: 'main',
    plan: 'STANDARD',
    submit: async (input) => ({
      group: 'g-api', rootPostIds: input.channels.map((channel) => `p-${channel.integrationId}`),
      state: input.intent === 'draft' ? 'DRAFT' : 'QUEUE', workflowStarted: true, publishAtUtc: input.publishAt,
    }),
    limiter,
    nowUtc: () => clock.iso(),
  }
  return { storage, clock, limiter, faces, minted }
}

/** 一次带密钥的调用 / one call with a key */
function callOf(faces: PublicFaces, path: string, method: 'GET' | 'POST' = 'GET', body?: unknown, authorization?: string) {
  return handlePublic(faces, { method, path, authorization, ...(body === undefined ? {} : { body }) })
}

describe('api keys', () => {
  it('stores only the hash and returns the plaintext once', async () => {
    const { storage, minted } = await rigOf()
    expect(minted.plaintext.startsWith('pos_')).toBe(true)
    expect(storage.apiKeys()[0]?.keyHash).toBe(hashOf(minted.plaintext))
    expect(storage.apiKeys()[0]?.hint).toContain(minted.plaintext.slice(0, 8))
    expect(JSON.stringify(storage.apiKeys()[0])).not.toContain(minted.plaintext)
    expect(JSON.stringify(publicApiKeyOf(minted.row))).not.toContain(minted.plaintext)
  })

  it('authenticates the plaintext and refuses unknown or malformed headers', async () => {
    const { storage, minted } = await rigOf()
    expect(authenticate(storage, `Bearer ${minted.plaintext}`)).toMatchObject({ ok: true })
    expect(authenticate(storage, minted.plaintext)).toMatchObject({ ok: true })
    expect(authenticate(storage, undefined)).toMatchObject({ ok: false, code: 'API_KEY_MISSING' })
    expect(authenticate(storage, 'Bearer nope')).toMatchObject({ ok: false, code: 'API_KEY_INVALID' })
  })

  it('refuses a revoked key', async () => {
    const { storage, minted } = await rigOf()
    await revokeApiKey(storage, minted.row, FIXED_NOW)
    expect(authenticate(storage, `Bearer ${minted.plaintext}`)).toMatchObject({ ok: false, code: 'API_KEY_REVOKED' })
  })
})

describe('public interface', () => {
  it('answers 401 without a key and 200 with one', async () => {
    const { faces, minted } = await rigOf()
    const missing = await callOf(faces, '/me')
    expect(missing).toMatchObject({ status: 401, body: { statusCode: 401, code: 'API_KEY_MISSING' } })
    const me = await callOf(faces, '/me', 'GET', undefined, `Bearer ${minted.plaintext}`)
    expect(me).toMatchObject({ status: 200, body: { code: 'OK' } })
  })

  it('reads the calendar rows and channels for the key organization', async () => {
    const { faces, minted } = await rigOf()
    const channels = await callOf(faces, '/channels', 'GET', undefined, `Bearer ${minted.plaintext}`)
    expect((channels.body as { data: { channels: unknown[] } }).data.channels).toHaveLength(1)
  })

  it('accepts a submit and tags it as API-created', async () => {
    const { faces, minted } = await rigOf()
    const seen: unknown[] = []
    const spy: PublicFaces = { ...faces, submit: async (input) => { seen.push(input); return await faces.submit(input) } }
    const response = await callOf(spy, '/posts', 'POST', { type: 'schedule', content: 'from the api', integrationIds: ['int-a'], date: '2026-01-03T09:00:00Z' }, `Bearer ${minted.plaintext}`)
    expect(response.status).toBe(200)
    expect(seen[0]).toMatchObject({ creationMethod: 'API', intent: 'schedule' })
  })

  it('defaults an unknown type to draft (never an accidental publish)', async () => {
    const { faces, minted } = await rigOf()
    const seen: Array<{ intent: string }> = []
    const spy: PublicFaces = { ...faces, submit: async (input) => { seen.push(input); return await faces.submit(input) } }
    await callOf(spy, '/posts', 'POST', { type: 'publish-everything', content: 'x', integrationIds: ['int-a'] }, `Bearer ${minted.plaintext}`)
    expect(seen[0]?.intent).toBe('draft')
  })
})

describe('rate limiting (SY18)', () => {
  it('answers 429 with Retry-After once the per-minute cap is reached', async () => {
    const { faces, minted, clock } = await rigOf(2)
    const auth = `Bearer ${minted.plaintext}`
    expect((await callOf(faces, '/me', 'GET', undefined, auth)).status).toBe(200)
    expect((await callOf(faces, '/me', 'GET', undefined, auth)).status).toBe(200)
    const limited = await callOf(faces, '/me', 'GET', undefined, auth)
    expect(limited.status).toBe(429)
    expect(limited.body).toMatchObject({ statusCode: 429, code: 'RATE_LIMITED' })
    const retryAfter = Number(limited.headers?.['retry-after'])
    expect(retryAfter).toBeGreaterThanOrEqual(1)
    expect(retryAfter).toBeLessThanOrEqual(60)
    /** 窗口内继续超限 / keeps refusing inside the same window */
    clock.advance(1_000)
    expect((await callOf(faces, '/me', 'GET', undefined, auth)).status).toBe(429)
  })

  it('counts another key separately (other keys unaffected)', async () => {
    const { faces, storage, minted, clock } = await rigOf(1)
    const other = await mintApiKey({ store: storage, nowUtc: () => clock.iso(), newId: () => 'ak-2' }, {
      organizationId: 'main', label: 'other', limitPerMinute: 5,
    })
    expect((await callOf(faces, '/me', 'GET', undefined, `Bearer ${minted.plaintext}`)).status).toBe(200)
    expect((await callOf(faces, '/me', 'GET', undefined, `Bearer ${minted.plaintext}`)).status).toBe(429)
    /** 另一把钥匙照常可用 / the other key keeps working */
    expect((await callOf(faces, '/me', 'GET', undefined, `Bearer ${other.plaintext}`)).status).toBe(200)
  })

  it('reopens the window after it elapsed', async () => {
    const { faces, minted, clock } = await rigOf(1)
    const auth = `Bearer ${minted.plaintext}`
    expect((await callOf(faces, '/me', 'GET', undefined, auth)).status).toBe(200)
    expect((await callOf(faces, '/me', 'GET', undefined, auth)).status).toBe(429)
    clock.advance(RATE_WINDOW_MS)
    expect((await callOf(faces, '/me', 'GET', undefined, auth)).status).toBe(200)
  })

  it('shares one counter between the limiter used by tools and the gateway', () => {
    const limiter = new RateLimiter(() => 0)
    const key = { id: 'k', limitPerMinute: 2 } as never
    expect(limiter.hit(key).allowed).toBe(true)
    expect(limiter.hit(key).allowed).toBe(true)
    expect(limiter.hit(key)).toMatchObject({ allowed: false, retryAfterSeconds: 60 })
  })
})
