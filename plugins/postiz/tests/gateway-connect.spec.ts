/**
 * 渠道接入路由的单元锁（浏览器面把两步授权折成一次提交，领域规则不变）。
 * Unit locks over the channel-connect route (the browser folds the two-step
 * authorization into one call; the domain rules stay untouched).
 * @module @veren/postiz/tests/gateway-connect.spec
 */
import { describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { handleGateway } from '../src/http/routes.ts'
import { beginAuthorization, completeAuthorization } from '../src/channel/authorization.ts'
import { ChannelRegistry } from '../src/channel/registry.ts'
import { PublishingStorage } from '../src/store/store.ts'
import { fakeDomainStore } from './helpers/fake-storage.ts'
import { FIXED_NOW } from './helpers/rig.ts'

/** 造一套带真授权面的网关装备 / builds the gateway rig with the real authorization face */
async function rig() {
  const tables = fakeDomainStore()
  const ctx = {
    storageDomain: { get: () => undefined, open: tables.open },
    logger: { info: () => undefined, warn: () => undefined },
  } as unknown as Context
  const storage = new PublishingStorage()
  await storage.open(ctx)
  const registry = new ChannelRegistry()
  registry.registerBuiltins()
  const authFaces = { store: storage, registry, nowUtc: () => FIXED_NOW }
  const faces = {
    store: storage,
    organizationId: 'main',
    plan: 'STANDARD' as const,
    submit: async () => ({ group: 'g', rootPostIds: [], state: 'DRAFT', workflowStarted: false, publishAtUtc: FIXED_NOW }),
    schedule: async (request: { publishAt: string }) => ({ publishAtUtc: request.publishAt, state: 'QUEUE', workflowId: 'w', workflowStarted: false }),
    deletePost: async () => ({ deleted: 1 }),
    assistantQuota: () => ({ allowed: true, used: 0, limit: 200 }),
    members: () => [],
    inviteMember: async () => ({}),
    setMemberState: async () => ({}),
    comments: () => [],
    autopostList: () => [],
    autopostSet: async () => ({}),
    autopostRun: async () => ({ created: [], skipped: [] }),
    autopostDelete: async () => ({ deleted: true }),
    analytics: async () => ({ series: [] }),
    mediaList: () => [],
    mediaIngest: async () => ({}),
    mediaDelete: async () => ({}),
    mintApiKey: async () => ({}),
    apiKeys: () => [],
    revokeApiKey: async () => ({}),
    webhooks: () => [],
    setWebhook: async () => ({ id: 'wh-1' }),
    deleteWebhook: async () => ({ deleted: true }),
    mailOutbox: () => [],
    applyAction: async () => { throw new Error('not used') },
    connectChannel: async (providerIdentifier: string, code: string) => {
      const grant = await beginAuthorization(authFaces, { organizationId: 'main', providerIdentifier })
      return await completeAuthorization(authFaces, { organizationId: 'main', stateToken: grant.stateToken, code })
    },
  }
  return { storage, faces }
}

describe('POST /channel-connect', () => {
  it('connects a mock channel in one call and reports the updated flag', async () => {
    const { faces, storage } = await rig()
    const response = await handleGateway(faces, { method: 'POST', path: '/channel-connect', body: { providerIdentifier: 'mock', code: 'acct-1' } })
    expect(response.body).toMatchObject({ ok: true, data: { updated: false, channel: { provider: 'mock', state: 'ACTIVE' } } })
    expect(storage.integrations()).toHaveLength(1)
    expect(JSON.stringify(response.body)).not.toContain('mock-access')
  })

  it('refuses a missing code with a structured failure', async () => {
    const { faces } = await rig()
    const response = await handleGateway(faces, { method: 'POST', path: '/channel-connect', body: { providerIdentifier: 'mock' } })
    expect(response.body).toMatchObject({ ok: false })
  })
})
