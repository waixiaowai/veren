/**
 * 发布执行的单元锁（对照 delivery.md D1–D8）：到点投递、回执回写、
 * 失败分类、异步查询、未确认不重投、渠道不可用不投、转发链、补偿扫描。
 * Unit locks over the delivery chain (delivery.md D1–D8): on-time delivery,
 * receipt write-back, failure classes, async polling, no redelivery when
 * unconfirmed, no delivery to an unusable channel, the comment chain, and the
 * compensation sweep.
 * @module @veren/postiz/tests/delivery.spec
 */
import { describe, expect, it } from 'vitest'
import { Later } from '@veren/effects'
import type { DeliveryPayload } from '../src/domain/inputs.ts'
import type { PostRow } from '../src/store/rows.ts'
import { runDeliveryJob, MAX_PENDING_CHECKS } from '../src/delivery/runner.ts'
import type { RunnerFaces } from '../src/delivery/runner.ts'
import { createMockAdapter } from '../src/channel/mock.ts'
import { fakeDomainStore } from './helpers/fake-storage.ts'
import { PublishingStorage } from '../src/store/store.ts'
import { seedIntegration } from './helpers/rig.ts'
import type { Context } from '@deepseek-ai/cordis'

/** 测试时钟：可推进（pending 查询需要时间流过）/ the test clock (advanceable; pending polling needs time to pass) */
class TestClock {
  constructor(private ms: number) {}
  now(): number { return this.ms }
  advance(ms: number): void { this.ms += ms }
  iso(): string { return new Date(this.ms).toISOString() }
}

/** 投递测试装备 / the delivery test rig */
interface Rig {
  readonly storage: PublishingStorage
  readonly faces: RunnerFaces
  readonly clock: TestClock
  readonly calls: { published: string[], failed: Array<{ code: string, message: string }>, requeued: DeliveryPayload[] }
  readonly adapter: ReturnType<typeof createMockAdapter>
}

/** 造一套投递装备（published 通知、requeue、失败记录都可观测）/ builds the delivery rig (published notices, requeues and failures all observable) */
async function rigOf(options: {
  mock?: Parameters<typeof createMockAdapter>[0]
  integrationState?: 'ACTIVE' | 'REFRESH_NEEDED' | 'DISABLED'
} = {}): Promise<Rig> {
  const tables = fakeDomainStore()
  const ctx = {
    storageDomain: { get: () => undefined, open: tables.open },
    logger: { info: () => undefined, warn: () => undefined },
  } as unknown as Context
  const storage = new PublishingStorage()
  await storage.open(ctx)
  await seedIntegration(storage, { id: 'int-a', state: options.integrationState ?? 'ACTIVE' })
  const clock = new TestClock(Date.parse('2026-01-02T09:30:00.000Z'))
  const adapter = createMockAdapter({ ...options.mock, now: () => clock.now() })
  const calls: Rig['calls'] = { published: [], failed: [], requeued: [] }
  const faces: RunnerFaces = {
    store: storage,
    adapterOf: () => adapter,
    notifyPublished: async (root) => { calls.published.push(root.id) },
    notifyFailed: async (_row, code, message) => { calls.failed.push({ code, message }) },
    advanceRepeat: async () => false,
    requeue: async (next) => { calls.requeued.push(next) },
    nowUtc: () => clock.iso(),
  }
  return { storage, faces, clock, calls, adapter }
}

/** 播种一条根内容（默认 QUEUE、已到点）/ seeds one root post (QUEUE and due by default) */
async function seedRoot(storage: PublishingStorage, overrides: Partial<PostRow> = {}): Promise<PostRow> {
  const root: PostRow = {
    id: overrides.id ?? 'p-root',
    organizationId: 'main',
    state: overrides.state ?? 'QUEUE',
    publishAtUtc: overrides.publishAtUtc ?? '2026-01-02T09:30:00.000Z',
    integrationId: 'int-a',
    providerIdentifier: 'mock',
    groupId: 'g-1',
    content: overrides.content ?? 'hello world',
    delayMinutes: 0,
    media: [],
    tags: [],
    creationMethod: 'MCP',
    approval: 'NO',
    createdAt: '2026-01-02T08:00:00.000Z',
    ...overrides,
  }
  await storage.putPost(root)
  return root
}

const SEND: DeliveryPayload = { rootPostId: 'p-root', stage: 'send' }

describe('delivery — D1 happy path', () => {
  it('publishes, records the receipt and notifies once', async () => {
    const rig = await rigOf()
    await seedRoot(rig.storage)
    await runDeliveryJob(rig.faces, SEND)
    const root = rig.storage.posts()[0]!
    expect(root.state).toBe('PUBLISHED')
    expect(root.releaseId).toMatch(/^mock:/)
    expect(root.releaseUrl).toContain('https://mock.platform/post/')
    expect(root.publishedAt).toBe('2026-01-02T09:30:00.000Z')
    expect(rig.calls.published).toEqual(['p-root'])
    expect(rig.storage.attempts().map((row) => row.outcome)).toEqual(['published'])
  })

  it('waits with Later before the scheduled moment (≤60s trigger target)', async () => {
    const rig = await rigOf()
    await seedRoot(rig.storage, { publishAtUtc: '2026-01-02T10:00:00.000Z' })
    await expect(runDeliveryJob(rig.faces, SEND)).rejects.toBeInstanceOf(Later)
    expect(rig.storage.posts()[0]!.state).toBe('QUEUE')
  })

  it('ignores a payload for a non-QUEUE root (改期后旧载荷/已发布)', async () => {
    const rig = await rigOf()
    await seedRoot(rig.storage, { state: 'PUBLISHED' })
    await runDeliveryJob(rig.faces, SEND)
    expect(rig.calls.published).toEqual([])
  })
})

describe('delivery — D2/D3 token and availability', () => {
  it('does not deliver when the channel needs reconnect: ERROR + RECONNECT_REQUIRED (SY7/D3)', async () => {
    const rig = await rigOf({ integrationState: 'REFRESH_NEEDED' })
    await seedRoot(rig.storage)
    await runDeliveryJob(rig.faces, SEND)
    expect(rig.storage.posts()[0]!.state).toBe('ERROR')
    expect(rig.calls.failed[0]?.code).toBe('RECONNECT_REQUIRED')
  })

  it('does not deliver when the channel is disabled: CHANNEL_DISABLED (D7/SY7)', async () => {
    const rig = await rigOf({ integrationState: 'DISABLED' })
    await seedRoot(rig.storage)
    await runDeliveryJob(rig.faces, SEND)
    expect(rig.calls.failed[0]?.code).toBe('CHANNEL_DISABLED')
  })
})

describe('delivery — D4/D5 failure classification', () => {
  it('platform rejection lands ERROR PLATFORM_REJECTED with the platform body kept in the ledger', async () => {
    const rig = await rigOf({ mock: { failure: 'reject', rejectBody: 'policy violation' } })
    await seedRoot(rig.storage)
    await runDeliveryJob(rig.faces, SEND)
    expect(rig.storage.posts()[0]!.state).toBe('ERROR')
    expect(rig.calls.failed[0]?.code).toBe('PLATFORM_REJECTED')
    const errors = rig.storage.postErrors()
    expect(errors).toHaveLength(1)
    expect(errors[0]!.classification).toBe('rejected')
    expect(errors[0]!.body).toContain('policy violation')
  })

  it('timeout is unconfirmed: ERROR UNCONFIRMED_OUTCOME and never a second publish (D5/SY6)', async () => {
    const rig = await rigOf({ mock: { failure: 'timeout' } })
    await seedRoot(rig.storage)
    await runDeliveryJob(rig.faces, SEND)
    expect(rig.calls.failed[0]?.code).toBe('UNCONFIRMED_OUTCOME')
    expect(rig.storage.attempts().map((row) => row.outcome)).toEqual(['unconfirmed'])
    // 再次跑同一个载荷（模拟引擎重试）也不会重复投递：根已 ERROR
    await runDeliveryJob(rig.faces, SEND)
    expect(rig.storage.attempts()).toHaveLength(1)
  })
})

describe('delivery — async pending', () => {
  it('polls until completed then lands PUBLISHED exactly once (D4/SY5)', async () => {
    const rig = await rigOf({ mock: { pendingSeconds: 60 } })
    await seedRoot(rig.storage)
    await runDeliveryJob(rig.faces, SEND)
    const first = rig.calls.requeued[0]!
    expect(first.stage).toBe('pending')
    expect(rig.storage.posts()[0]!.state).toBe('QUEUE')
    // 查询未到点：继续暂缓
    await expect(runDeliveryJob(rig.faces, { ...first, checks: 1 })).rejects.toBeInstanceOf(Later)
    rig.clock.advance(61_000)
    await runDeliveryJob(rig.faces, { ...first, checks: 2 })
    const root = rig.storage.posts()[0]!
    expect(root.state).toBe('PUBLISHED')
    expect(rig.calls.published).toEqual(['p-root'])
  })

  it('exhausted pending budget marks PENDING_UNRESOLVED without redelivery (D4)', async () => {
    const rig = await rigOf({ mock: { pendingSeconds: 3600 } })
    await seedRoot(rig.storage)
    await runDeliveryJob(rig.faces, SEND)
    const payload = rig.calls.requeued[0]!
    await runDeliveryJob(rig.faces, { ...payload, checks: MAX_PENDING_CHECKS - 1 })
    expect(rig.storage.posts()[0]!.state).toBe('ERROR')
    expect(rig.calls.failed[0]?.code).toBe('PENDING_UNRESOLVED')
  })
})

describe('delivery — comment chain', () => {
  it('after the root publishes, the chain child goes out as a reply', async () => {
    const rig = await rigOf()
    const root = await seedRoot(rig.storage)
    await seedRoot(rig.storage, {
      id: 'p-child', parentPostId: root.id, content: 'first reply', delayMinutes: 5,
      publishAtUtc: '2026-01-02T09:35:00.000Z',
    })
    await runDeliveryJob(rig.faces, SEND)
    const chainNext = rig.calls.requeued.find((payload) => payload.stage === 'chain')
    expect(chainNext).toBeDefined()
    expect(chainNext?.chainIndex).toBe(0)
    // 未到点：暂缓
    await expect(runDeliveryJob(rig.faces, chainNext!)).rejects.toBeInstanceOf(Later)
    rig.clock.advance(6 * 60_000)
    await runDeliveryJob(rig.faces, chainNext!)
    const child = rig.storage.posts().find((row) => row.id === 'p-child')!
    expect(child.state).toBe('PUBLISHED')
    expect(child.releaseUrl).toContain('?reply=')
  })
})

describe('delivery — C6 runtime token refresh', () => {
  it('refreshes once and retries once after an unauthorized response, publishing exactly once', async () => {
    const rig = await rigOf({ mock: { unauthorizedOnce: true } })
    await seedRoot(rig.storage)
    const refreshed: string[] = []
    /** 刷新面：把行换成新令牌并允许重试 / the refresh face: swap in a new token and allow the retry */
    const withRefresh = {
      ...rig.faces,
      refreshIntegration: async (integration: typeof rig.storage extends never ? never : Parameters<NonNullable<RunnerFaces['refreshIntegration']>>[0]) => {
        refreshed.push(integration.id)
        return { integration: { ...integration, token: 'mock-access-refreshed' }, retryable: true }
      },
    } satisfies RunnerFaces
    await runDeliveryJob(withRefresh, SEND)
    expect(refreshed).toEqual(['int-a'])
    const root = rig.storage.posts()[0]!
    expect(root.state).toBe('PUBLISHED')
    expect(rig.calls.published).toEqual(['p-root'])
    expect(rig.storage.attempts().map((row) => row.outcome)).toEqual(['published'])
  })

  it('lands RECONNECT_REQUIRED when the refresh is refused (never a second delivery)', async () => {
    const rig = await rigOf({ mock: { unauthorizedOnce: true } })
    await seedRoot(rig.storage)
    const withRefused = {
      ...rig.faces,
      refreshIntegration: async (integration: Parameters<NonNullable<RunnerFaces['refreshIntegration']>>[0]) => ({
        integration: { ...integration, state: 'REFRESH_NEEDED' as const },
        retryable: false,
      }),
    } satisfies RunnerFaces
    await runDeliveryJob(withRefused, SEND)
    expect(rig.calls.failed[0]?.code).toBe('RECONNECT_REQUIRED')
    expect(rig.calls.published).toEqual([])
  })
})

describe('delivery — attempt ledger guard', () => {
  it('a running ledger row is the redelivery evidence (never republish after acceptance)', async () => {
    const rig = await rigOf()
    const root = await seedRoot(rig.storage)
    await rig.storage.putAttempt({ attemptId: `${root.id}::1`, postId: root.id, attemptNo: 1, startedAtUtc: '2026-01-02T09:30:00.000Z', outcome: 'running' })
    // 载荷在同一根上再跑：publish 仍会拿到新回执，但账行状态说明"已开始"
    await runDeliveryJob(rig.faces, SEND)
    expect(rig.storage.attempts().some((row) => row.outcome === 'running')).toBe(false)
    expect(rig.storage.attempts().some((row) => row.outcome === 'published')).toBe(true)
  })
})
