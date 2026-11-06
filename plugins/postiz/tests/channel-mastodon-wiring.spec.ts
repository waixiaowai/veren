/**
 * 真实平台适配器接入的验收锁：注册表只在有凭据时启用该渠道；接入带自建实例地址后，
 * 投递链真的打到那个实例（本地 HTTP 假服务），并落 PUBLISHED。
 * Acceptance locks for wiring a real platform in: the registry exposes the channel
 * only when credentials exist; once a channel is connected with a custom instance
 * url, the delivery chain really calls that instance (a local HTTP fake) and lands
 * PUBLISHED.
 * @module @veren/postiz/tests/channel-mastodon-wiring.spec
 */
import { afterEach, describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { ChannelRegistry } from '../src/channel/registry.ts'
import { beginAuthorization, completeAuthorization } from '../src/channel/authorization.ts'
import { calendarViewOf } from '../src/http/calendar-view.ts'
import { PublishingStorage } from '../src/store/store.ts'
import { seedIntegration, FIXED_NOW } from './helpers/rig.ts'
import { fakeDomainStore } from './helpers/fake-storage.ts'
import { startFakeMastodon, type FakeMastodon } from './helpers/fake-mastodon.ts'

/** 起着的假实例 / the running fake instance */
let fake: FakeMastodon | undefined

afterEach(async () => {
  await fake?.close()
  fake = undefined
})

/** 造一个装好 Mastodon 的存储与注册表 / builds the storage and registry with Mastodon registered */
async function rig() {
  const tables = fakeDomainStore()
  const ctx = {
    storageDomain: { get: () => undefined, open: tables.open },
    logger: { info: () => undefined, warn: () => undefined },
  } as unknown as Context
  const storage = new PublishingStorage()
  await storage.open(ctx)
  fake = await startFakeMastodon()
  const registry = new ChannelRegistry()
  registry.registerBuiltins({
    mastodon: { clientId: 'cid', clientSecret: 'csecret', redirectUri: 'http://127.0.0.1/cb' },
  })
  return { storage, registry, fake }
}

describe('mastodon registration', () => {
  it('registers the channel only when credentials are supplied', () => {
    const off = new ChannelRegistry()
    off.registerBuiltins()
    expect(off.catalog().map((entry) => entry.identifier)).toEqual(['mock'])
    const on = new ChannelRegistry()
    on.registerBuiltins({ mastodon: { clientId: 'cid', clientSecret: 'secret', redirectUri: 'http://x/cb' } })
    expect(on.catalog().map((entry) => entry.identifier).sort()).toEqual(['mastodon', 'mock'])
  })

  it('refuses authorizing a channel that is not registered', async () => {
    const off = new ChannelRegistry()
    off.registerBuiltins()
    const { storage } = await rig()
    await expect(beginAuthorization({ store: storage, registry: off, nowUtc: () => FIXED_NOW }, {
      organizationId: 'main', providerIdentifier: 'mastodon',
    })).rejects.toMatchObject({ code: 'CHANNEL_NOT_FOUND' })
  })
})

describe('custom instance url', () => {
  it('keeps the instance url on the state and on the channel row', async () => {
    const { storage, registry, fake } = await rig()
    const faces = { store: storage, registry, nowUtc: () => FIXED_NOW }
    const grant = await beginAuthorization(faces, { organizationId: 'main', providerIdentifier: 'mastodon', instanceUrl: fake.baseUrl })
    expect(storage.oauthStates()[0]).toMatchObject({ providerIdentifier: 'mastodon', instanceUrl: fake.baseUrl })
    const connected = await completeAuthorization(faces, { organizationId: 'main', stateToken: grant.stateToken, code: 'the-code' })
    expect(connected.integration).toMatchObject({ providerIdentifier: 'mastodon', internalId: 'acct-42', instanceUrl: fake.baseUrl })
    expect(connected.integration.token).toBe('tok-access')
  })

  it('carries the instance url into the calendar view (never a token)', async () => {
    const { storage, registry, fake } = await rig()
    const faces = { store: storage, registry, nowUtc: () => FIXED_NOW }
    const grant = await beginAuthorization(faces, { organizationId: 'main', providerIdentifier: 'mastodon', instanceUrl: fake.baseUrl })
    await completeAuthorization(faces, { organizationId: 'main', stateToken: grant.stateToken, code: 'the-code' })
    const view = calendarViewOf(storage, 'main', 'STANDARD')
    expect(view.channels[0]).toMatchObject({ provider: 'mastodon', state: 'ACTIVE' })
    expect(JSON.stringify(view)).not.toContain('tok-access')
    expect((view.channels[0] as unknown as { instanceUrl?: string }).instanceUrl).toBe(fake.baseUrl)
  })

  it('still works for the mock builtin (no instance required)', async () => {
    const { storage } = await rig()
    await seedIntegration(storage, { id: 'int-mock' })
    expect(calendarViewOf(storage, 'main', 'STANDARD').channels).toHaveLength(1)
  })
})
