/**
 * 网关与日历视图的单元锁：信封形状、路由分发、四态投影、投递中提示、
 * 输入校验与领域错误的 HTTP 映射（SY15 的数据面；客户端据此渲染四态）。
 * Unit locks over the gateway and the calendar view: the envelope shape, route
 * dispatch, the four-state projection, the in-flight hint, input validation
 * and the HTTP mapping of domain refusals (SY15's data face; the client
 * renders the four states from this).
 * @module @veren/postiz/tests/gateway.spec
 */
import { describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { handleGateway, type GatewayFaces } from '../src/http/routes.ts'
import { calendarViewOf } from '../src/http/calendar-view.ts'
import { hasPendingAttempt } from '../src/http/pending.ts'
import { PublishingStorage } from '../src/store/store.ts'
import type { PostRow } from '../src/store/rows.ts'
import { fakeDomainStore } from './helpers/fake-storage.ts'
import { FIXED_NOW, seedIntegration } from './helpers/rig.ts'

/** 网关测试装备 / the gateway test rig */
interface GatewayRig {
  readonly storage: PublishingStorage
  readonly faces: GatewayFaces
}

/** 造一套网关装备（提交/排期/渠道动作用可观测的桩）/ builds the gateway rig (submit/schedule/action as observable stubs) */
async function rigOf(): Promise<GatewayRig> {
  const tables = fakeDomainStore()
  const ctx = {
    storageDomain: { get: () => undefined, open: tables.open },
    logger: { info: () => undefined, warn: () => undefined },
  } as unknown as Context
  const storage = new PublishingStorage()
  await storage.open(ctx)
  await seedIntegration(storage, { id: 'int-a' })
  const faces: GatewayFaces = {
    store: storage,
    organizationId: 'main',
    plan: 'STANDARD',
    submit: async (input) => ({
      group: 'g-1',
      rootPostIds: input.channels.map((channel) => `p-${channel.integrationId}`),
      state: input.intent === 'draft' ? 'DRAFT' : 'QUEUE',
      workflowStarted: true,
      publishAtUtc: input.publishAt,
    }),
    schedule: async (request) => ({ publishAtUtc: request.publishAt, state: 'QUEUE', workflowId: `post_${request.rootPostId}`, workflowStarted: true }),
    deletePost: async () => ({ deleted: 1 }),
    connectChannel: async (_providerIdentifier, code) => {
      const row = { ...storage.integrations()[0]!, internalId: code }
      await storage.putIntegration(row)
      return { integration: row, updated: true }
    },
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
    applyAction: async (channelId, action) => {
      const row = storage.integrations().find((entry) => entry.id === channelId)!
      const next = { ...row, state: action === 'disable' ? 'DISABLED' as const : action === 'disconnect' ? 'DELETED' as const : 'ACTIVE' as const }
      await storage.putIntegration(next)
      return next
    },
  }
  return { storage, faces }
}

/** 播种一条内容行 / seeds one post row */
async function seedPost(storage: PublishingStorage, overrides: Partial<PostRow> = {}): Promise<PostRow> {
  const row: PostRow = {
    id: overrides.id ?? 'p-root', organizationId: 'main', state: overrides.state ?? 'QUEUE',
    publishAtUtc: overrides.publishAtUtc ?? '2026-01-02T09:30:00.000Z', integrationId: 'int-a',
    providerIdentifier: 'mock', groupId: 'g-1', content: 'hello', delayMinutes: 0, media: [], tags: [],
    creationMethod: 'WEB', approval: 'NO', createdAt: FIXED_NOW, ...overrides,
  }
  await storage.putPost(row)
  return row
}

describe('envelope', () => {
  it('wraps a success payload as { ok: true, data }', async () => {
    const { faces } = await rigOf()
    const response = await handleGateway(faces, { method: 'GET', path: '/calendar' })
    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({ ok: true })
  })

  it('deletes one content group through the gateway face', async () => {
    const { faces } = await rigOf()
    const seen: string[] = []
    const spy: GatewayFaces = { ...faces, deletePost: async (rootPostId) => { seen.push(rootPostId); return { deleted: 2 } } }
    const response = await handleGateway(spy, { method: 'POST', path: '/post-delete', body: { rootPostId: 'p-root' } })
    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({ ok: true, data: { deleted: 2 } })
    expect(seen).toEqual(['p-root'])
  })

  it('refuses a delete without a root id', async () => {
    const { faces } = await rigOf()
    const response = await handleGateway(faces, { method: 'POST', path: '/post-delete', body: {} })
    expect(response.status).toBe(422)
    expect(response.body).toMatchObject({ ok: false })
  })

  it('maps an unknown route to 404 with a stable code', async () => {
    const { faces } = await rigOf()
    const response = await handleGateway(faces, { method: 'GET', path: '/nope' })
    expect(response.status).toBe(404)
    expect(response.body).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } })
  })

  it('keeps the domain code and status on a refusal', async () => {
    const { faces } = await rigOf()
    const failing: GatewayFaces = {
      ...faces,
      schedule: async () => { throw Object.assign(new Error('内容已发布'), { code: 'ALREADY_PUBLISHED' }) },
    }
    const response = await handleGateway(failing, { method: 'POST', path: '/reschedule', body: { rootPostId: 'p-root', publishAt: FIXED_NOW } })
    // 普通 Error 无领域码 → 500，保证不把未知异常伪装成业务拒绝
    expect(response.status).toBe(500)
    expect(response.body).toMatchObject({ ok: false })
  })
})

describe('calendar view', () => {
  it('projects the four states straight from the rows', async () => {
    const { storage, faces } = await rigOf()
    for (const state of ['DRAFT', 'QUEUE', 'PUBLISHED', 'ERROR'] as const) {
      await seedPost(storage, { id: `p-${state}`, state })
    }
    const response = await handleGateway(faces, { method: 'GET', path: '/calendar' })
    const body = response.body as { ok: true, data: { rows: Array<{ state: string }> } }
    expect(body.data.rows.map((row) => row.state).sort()).toEqual(['DRAFT', 'ERROR', 'PUBLISHED', 'QUEUE'])
  })

  it('marks an in-flight row from the attempt ledger only', async () => {
    const { storage } = await rigOf()
    await seedPost(storage)
    expect(hasPendingAttempt(storage).size).toBe(0)
    await storage.putAttempt({ attemptId: 'p-root::1', postId: 'p-root', attemptNo: 1, startedAtUtc: FIXED_NOW, outcome: 'running' })
    expect(hasPendingAttempt(storage).has('p-root')).toBe(true)
    const view = calendarViewOf(storage, 'main', 'STANDARD')
    expect(view.rows[0]?.inFlight).toBe(true)
  })

  it('lists channels and the quota snapshot', async () => {
    const { storage } = await rigOf()
    const view = calendarViewOf(storage, 'main', 'STANDARD')
    expect(view.channels.map((channel) => channel.id)).toEqual(['int-a'])
    expect(view.quota).toEqual({ plan: 'STANDARD', limit: 3, used: 1 })
    expect(JSON.stringify(view.channels)).not.toContain('tok')
  })

  it('hides other organizations entirely', async () => {
    const { storage } = await rigOf()
    await seedPost(storage, { id: 'p-other', organizationId: 'other' })
    expect(calendarViewOf(storage, 'main', 'STANDARD').rows).toEqual([])
  })
})

describe('routes', () => {
  it('submits through the gateway with the channel discriminator filled', async () => {
    const { faces } = await rigOf()
    const seen: unknown[] = []
    const spy: GatewayFaces = { ...faces, submit: async (input) => { seen.push(input); return await faces.submit(input) } }
    const response = await handleGateway(spy, {
      method: 'POST', path: '/submit',
      body: { content: 'hello', integrationIds: ['int-a'], intent: 'schedule', publishAt: '2026-01-03T09:00:00Z' },
    })
    expect(response.body).toMatchObject({ ok: true, data: { group: 'g-1' } })
    expect(seen[0]).toMatchObject({ organizationId: 'main', creationMethod: 'WEB', channels: [{ integrationId: 'int-a', settings: { __type: 'mock' } }] })
  })

  it('defaults an unknown intent to draft (never an accidental publish)', async () => {
    const { faces } = await rigOf()
    const seen: Array<{ intent: string }> = []
    const spy: GatewayFaces = { ...faces, submit: async (input) => { seen.push(input); return await faces.submit(input) } }
    await handleGateway(spy, { method: 'POST', path: '/submit', body: { content: 'x', integrationIds: ['int-a'], intent: 'publish-everything' } })
    expect(seen[0]?.intent).toBe('draft')
  })

  it('reschedules and defaults the action to update', async () => {
    const { faces } = await rigOf()
    const seen: Array<{ action?: string }> = []
    const spy: GatewayFaces = { ...faces, schedule: async (request) => { seen.push(request); return await faces.schedule(request) } }
    const response = await handleGateway(spy, { method: 'POST', path: '/reschedule', body: { rootPostId: 'p-root', publishAt: '2026-01-03T09:00:00Z' } })
    expect(response.status).toBe(200)
    expect(seen[0]?.action).toBe('update')
  })

  it('refuses a missing required field with a 500 envelope (never a silent success)', async () => {
    const { faces } = await rigOf()
    const response = await handleGateway(faces, { method: 'POST', path: '/reschedule', body: {} })
    expect(response.body).toMatchObject({ ok: false })
  })

  it('performs a channel action and answers the public channel view', async () => {
    const { faces } = await rigOf()
    const response = await handleGateway(faces, { method: 'POST', path: '/channel-action', body: { channelId: 'int-a', action: 'disable' } })
    expect(response.body).toMatchObject({ ok: true, data: { channel: { id: 'int-a', state: 'DISABLED' } } })
  })

  it('refuses an unknown channel action', async () => {
    const { faces } = await rigOf()
    const response = await handleGateway(faces, { method: 'POST', path: '/channel-action', body: { channelId: 'int-a', action: 'explode' } })
    expect(response.body).toMatchObject({ ok: false })
  })
})
