/**
 * 指标统计的验收锁（analytics.md N1–N4）：序列按日有点且带环比、令牌临近过期先续期、
 * 渠道不支持指标返回空序列、超范围天数被夹取；取不到指标不报发布失败。
 * Acceptance locks for analytics (analytics.md N1–N4): a daily series with a
 * period-over-period change, a renewal first when the token is near expiry, an
 * empty series for a channel without the capability, and a clamped day range; a
 * failed fetch never reads as a publish failure.
 * @module @veren/postiz/tests/analytics.spec
 */
import { describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { PublishingStorage } from '../src/store/store.ts'
import { fakeDomainStore } from './helpers/fake-storage.ts'
import { ChannelRegistry } from '../src/channel/registry.ts'
import { channelAnalytics, type AnalyticsFaces } from '../src/analytics/service.ts'
import { clampDays, percentageChange, MAX_DAYS, MIN_DAYS } from '../src/analytics/metrics.ts'
import { FIXED_NOW } from './helpers/rig.ts'

/** 造一套指标装备 / builds the analytics rig */
async function rigOf(options: {
  analytics?: boolean
  tokenExpiration?: string
  refreshable?: boolean
  fail?: boolean
  channelId?: string
  organizationId?: string
} = {}) {
  const tables = fakeDomainStore()
  const ctx = {
    storageDomain: { get: () => undefined, open: tables.open },
    logger: { info: () => undefined, warn: () => undefined },
  } as unknown as Context
  const storage = new PublishingStorage()
  await storage.open(ctx)
  const registry = new ChannelRegistry()
  registry.registerBuiltins({ mock: { analytics: options.analytics ?? true } })
  const channelId = options.channelId ?? 'int-a'
  await storage.putIntegration({
    id: channelId, organizationId: options.organizationId ?? 'main', internalId: 'acct-1',
    providerIdentifier: 'mock', name: 'Mock', token: 'tok-1', refreshToken: 'refresh-1',
    state: 'ACTIVE', postingTimes: [540], createdAt: '2026-01-01T00:00:00.000Z',
    ...(options.tokenExpiration === undefined ? {} : { tokenExpiration: options.tokenExpiration }),
  })
  const warnings: string[] = []
  const faces: AnalyticsFaces = {
    store: storage,
    registry,
    nowMs: () => Date.parse(FIXED_NOW),
    refresh: async (integration) => {
      if (options.refreshable === false) {
        const stale = { ...integration, state: 'REFRESH_NEEDED' as const }
        await storage.putIntegration(stale)
        return { integration: stale, retryable: false }
      }
      const next = { ...integration, token: 'tok-refreshed', tokenExpiration: '2026-01-02T10:00:00.000Z' }
      await storage.putIntegration(next)
      return { integration: next, retryable: true }
    },
    logger: { warn: (message) => { warnings.push(message) } },
  }
  if (options.fail === true) {
    const adapter = registry.adapterOf('mock')!
    adapter.analytics = () => Promise.reject(new Error('platform exploded'))
  }
  return { storage, faces, warnings }
}

describe('N1 series', () => {
  it('answers daily points with a period-over-period change', async () => {
    const { faces } = await rigOf()
    const answer = await channelAnalytics(faces, { organizationId: 'main', channelId: 'int-a', days: 7 })
    expect(answer.days).toBe(7)
    expect(answer.series.map((entry) => entry.label).sort()).toEqual(['followers', 'impressions'])
    const impressions = answer.series.find((entry) => entry.label === 'impressions')!
    expect(impressions.points).toHaveLength(7)
    expect(impressions.points[0]?.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(impressions.points.map((point) => point.total)).toEqual([...impressions.points.map((point) => point.total)].sort())
    expect(typeof impressions.percentageChange).toBe('number')
    expect(answer.renewed).toBe(false)
  })

  it('is deterministic for the same channel and day count', async () => {
    const first = await rigOf()
    const second = await rigOf()
    const one = await channelAnalytics(first.faces, { organizationId: 'main', channelId: 'int-a', days: 5 })
    const two = await channelAnalytics(second.faces, { organizationId: 'main', channelId: 'int-a', days: 5 })
    expect(one.series).toEqual(two.series)
  })

  it('answers 404 for a channel of another organization', async () => {
    const { faces } = await rigOf()
    await expect(channelAnalytics(faces, { organizationId: 'other', channelId: 'int-a' })).rejects.toMatchObject({ code: 'CHANNEL_NOT_FOUND' })
  })
})

describe('N2 renewal first', () => {
  it('renews an about-to-expire token before fetching', async () => {
    const { faces, storage } = await rigOf({ tokenExpiration: '2026-01-02T08:02:00.000Z' })
    const answer = await channelAnalytics(faces, { organizationId: 'main', channelId: 'int-a', days: 3 })
    expect(answer.renewed).toBe(true)
    expect(storage.integrations()[0]?.token).toBe('tok-refreshed')
    expect(answer.series.length).toBeGreaterThan(0)
  })

  it('answers empty and leaves the channel REFRESH_NEEDED when the renewal is refused', async () => {
    const { faces, storage } = await rigOf({ tokenExpiration: '2026-01-02T08:02:00.000Z', refreshable: false })
    const answer = await channelAnalytics(faces, { organizationId: 'main', channelId: 'int-a', days: 3 })
    expect(answer).toMatchObject({ series: [], renewed: true })
    expect(storage.integrations()[0]?.state).toBe('REFRESH_NEEDED')
  })
})

describe('N3 unsupported channel', () => {
  it('answers an empty series for a channel without the analytics capability', async () => {
    const { faces } = await rigOf({ analytics: false })
    const answer = await channelAnalytics(faces, { organizationId: 'main', channelId: 'int-a', days: 7 })
    expect(answer.series).toEqual([])
  })

  it('answers an empty series and logs when the platform fetch fails', async () => {
    const { faces, warnings } = await rigOf({ fail: true })
    const answer = await channelAnalytics(faces, { organizationId: 'main', channelId: 'int-a', days: 7 })
    expect(answer.series).toEqual([])
    expect(warnings[0]).toContain('analytics fetch failed')
  })
})

describe('N4 range handling', () => {
  it('clamps the day range into 1..90 and defaults to 7', async () => {
    expect(clampDays(undefined)).toBe(7)
    expect(clampDays(0)).toBe(MIN_DAYS)
    expect(clampDays(500)).toBe(MAX_DAYS)
    expect(clampDays(Number.NaN)).toBe(7)
    const { faces } = await rigOf()
    const huge = await channelAnalytics(faces, { organizationId: 'main', channelId: 'int-a', days: 500 })
    expect(huge.days).toBe(MAX_DAYS)
    expect(huge.series[0]?.points).toHaveLength(MAX_DAYS)
  })

  it('computes the percentage change without pretending on a zero base', () => {
    expect(percentageChange(0, 10)).toBe(0)
    expect(percentageChange(100, 150)).toBe(50)
    expect(percentageChange(100, 50)).toBe(-50)
  })
})
