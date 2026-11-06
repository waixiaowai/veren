/**
 * Mastodon 兼容适配器的验收锁（channel.md C7 / 实例地址、C2–C6 的真机语义）：
 * 每个用例都打真实的本地 HTTP 假实例，因此表单编码、Bearer 头、状态码归类都是真的。
 * Acceptance locks for the Mastodon-compatible adapter (channel.md C7 / the
 * instance url, C2–C6's real semantics): every case hits a real local HTTP fake
 * instance, so form encoding, the Bearer header and status-code classification
 * are all real.
 * @module @veren/postiz/tests/channel-mastodon.spec
 */
import { afterEach, describe, expect, it } from 'vitest'
import { createMastodonAdapter } from '../src/channel/mastodon.ts'
import { classifyDeliveryError } from '../src/delivery/classify.ts'
import { PlatformFailure } from '../src/domain/errors.ts'
import type { PublishItem } from '../src/domain/contract.ts'
import { startFakeMastodon, type FakeMastodon, type FakeMastodonOptions } from './helpers/fake-mastodon.ts'

/** 起着的假实例（每个用例一份）/ the running fake instance (one per case) */
let fake: FakeMastodon | undefined

afterEach(async () => {
  await fake?.close()
  fake = undefined
})

/** 造一个指向假实例的适配器 / builds an adapter pointing at the fake instance */
async function rig(options: FakeMastodonOptions = {}) {
  fake = await startFakeMastodon(options)
  const adapter = createMastodonAdapter({
    clientId: 'cid', clientSecret: 'csecret', redirectUri: 'http://127.0.0.1/callback', now: () => 1_700_000_000_000,
  })
  return { adapter, fake }
}

/** 一条待投递内容 / one item to publish */
function itemOf(overrides: Partial<PublishItem> = {}): PublishItem {
  return {
    postId: 'p-1', content: 'hello mastodon', media: [], settings: { __type: 'mastodon' }, ...overrides,
  }
}

describe('mastodon authorization', () => {
  it('mints an authorize url on the given instance carrying the one-time state', async () => {
    const { adapter, fake } = await rig()
    const grant = await adapter.beginAuthorization?.('main', `${fake.baseUrl}/`)
    expect(grant?.url.startsWith(`${fake.baseUrl}/oauth/authorize?`)).toBe(true)
    expect(grant?.stateToken).toContain('mastodon-main-')
    expect(grant?.expiresInSeconds).toBe(600)
  })

  it('exchanges the code as a form post and reads the account back', async () => {
    const { adapter, fake } = await rig()
    const credential = await adapter.completeAuthorization?.('the-code', { instanceUrl: fake.baseUrl })
    expect(credential).toMatchObject({ internalId: 'acct-42', accessToken: 'tok-access', refreshToken: 'tok-refresh', profileName: 'Alice' })
    expect(credential?.expiresAtUtc).toBe('2023-11-14T23:13:20.000Z')
    const tokenCall = fake.calls.find((call) => call.path === '/oauth/token')
    expect(tokenCall?.body).toContain('grant_type=authorization_code')
    expect(tokenCall?.body).toContain('code=the-code')
    const verify = fake.calls.find((call) => call.path === '/api/v1/accounts/verify_credentials')
    expect(verify?.authorization).toBe('Bearer tok-access')
  })

  it('renews with grant_type=refresh_token and returns undefined on a refusal', async () => {
    const { adapter, fake } = await rig()
    const renewed = await adapter.refresh?.('tok-refresh', { instanceUrl: fake.baseUrl })
    expect(renewed?.internalId).toBe('acct-42')
    expect(fake.calls[0]?.body).toContain('grant_type=refresh_token')
    const refused = await rig({ refreshStatus: 400 })
    expect(await refused.adapter.refresh?.('tok-refresh', { instanceUrl: refused.fake.baseUrl })).toBeUndefined()
  })
})

describe('mastodon delivery', () => {
  it('publishes through the statuses endpoint and answers the platform id and link', async () => {
    const { adapter, fake } = await rig()
    const receipt = await adapter.publish(itemOf(), 'tok-access', { instanceUrl: fake.baseUrl })
    expect(receipt).toEqual({ platformPostId: 'status-1', releaseUrl: 'https://example.test/@alice/status-1', status: 'published' })
    const call = fake.calls.find((entry) => entry.path === '/api/v1/statuses')
    expect(call?.authorization).toBe('Bearer tok-access')
    expect(JSON.parse(call?.body ?? '{}')).toMatchObject({ status: 'hello mastodon' })
  })

  it('sends a chain child as an in_reply_to_id reply', async () => {
    const { adapter, fake } = await rig()
    await adapter.comment('status-parent', itemOf({ content: 'a reply' }), 'tok-access', { instanceUrl: fake.baseUrl })
    const call = fake.calls.find((entry) => entry.path === '/api/v1/statuses')
    expect(JSON.parse(call?.body ?? '{}')).toMatchObject({ status: 'a reply', in_reply_to_id: 'status-parent' })
  })

  it('reads a status back and judges it completed', async () => {
    const { adapter, fake } = await rig()
    const verdict = await adapter.checkStatus('tok-access', 'status-9', { instanceUrl: fake.baseUrl })
    expect(verdict).toMatchObject({ status: 'completed', platformPostId: 'status-9' })
  })
})

describe('mastodon failure classification', () => {
  it('maps 401 to unauthorized → retry with a refresh', async () => {
    const { adapter, fake } = await rig({ postStatus: 401 })
    const error = await adapter.publish(itemOf(), 'stale', { instanceUrl: fake.baseUrl }).catch((reason: unknown) => reason)
    expect(error).toBeInstanceOf(PlatformFailure)
    const classified = classifyDeliveryError(error)
    expect(classified).toMatchObject({ classification: 'retry', code: 'TOKEN_EXPIRED', refreshFirst: true })
  })

  it('maps 429 to a throttle → retry without a refresh', async () => {
    const { adapter, fake } = await rig({ postStatus: 429 })
    const error = await adapter.publish(itemOf(), 'tok-access', { instanceUrl: fake.baseUrl }).catch((reason: unknown) => reason)
    expect(classifyDeliveryError(error)).toMatchObject({ classification: 'retry', code: 'RATE_LIMITED', refreshFirst: false })
  })

  it('maps a platform rejection to rejected and keeps the raw body', async () => {
    const { adapter, fake } = await rig({ postStatus: 422, postBody: '{"error":"policy violation"}' })
    const error = await adapter.publish(itemOf(), 'tok-access', { instanceUrl: fake.baseUrl }).catch((reason: unknown) => reason)
    const classified = classifyDeliveryError(error)
    expect(classified).toMatchObject({ classification: 'rejected', code: 'PLATFORM_REJECTED' })
    expect(classified.platformBody).toContain('policy violation')
  })

  it('maps 5xx to unavailable → unknown outcome (never redelivered)', async () => {
    const { adapter, fake } = await rig({ postStatus: 503 })
    const error = await adapter.publish(itemOf(), 'tok-access', { instanceUrl: fake.baseUrl }).catch((reason: unknown) => reason)
    expect(classifyDeliveryError(error)).toMatchObject({ classification: 'unknown', code: 'UNCONFIRMED_OUTCOME' })
  })

  it('treats an unreachable instance as an unknown outcome', async () => {
    const { adapter } = await rig()
    const error = await adapter.publish(itemOf(), 'tok-access', { instanceUrl: 'http://127.0.0.1:1' }).catch((reason: unknown) => reason)
    expect(error).toBeInstanceOf(PlatformFailure)
    expect((error as PlatformFailure).kind).toBe('unknown_outcome')
  })
})

describe('mastodon capability', () => {
  it('reports the configured limits and refuses over-long media', async () => {
    const { adapter } = await rig()
    expect(adapter.capability.maxLength({ __type: 'mastodon' })).toBe(500)
    expect(await adapter.capability.validateMedia([], { __type: 'mastodon' })).toBe(true)
    const five = Array.from({ length: 5 }, (_, index) => ({ path: `m${String(index)}.png` }))
    expect(await adapter.capability.validateMedia(five, { __type: 'mastodon' })).toContain('最多 4 个媒体')
  })

  it('declares itself as a renewable, plain-text channel', async () => {
    const { adapter } = await rig()
    expect(adapter.descriptor).toMatchObject({ identifier: 'mastodon', dialect: 'plain', tokenRenewable: true })
  })
})
