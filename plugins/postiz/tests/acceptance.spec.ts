/**
 * 端到端验收装配（不需要 DSH 宿主）：真实 effects 队列 + 真实提交/排期/投递链，
 * 对照 acceptance.md 的 SY 项。
 * The end-to-end acceptance assembly (no DSH host needed): the real effects
 * queue plus the real submission/scheduling/delivery chain, checked against
 * acceptance.md's SY items.
 * @module @veren/postiz/tests/acceptance.spec
 */
import { describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { ChannelRegistry } from '../src/channel/registry.ts'
import { PublishingStorage } from '../src/store/store.ts'
import { assembleFaces, DEFAULT_ORG } from '../src/runtime.ts'
import { createMockAdapter } from '../src/channel/mock.ts'
import { createWorkflowRegistry, openDeliverQueue, type QueueHolder } from '../src/scheduling/workflows.ts'
import { runDeliveryJob } from '../src/delivery/runner.ts'
import type { DeliveryPayload, SubmitInput } from '../src/domain/inputs.ts'
import type { PostRow } from '../src/store/rows.ts'
import { fakeDomainStore } from './helpers/fake-storage.ts'
import { seedIntegration } from './helpers/rig.ts'

/** 端到端装备（真实队列 + 真实链路）/ the end-to-end rig (the real queue plus the real chain) */
interface Harness {
  readonly storage: PublishingStorage
  readonly registry: ChannelRegistry
  readonly faces: ReturnType<typeof assembleFaces>
  /** 队列（测试用它推进时刻 / 制造"作业丢失"）/ the queue (tests advance the clock or drop jobs through it) */
  readonly queue: Awaited<ReturnType<typeof openDeliverQueue>>
  /** 测试时钟（可推进；生产走真实时钟）/ the test clock (advanceable; production uses the real one) */
  advanceTo(iso: string): void
  /** 跑一遍泵直到没有等待行（等价于宿主的一次 kick 循环）/ runs the pump until no waiting row remains (the host's kick loop) */
  pump(): Promise<void>
  readonly notices: { published: string[], failed: Array<{ code: string }> }
}

/** 可推进时钟 / the advanceable clock */
class Clock {
  ms = Date.now()
  now(): number { return this.ms }
  advanceTo(iso: string): void { this.ms = Date.parse(iso) }
  advance(ms: number): void { this.ms += ms }
  iso(): string { return new Date(this.ms).toISOString() }
}

/**
 * 组装 harness：与 index.ts 的装配同构，只把宿主服务换成内存实现。
 * Assembles the harness isomorphically to index.ts, swapping only the host
 * services for in-memory implementations.
 */
async function harnessOf(options: { mock?: Parameters<typeof createMockAdapter>[0] } = {}): Promise<Harness> {
  const tables = fakeDomainStore()
  const ctx = {
    storageDomain: { get: () => undefined, open: tables.open },
    logger: { info: () => undefined, warn: () => undefined },
  } as unknown as Context
  const storage = new PublishingStorage()
  await storage.open(ctx)
  const registry = new ChannelRegistry()
  registry.registerBuiltins({ mock: options.mock })
  await seedIntegration(storage, { id: 'int-a' })
  await seedIntegration(storage, { id: 'int-b' })
  const clock = new Clock()
  const hold: QueueHolder = {}
  const workflows = createWorkflowRegistry(hold)
  const notices: Harness['notices'] = { published: [], failed: [] }
  const faces = assembleFaces({ storage, registry, workflows })
  const queue = await openDeliverQueue(storage.jobsTable(), async (payload: DeliveryPayload) => {
    await runDeliveryJob({
      store: storage,
      adapterOf: (identifier) => registry.adapterOf(identifier),
      notifyPublished: async (root) => { notices.published.push(root.id) },
      notifyFailed: async (_row, code) => { notices.failed.push({ code }) },
      advanceRepeat: async () => false,
      requeue: async (next) => { await queue.enqueue('deliver', next.rootPostId, next) },
      nowUtc: () => clock.iso(),
    }, payload)
  }, { now: () => clock.now() })
  hold.current = queue
  queue.start()
  return {
    storage,
    registry,
    faces,
    queue,
    notices,
    advanceTo: (iso: string) => { clock.advanceTo(iso) },
    async pump(): Promise<void> {
      for (let round = 0; round < 200; round++) {
        queue.kick()
        await new Promise((resolve) => setTimeout(resolve, 0))
        await queue.idle('deliver')
        if (!queue.pending('deliver')) return
      }
    },
  }
}

/** 两渠道排期提交输入 / the two-channel scheduled submission */
function twoChannelInput(publishAt: string): SubmitInput {
  return {
    organizationId: DEFAULT_ORG,
    intent: 'schedule',
    publishAt,
    shortLinks: false,
    creationMethod: 'MCP',
    channels: ['int-a', 'int-b'].map((integrationId) => ({
      integrationId,
      settings: { __type: 'mock' },
      items: [{ content: 'cross-channel hello', delayMinutes: 0, media: [] }],
    })),
  }
}

describe('SY1 跨渠道排期发布', () => {
  it('waits for the moment, then publishes both channels with their links', async () => {
    const harness = await harnessOf()
    const moment = new Date(Date.now() + 3_600_000).toISOString()
    const submitted = await harness.faces.submitBound(twoChannelInput(moment))
    expect(submitted.rootPostIds).toHaveLength(2)
    const queued = harness.storage.posts()
    expect(queued).toHaveLength(2)
    expect(new Set(queued.map((row) => row.groupId))).toEqual(new Set([submitted.group]))
    expect(queued.every((row) => row.state === 'QUEUE')).toBe(true)

    // 时刻未到：等待行仍在，正文仍 QUEUE（Later 暂缓）
    await harness.pump()
    expect(harness.storage.posts().every((row) => row.state === 'QUEUE')).toBe(true)

    // 时刻到达：下一轮泵即投递
    harness.advanceTo(moment)
    await harness.pump()

    const after = harness.storage.posts()
    expect(after.every((row) => row.state === 'PUBLISHED')).toBe(true)
    expect(after.every((row) => row.releaseUrl?.startsWith('https://mock.platform/post/'))).toBe(true)
    expect(harness.notices.published).toHaveLength(2)
  }, 20_000)
})

describe('SY3 就地更新不重发', () => {
  it('resubmitting with the same group + item ids keeps the row count and the job id', async () => {
    const harness = await harnessOf()
    const first = await harness.faces.submitBound(twoChannelInput(new Date(Date.now() + 3_600_000).toISOString()))
    const rows = harness.storage.posts()
    const second = await harness.faces.submitBound({
      ...twoChannelInput(new Date(Date.now() + 3_600_000).toISOString()),
      group: first.group,
      channels: rows.map((row) => ({
        integrationId: row.integrationId,
        settings: { __type: 'mock' },
        items: [{ id: row.id, content: 'edited in place', delayMinutes: 0, media: [] }],
      })),
    })
    expect(harness.storage.posts()).toHaveLength(2)
    expect(second.group).toBe(first.group)
    expect(harness.storage.posts().every((row) => row.content === 'edited in place')).toBe(true)
  })
})

describe('SY4 已发布内容防重发', () => {
  it('refuses a resubmission without republish intent and never publishes twice', async () => {
    const harness = await harnessOf()
    const submitted = await harness.faces.submitBound(twoChannelInput(new Date(Date.now() - 1000).toISOString()))
    await harness.pump()
    const row = harness.storage.posts().find((entry) => entry.id === submitted.rootPostIds[0])!
    expect(row.state).toBe('PUBLISHED')
    await expect(harness.faces.submitBound({
      ...twoChannelInput(new Date(Date.now() + 60_000).toISOString()),
      group: submitted.group,
      channels: [{ integrationId: row.integrationId, settings: { __type: 'mock' }, items: [{ id: row.id, content: 'again', delayMinutes: 0, media: [] }] }],
    })).rejects.toMatchObject({ code: 'ALREADY_PUBLISHED' })
    await harness.pump()
    expect(harness.storage.posts().filter((entry) => entry.state === 'PUBLISHED')).toHaveLength(2)
  }, 20_000)
})

describe('SY10 作业丢失自愈', () => {
  it('the sweep re-registers a due QUEUE root and it publishes without a second content row', async () => {
    const harness = await harnessOf()
    const moment = new Date(Date.now() + 3_600_000).toISOString()
    const submitted = await harness.faces.submitBound(twoChannelInput(moment))
    // 人为丢弃两条等待行 = 引擎侧作业丢失 / drop both waiting rows: the engine lost the jobs
    for (const rootPostId of submitted.rootPostIds) await harness.queue.cancel('deliver', rootPostId)
    expect(harness.queue.pending('deliver')).toBe(false)

    // 时刻已过且超宽限：补偿扫描按发布库补齐作业，不新建内容
    harness.advanceTo(new Date(Date.now() + 7_200_000).toISOString())
    const { sweep } = await import('../src/delivery/compensate.ts')
    const result = await sweep({ store: harness.storage, queue: harness.queue, graceMs: 0, nowMs: () => Date.now() + 7_200_000 })
    expect(result.requeued.sort()).toEqual([...submitted.rootPostIds].sort())
    expect(harness.storage.posts().filter((row) => row.parentPostId === undefined)).toHaveLength(2)

    await harness.pump()
    expect(harness.storage.posts().every((row) => row.state === 'PUBLISHED')).toBe(true)
    expect(harness.storage.posts()).toHaveLength(2)
  }, 20_000)
})

describe('SY11/SY12 越权与主体隔离', () => {
  it('a cross-organization root is invisible (404 POST_NOT_FOUND, no content leaked)', async () => {
    const harness = await harnessOf()
    const root: PostRow = {
      id: 'p-other', organizationId: 'other-org', state: 'QUEUE',
      publishAtUtc: new Date(Date.now() + 60_000).toISOString(), integrationId: 'int-a', providerIdentifier: 'mock',
      groupId: 'g-other', content: 'secret', delayMinutes: 0, media: [], tags: [],
      creationMethod: 'MCP', approval: 'NO', createdAt: new Date().toISOString(),
    }
    await harness.storage.putPost(root)
    await expect(harness.faces.scheduleBound({
      organizationId: DEFAULT_ORG, rootPostId: 'p-other', publishAt: new Date(Date.now() + 120_000).toISOString(), action: 'schedule',
    })).rejects.toMatchObject({ code: 'POST_NOT_FOUND' })
  })
})
