/**
 * 排期编组的单元锁（对照 scheduling.md S1–S6）与补偿扫描（D8/SY10）：
 * 改期重建作业、已发布护栏、时隙建议、重复链等待、整组改期、登记失败补偿。
 * Unit locks over scheduling (S1–S6) and the compensation sweep (D8/SY10):
 * reschedule rebuilding the job, the published guard, slot suggestion, the
 * repeat wait, a whole-group move, and a failed registration recovered by the
 * sweep.
 * @module @veren/postiz/tests/scheduling.spec
 */
import { describe, expect, it } from 'vitest'
import { MemoryEffectStorage, Effects } from '@veren/effects'
import type { PostizPayloadMap } from '../src/scheduling/workflows.ts'
import type { DeliveryPayload } from '../src/domain/inputs.ts'
import { schedule, nextRepeatWaitMs, workflowIdOf } from '../src/scheduling/scheduler.ts'
import { suggestSlot } from '../src/scheduling/slots.ts'
import { sweep } from '../src/delivery/compensate.ts'
import { submit } from '../src/authoring/submit.ts'
import { jobLedgerOf, schedulerFacesOf, submitRigOf } from './helpers/rig.ts'
import type { PostRow } from '../src/store/rows.ts'
import { fakeDomainStore } from './helpers/fake-storage.ts'
import { PublishingStorage } from '../src/store/store.ts'
import type { Context } from '@deepseek-ai/cordis'
import { seedIntegration } from './helpers/rig.ts'

/** 播种一条 QUEUE 根（可指定时刻）/ seeds one QUEUE root (moment configurable) */
async function seedQueued(storage: PublishingStorage, overrides: Partial<PostRow> = {}): Promise<PostRow> {
  const row: PostRow = {
    id: 'p-root', organizationId: 'main', state: 'QUEUE',
    publishAtUtc: '2026-01-02T09:30:00.000Z', integrationId: 'int-a', providerIdentifier: 'mock',
    groupId: 'g-1', content: 'hello', delayMinutes: 0, media: [], tags: [],
    creationMethod: 'MCP', approval: 'NO', createdAt: '2026-01-02T08:00:00.000Z',
    ...overrides,
  }
  await storage.putPost(row)
  return row
}

describe('schedule — S1 reschedule rebuilds the same job', () => {
  it('terminates the old job then starts the same job id', async () => {
    const { storage, jobs } = await submitRigOf()
    await seedQueued(storage)
    const result = await schedule(schedulerFacesOf(storage, jobs), {
      organizationId: 'main', rootPostId: 'p-root', publishAt: '2026-01-03T09:30:00Z', action: 'schedule',
    })
    expect(result.workflowId).toBe(workflowIdOf('p-root'))
    expect(jobs.terminated).toEqual(['p-root'])
    expect(jobs.started.get('p-root')).toBe('2026-01-03T09:30:00.000Z')
    expect(storage.posts()[0]!.publishAtUtc).toBe('2026-01-03T09:30:00.000Z')
    expect(storage.posts()[0]!.state).toBe('QUEUE')
  })

  it('update only moves the moment and starts no job', async () => {
    const { storage, jobs } = await submitRigOf()
    await seedQueued(storage)
    const result = await schedule(schedulerFacesOf(storage, jobs), {
      organizationId: 'main', rootPostId: 'p-root', publishAt: '2026-01-03T09:30:00Z',
    })
    expect(result.workflowStarted).toBe(false)
    expect(jobs.terminated).toEqual([])
    expect(storage.posts()[0]!.publishAtUtc).toBe('2026-01-03T09:30:00.000Z')
  })

  it('a missing root is POST_NOT_FOUND (404)', async () => {
    const { storage, jobs } = await submitRigOf()
    await expect(schedule(schedulerFacesOf(storage, jobs), {
      organizationId: 'main', rootPostId: 'absent', publishAt: '2026-01-03T09:30:00Z', action: 'schedule',
    })).rejects.toMatchObject({ code: 'POST_NOT_FOUND' })
  })
})

describe('schedule — S2 published guard', () => {
  it('refuses to reschedule a published root without republish (403 ALREADY_PUBLISHED / SY4)', async () => {
    const { storage, jobs } = await submitRigOf()
    await seedQueued(storage, { state: 'PUBLISHED', releaseUrl: 'https://mock.platform/post/1' })
    await expect(schedule(schedulerFacesOf(storage, jobs), {
      organizationId: 'main', rootPostId: 'p-root', publishAt: '2026-01-03T09:30:00Z', action: 'schedule',
    })).rejects.toMatchObject({ code: 'ALREADY_PUBLISHED' })
    expect(storage.posts()[0]!.state).toBe('PUBLISHED')
    expect(jobs.started.size).toBe(0)
  })

  it('an ERROR root requeues for free (SY13 recovery path)', async () => {
    const { storage, jobs } = await submitRigOf()
    await seedQueued(storage, { state: 'ERROR', error: 'platform rejected' })
    const result = await schedule(schedulerFacesOf(storage, jobs), {
      organizationId: 'main', rootPostId: 'p-root', publishAt: '2026-01-03T09:30:00Z', action: 'schedule',
    })
    expect(result.state).toBe('QUEUE')
    expect(storage.posts()[0]!.error).toBeUndefined()
  })

  it('a past moment acts as publish-now but stays one delivery', async () => {
    const { storage, jobs } = await submitRigOf()
    await seedQueued(storage)
    const result = await schedule(schedulerFacesOf(storage, jobs), {
      organizationId: 'main', rootPostId: 'p-root', publishAt: '2020-01-01T00:00:00Z', action: 'schedule',
    })
    expect(result.publishAtUtc).toBe('2026-01-02T08:00:00.000Z')
    expect(jobs.started.size).toBe(1)
  })
})

describe('schedule — S4 repeat wait', () => {
  it('waits interval minus the elapsed publish time', () => {
    const published = '2026-01-02T10:00:00.000Z'
    const nowMs = Date.parse(published) + 10 * 60_000
    const row = { publishAtUtc: published, publishedAt: published, state: 'PUBLISHED' } as PostRow
    expect(nextRepeatWaitMs(row, nowMs, 3)).toBe(3 * 86_400_000 - 10 * 60_000)
  })

  it('never goes negative (no stacking)', () => {
    const published = '2026-01-02T10:00:00.000Z'
    const nowMs = Date.parse(published) + 4 * 86_400_000
    const row = { publishAtUtc: published, publishedAt: published, state: 'PUBLISHED' } as PostRow
    expect(nextRepeatWaitMs(row, nowMs, 3)).toBe(0)
  })
})

describe('schedule — S3 slot suggestion', () => {
  it('falls back to the next day when the day is full', () => {
    const suggestion = suggestSlot({
      postingTimes: [540],
      takenMomentsUtc: ['2026-01-02T09:00:00.000Z'],
      fromUtc: '2026-01-02T08:00:00.000Z',
      nowMs: Date.parse('2026-01-02T08:00:00.000Z'),
    })
    expect(suggestion.basis).toBe('configured')
    expect(suggestion.publishAtUtc).toBe('2026-01-03T09:00:00.000Z')
  })
})

describe('schedule — S5 whole group move', () => {
  it('moving each root keeps one group and rebuilds one job per root', async () => {
    const { storage, faces, jobs } = await submitRigOf()
    const submitted = await submit(faces, {
      organizationId: 'main', intent: 'schedule', publishAt: '2026-01-02T09:30:00Z',
      shortLinks: false, creationMethod: 'MCP',
      channels: ['int-a', 'int-b'].map((integrationId) => ({
        integrationId, settings: { __type: 'mock' },
        items: [{ content: 'hello', delayMinutes: 0, media: [] }],
      })),
    })
    jobs.started.clear()
    const scheduler = schedulerFacesOf(storage, jobs)
    for (const rootPostId of submitted.rootPostIds) {
      await schedule(scheduler, { organizationId: 'main', rootPostId, publishAt: '2026-01-04T10:00:00Z', action: 'schedule' })
    }
    const rows = storage.posts()
    expect(new Set(rows.map((row) => row.groupId))).toEqual(new Set([submitted.group]))
    expect(rows.every((row) => row.publishAtUtc === '2026-01-04T10:00:00.000Z')).toBe(true)
    expect(jobs.started.size).toBe(2)
  })
})

describe('compensation sweep — D8/SY10', () => {
  /** 内存 effects 队列（与生产同心的核）/ the in-memory effects queue (the same core as production) */
  async function queueOf(): Promise<Effects<PostizPayloadMap>> {
    return await Effects.open<PostizPayloadMap>(new MemoryEffectStorage())
  }

  it('re-registers a due QUEUE root that has no waiting job', async () => {
    const tables = fakeDomainStore()
    const ctx = {
      storageDomain: { get: () => undefined, open: tables.open },
      logger: { info: () => undefined, warn: () => undefined },
    } as unknown as Context
    const storage = new PublishingStorage()
    await storage.open(ctx)
    await seedIntegration(storage, { id: 'int-a' })
    await seedQueued(storage, { publishAtUtc: '2026-01-02T09:30:00.000Z' })
    const queue = await queueOf()
    const result = await sweep({ store: storage, queue, graceMs: 0, nowMs: () => Date.parse('2026-01-02T10:00:00.000Z') })
    expect(result.requeued).toEqual(['p-root'])
    expect(queue.pending('deliver', 'p-root')).toBe(true)
  })

  it('leaves a not-yet-due root and a repeat root alone (no continuous catch-up)', async () => {
    const tables = fakeDomainStore()
    const ctx = {
      storageDomain: { get: () => undefined, open: tables.open },
      logger: { info: () => undefined, warn: () => undefined },
    } as unknown as Context
    const storage = new PublishingStorage()
    await storage.open(ctx)
    await seedIntegration(storage, { id: 'int-a' })
    await seedQueued(storage, { id: 'future', publishAtUtc: '2026-01-02T23:00:00.000Z' })
    await seedQueued(storage, { id: 'repeat', publishAtUtc: '2026-01-02T09:00:00.000Z', intervalInDays: 3 })
    const queue = await queueOf()
    const result = await sweep({ store: storage, queue, graceMs: 0, nowMs: () => Date.parse('2026-01-02T10:00:00.000Z') })
    expect(result.requeued).toEqual([])
  })

  it('skips a root that already has a waiting job (idempotent)', async () => {
    const tables = fakeDomainStore()
    const ctx = {
      storageDomain: { get: () => undefined, open: tables.open },
      logger: { info: () => undefined, warn: () => undefined },
    } as unknown as Context
    const storage = new PublishingStorage()
    await storage.open(ctx)
    await seedIntegration(storage, { id: 'int-a' })
    await seedQueued(storage)
    const queue = await queueOf()
    await queue.enqueue('deliver', 'p-root', { rootPostId: 'p-root', stage: 'send' })
    const result = await sweep({ store: storage, queue, graceMs: 0, nowMs: () => Date.parse('2026-01-02T10:00:00.000Z') })
    expect(result.requeued).toEqual([])
  })
})

describe('schedule — S6 failed registration falls to the sweep', () => {
  it('returns workflowStarted=false and leaves the row queued', async () => {
    const { storage, faces } = await submitRigOf({ failStart: true })
    const result = await submit(faces, {
      organizationId: 'main', intent: 'schedule', publishAt: '2026-01-02T09:30:00Z',
      shortLinks: false, creationMethod: 'MCP',
      channels: [{ integrationId: 'int-a', settings: { __type: 'mock' }, items: [{ content: 'hello', delayMinutes: 0, media: [] }] }],
    })
    expect(result.workflowStarted).toBe(false)
    expect(storage.posts()[0]!.state).toBe('QUEUE')
    void jobLedgerOf
  })
})
