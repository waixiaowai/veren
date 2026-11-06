/**
 * 渠道治理与配额的单元锁（channel.md C1–C7、billing.md SY14、states.md 状态机）：
 * 一次性授权状态、同账号更新、配额拒绝、令牌续期前置、运行时刷新重试、非法转移。
 * Unit locks over channel governance and quota (channel.md C1–C7, billing.md
 * SY14, states.md): the one-time authorization state, the same-account update,
 * the quota refusal, token renewal before the moment, the runtime
 * refresh-and-retry, and the illegal transitions.
 * @module @veren/postiz/tests/channel.spec
 */
import { describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { ChannelRegistry } from '../src/channel/registry.ts'
import { beginAuthorization, completeAuthorization } from '../src/channel/authorization.ts'
import { applyChannelAction, refreshForRetry, renewExpiring, storeCredential } from '../src/channel/governance.ts'
import { assertChannelQuota, quotaSnapshot, CHANNEL_QUOTA, CONTENT_QUOTA } from '../src/billing/quota.ts'
import { createMockAdapter } from '../src/channel/mock.ts'
import { PublishingStorage } from '../src/store/store.ts'
import type { IntegrationRow } from '../src/store/rows.ts'
import { fakeDomainStore } from './helpers/fake-storage.ts'
import { FIXED_NOW } from './helpers/rig.ts'

/** 渠道测试装备 / the channel test rig */
interface ChannelRig {
  readonly storage: PublishingStorage
  readonly registry: ChannelRegistry
  readonly notices: Array<{ channelId: string, reason: string }>
  readonly now: { ms: number }
  readonly faces: Parameters<typeof beginAuthorization>[0] & Parameters<typeof renewExpiring>[0]
}

/** 造一套渠道装备（可注入 mock 行为与时钟）/ builds the channel rig (mock behavior and clock injectable) */
async function rigOf(options: Parameters<typeof createMockAdapter>[0] = {}): Promise<ChannelRig> {
  const tables = fakeDomainStore()
  const ctx = {
    storageDomain: { get: () => undefined, open: tables.open },
    logger: { info: () => undefined, warn: () => undefined },
  } as unknown as Context
  const storage = new PublishingStorage()
  await storage.open(ctx)
  const now = { ms: Date.parse(FIXED_NOW) }
  const registry = new ChannelRegistry()
  registry.register(createMockAdapter({ ...options, now: () => now.ms }))
  const notices: Array<{ channelId: string, reason: string }> = [{
    channelId: '', reason: '',
  }].slice(0, 0)
  const faces = {
    store: storage,
    registry,
    assertQuota: (organizationId: string, reauthorizing: boolean) =>
      assertChannelQuota({ store: storage, planOf: () => 'FREE' }, organizationId, reauthorizing),
    notifyReconnect: async (row: IntegrationRow, reason: string) => { notices.push({ channelId: row.id, reason }) },
    nowMs: () => now.ms,
    nowUtc: () => new Date(now.ms).toISOString(),
  }
  return { storage, registry, notices, now, faces }
}

/** 走一遍两段式授权 / walks one two-step authorization */
async function authorize(rig: ChannelRig, organizationId = 'main', code = 'acct-1') {
  const grant = await beginAuthorization(rig.faces, { organizationId, providerIdentifier: 'mock' })
  return await completeAuthorization(rig.faces, { organizationId, stateToken: grant.stateToken, code })
}

describe('authorization — C1 quota', () => {
  it('refuses a second channel on the free tier with QUOTA_EXCEEDED (402)', async () => {
    const rig = await rigOf()
    await authorize(rig, 'main', 'acct-1')
    await expect(authorize(rig, 'main', 'acct-2')).rejects.toMatchObject({ code: 'QUOTA_EXCEEDED' })
    expect(rig.storage.integrations()).toHaveLength(1)
  })

  it('re-authorizing the same account does not consume quota', async () => {
    const rig = await rigOf()
    const first = await authorize(rig, 'main', 'acct-1')
    const again = await authorize(rig, 'main', 'acct-1')
    expect(again.updated).toBe(true)
    expect(again.integration.id).toBe(first.integration.id)
    expect(rig.storage.integrations()).toHaveLength(1)
  })

  it('reports the plan snapshot', async () => {
    const rig = await rigOf()
    expect(quotaSnapshot({ store: rig.storage, planOf: () => 'FREE' }, 'main')).toEqual({ plan: 'FREE', limit: CHANNEL_QUOTA.FREE, used: 0, contentLimit: CONTENT_QUOTA.FREE })
  })
})

describe('authorization — C2/C3 one-time state', () => {
  it('updates the existing record for the same platform account (C2)', async () => {
    const rig = await rigOf()
    const first = await authorize(rig)
    rig.now.ms += 1_000
    const second = await authorize(rig)
    expect(second.updated).toBe(true)
    expect(second.integration.id).toBe(first.integration.id)
    expect(second.integration.token).not.toBe(first.integration.token)
  })

  it('refuses a replayed state (C3)', async () => {
    const rig = await rigOf()
    const grant = await beginAuthorization(rig.faces, { organizationId: 'main', providerIdentifier: 'mock' })
    await completeAuthorization(rig.faces, { organizationId: 'main', stateToken: grant.stateToken, code: 'acct-1' })
    await expect(completeAuthorization(rig.faces, { organizationId: 'main', stateToken: grant.stateToken, code: 'acct-1' }))
      .rejects.toMatchObject({ code: 'OAUTH_STATE_INVALID' })
    expect(rig.storage.integrations()).toHaveLength(1)
  })

  it('refuses an expired state and refuses a cross-org state (C3)', async () => {
    const rig = await rigOf({ authStateSeconds: 1 })
    const grant = await beginAuthorization(rig.faces, { organizationId: 'main', providerIdentifier: 'mock' })
    rig.now.ms += 5_000
    await expect(completeAuthorization(rig.faces, { organizationId: 'main', stateToken: grant.stateToken, code: 'a' }))
      .rejects.toMatchObject({ code: 'OAUTH_STATE_INVALID' })
    const fresh = await beginAuthorization(rig.faces, { organizationId: 'main', providerIdentifier: 'mock' })
    await expect(completeAuthorization(rig.faces, { organizationId: 'other', stateToken: fresh.stateToken, code: 'a' }))
      .rejects.toMatchObject({ code: 'OAUTH_STATE_INVALID' })
  })

  it('refuses an unknown provider (C7-style unreachable instance)', async () => {
    const rig = await rigOf()
    await expect(beginAuthorization(rig.faces, { organizationId: 'main', providerIdentifier: 'nope' }))
      .rejects.toMatchObject({ code: 'CHANNEL_NOT_FOUND' })
  })
})

describe('governance — token renewal (C4/SY7)', () => {
  it('marks REFRESH_NEEDED and notifies when the renewal is refused', async () => {
    const rig = await rigOf({ refreshDenied: true, tokenLifetimeSeconds: 60 })
    const { integration } = await authorize(rig)
    rig.now.ms += 120_000
    const renewed = await renewExpiring(rig.faces)
    expect(renewed).toEqual([])
    const after = rig.storage.integrations().find((row) => row.id === integration.id)!
    expect(after.state).toBe('REFRESH_NEEDED')
    expect(rig.notices).toEqual([{ channelId: integration.id, reason: 'TOKEN_REFRESH_FAILED' }])
  })

  it('renews an expiring token and keeps ACTIVE', async () => {
    const rig = await rigOf({ tokenLifetimeSeconds: 60 })
    const { integration } = await authorize(rig)
    rig.now.ms += 30_000
    const renewed = await renewExpiring(rig.faces)
    expect(renewed).toEqual([integration.id])
    const after = rig.storage.integrations().find((row) => row.id === integration.id)!
    expect(after.state).toBe('ACTIVE')
    expect(after.token).toContain('refreshed')
  })

  it('skips a permanent token (no expiry, nothing to renew)', async () => {
    const rig = await rigOf()
    await authorize(rig)
    expect(await renewExpiring(rig.faces)).toEqual([])
  })
})

describe('governance — runtime refresh (C6)', () => {
  it('refreshes once and reports retryable', async () => {
    const rig = await rigOf()
    const { integration } = await authorize(rig)
    const outcome = await refreshForRetry(rig.faces, integration)
    expect(outcome.retryable).toBe(true)
    expect(outcome.integration.token).not.toBe(integration.token)
  })

  it('marks REFRESH_NEEDED and notifies when the runtime refresh is refused', async () => {
    const rig = await rigOf({ refreshDenied: true })
    const { integration } = await authorize(rig)
    const outcome = await refreshForRetry(rig.faces, integration)
    expect(outcome.retryable).toBe(false)
    expect(outcome.integration.state).toBe('REFRESH_NEEDED')
    expect(rig.notices).toHaveLength(1)
  })
})

describe('governance — state machine guards', () => {
  /** 播种一条渠道（指定状态；带刷新令牌以便重连路径可走）/ seeds one channel (state configurable; carrying a refresh token so the reconnect path can run) */
  async function seed(storage: PublishingStorage, state: IntegrationRow['state'] = 'ACTIVE'): Promise<IntegrationRow> {
    const row: IntegrationRow = {
      id: 'int-a', organizationId: 'main', internalId: 'acct', providerIdentifier: 'mock',
      name: 'Mock', token: 'tok', refreshToken: 'mock-refresh-acct', state, postingTimes: [540], createdAt: FIXED_NOW,
    }
    await storage.putIntegration(row)
    return row
  }

  it('disables and re-enables an active channel', async () => {
    const rig = await rigOf()
    await seed(rig.storage)
    const disabled = await applyChannelAction(rig.faces, { organizationId: 'main', channelId: 'int-a', action: 'disable' })
    expect(disabled.state).toBe('DISABLED')
    const enabled = await applyChannelAction(rig.faces, { organizationId: 'main', channelId: 'int-a', action: 'enable' })
    expect(enabled.state).toBe('ACTIVE')
  })

  it('soft-deletes on disconnect (history kept)', async () => {
    const rig = await rigOf()
    await seed(rig.storage)
    const gone = await applyChannelAction(rig.faces, { organizationId: 'main', channelId: 'int-a', action: 'disconnect' })
    expect(gone.state).toBe('DELETED')
    expect(gone.deletedAt).toBeDefined()
  })

  it('refuses to enable an already-active channel (illegal transition)', async () => {
    const rig = await rigOf()
    await seed(rig.storage, 'ACTIVE')
    await expect(applyChannelAction(rig.faces, { organizationId: 'main', channelId: 'int-a', action: 'enable' }))
      .rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
  })

  it('answers CHANNEL_NOT_FOUND for another organization\'s channel', async () => {
    const rig = await rigOf()
    await seed(rig.storage)
    await expect(applyChannelAction(rig.faces, { organizationId: 'other', channelId: 'int-a', action: 'disable' }))
      .rejects.toMatchObject({ code: 'CHANNEL_NOT_FOUND' })
  })

  it('reconnects a REFRESH_NEEDED channel back to ACTIVE (SY8)', async () => {
    const rig = await rigOf()
    const row = await seed(rig.storage, 'REFRESH_NEEDED')
    const back = await applyChannelAction(rig.faces, { organizationId: 'main', channelId: 'int-a', action: 'reconnect' })
    expect(back.state).toBe('ACTIVE')
    expect(back.token).not.toBe(row.token)
  })

  it('reconnect on an already-active channel is refused', async () => {
    const rig = await rigOf()
    await seed(rig.storage, 'ACTIVE')
    await expect(applyChannelAction(rig.faces, { organizationId: 'main', channelId: 'int-a', action: 'reconnect' }))
      .rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
  })

  it('stores a fresh credential in one write', async () => {
    const rig = await rigOf()
    const row = await seed(rig.storage)
    const updated = await storeCredential(rig.faces, row, { internalId: 'acct', accessToken: 'new-token' })
    expect(updated.token).toBe('new-token')
    expect(rig.storage.integrations()[0]?.token).toBe('new-token')
  })
})
