/**
 * 媒体库的验收锁（media.md M1–M4）：状态从处理中变可用、存储失败回滚记录、
 * 转码失败只影响可用性（草稿仍可存、投递被拒）、软删不影响已发布内容。
 * Acceptance locks for the media library (media.md M1–M4): the status turns from
 * processing to ready, a storage failure rolls the record back, a processing
 * failure only affects usability (drafts save, delivery is refused), and a
 * soft deletion leaves published content alone.
 * @module @veren/postiz/tests/media.spec
 */
import { describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { PublishingStorage } from '../src/store/store.ts'
import { fakeDomainStore } from './helpers/fake-storage.ts'
import {
  createDefaultProcessor, createFingerprintBlobStore, ingestMedia, listMediaOf, removeMedia,
  runMediaProcessing, type MediaBlobStore, type MediaFaces,
} from '../src/media/library.ts'
import { judgeMediaRefs, assertMediaReady } from '../src/media/readiness.ts'
import { createTicketService } from '../src/media/tickets.ts'
import { submit } from '../src/authoring/submit.ts'
import type { SubmitInput } from '../src/domain/inputs.ts'
import { ChannelRegistry } from '../src/channel/registry.ts'
import { seedIntegration, FIXED_NOW } from './helpers/rig.ts'

/** 造一套媒体装备 / builds the media rig */
async function rigOf(options: { blobs?: MediaBlobStore, enqueued?: string[] } = {}) {
  const tables = fakeDomainStore()
  const ctx = {
    storageDomain: { get: () => undefined, open: tables.open },
    logger: { info: () => undefined, warn: () => undefined },
  } as unknown as Context
  const storage = new PublishingStorage()
  await storage.open(ctx)
  const enqueued = options.enqueued ?? []
  const faces: MediaFaces = {
    store: storage,
    blobs: options.blobs ?? createFingerprintBlobStore(),
    nowUtc: () => FIXED_NOW,
    newId: () => `md-${String(enqueued.length + 1)}`,
    enqueueProcessing: async (assetId) => { enqueued.push(assetId) },
  }
  return { storage, faces, enqueued }
}

/** 一条图素材的入库入参 / one image ingest input */
function imageInput(name = 'cover.png') {
  return { organizationId: 'main', source: 'file' as const, name, type: 'image' as const, fileSize: 1024, alt: '封面' }
}

describe('M1 ingest → ready', () => {
  it('registers processing, stores, enqueues and turns ready', async () => {
    const { storage, faces, enqueued } = await rigOf()
    const asset = await ingestMedia(faces, imageInput())
    expect(asset).toMatchObject({ status: 'processing', name: 'cover.png' })
    expect(asset.path).toContain('media/main/')
    expect(enqueued).toEqual([asset.id])
    await runMediaProcessing({ store: storage, processor: createDefaultProcessor(), nowUtc: () => FIXED_NOW }, asset.id)
    expect(storage.media()[0]).toMatchObject({ status: 'ready' })
    expect(storage.media()[0]?.thumbnail).toContain('.thumb')
  })

  it('reuses an asset for the same fingerprint (URL reuse)', async () => {
    const { faces } = await rigOf()
    const first = await ingestMedia(faces, { ...imageInput(), fingerprint: 'url-1' })
    const second = await ingestMedia(faces, { ...imageInput('another.png'), fingerprint: 'url-1' })
    expect(second.id).toBe(first.id)
  })
})

describe('M2 storage failure', () => {
  it('rolls the record to error and throws, leaving no object-less record', async () => {
    const failing: MediaBlobStore = { put: () => Promise.resolve({ ok: false, reason: 'bucket unreachable' }) }
    const { storage, faces } = await rigOf({ blobs: failing })
    await expect(ingestMedia(faces, imageInput())).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    const row = storage.media()[0]
    expect(row).toMatchObject({ status: 'error', processingError: 'bucket unreachable' })
    expect(row?.path).toBeUndefined()
  })
})

describe('M3 processing failure', () => {
  it('marks error with the reason and keeps the record', async () => {
    const { storage, faces } = await rigOf()
    const asset = await ingestMedia(faces, { ...imageInput(), fileSize: 999_999_999 })
    const failed = await runMediaProcessing({ store: storage, processor: createDefaultProcessor({ maxBytes: 1024 }), nowUtc: () => FIXED_NOW }, asset.id)
    void failed
    expect(storage.media()[0]).toMatchObject({ status: 'error' })
    expect(storage.media()[0]?.processingError).toContain('上限')
  })

  it('still saves a draft but refuses delivery for a processing asset', async () => {
    const { storage, faces } = await rigOf()
    const asset = await ingestMedia(faces, imageInput())
    const refs = [{ path: asset.path ?? '' }]
    const verdicts = judgeMediaRefs(storage, refs)
    expect(verdicts[0]).toMatchObject({ ok: false })
    expect(verdicts[0]?.reason).toContain('仍在处理中')
    await expect(submitFor(storage, refs, 'now')).rejects.toMatchObject({ code: 'MEDIA_INVALID' })
    await expect(submitFor(storage, refs, 'draft')).resolves.toMatchObject({ state: 'DRAFT' })
  })

  it('refuses delivery for a failed asset with its reason', async () => {
    const { storage, faces } = await rigOf()
    const asset = await ingestMedia(faces, imageInput())
    await storage.putMedia({ ...storage.media()[0]!, status: 'error', processingError: 'transcode crashed' })
    const verdicts = judgeMediaRefs(storage, [{ path: asset.path ?? '' }])
    expect(verdicts[0]?.reason).toContain('transcode crashed')
    expect(() => assertMediaReady(storage, [{ path: asset.path ?? '' }])).toThrow(/transcode crashed/)
  })
})

describe('M4 removal', () => {
  it('soft-deletes the asset without touching published content', async () => {
    const { storage, faces } = await rigOf()
    const asset = await ingestMedia(faces, imageInput())
    await runMediaProcessing({ store: storage, processor: createDefaultProcessor(), nowUtc: () => FIXED_NOW }, asset.id)
    await storage.putPost({
      id: 'p-published', organizationId: 'main', state: 'PUBLISHED', publishAtUtc: FIXED_NOW,
      integrationId: 'int-a', providerIdentifier: 'mock', groupId: 'g-1', content: 'with media',
      delayMinutes: 0, media: [{ path: asset.path ?? '' }], tags: [], creationMethod: 'WEB', approval: 'NO', createdAt: FIXED_NOW,
    })
    const removed = await removeMedia({ store: storage, nowUtc: () => FIXED_NOW }, 'main', asset.id)
    expect(removed.deletedAt).toBe(FIXED_NOW)
    expect(storage.posts()[0]?.state).toBe('PUBLISHED')
    const verdicts = judgeMediaRefs(storage, [{ path: asset.path ?? '' }])
    expect(verdicts[0]?.reason).toContain('已删除')
  })
})

describe('upload tickets', () => {
  it('expires, is one-time and is organization-bound', () => {
    let now = 1_000
    const tickets = createTicketService(() => now)
    const issued = tickets.issue({ organizationId: 'main', purpose: 'embed', expiresInSeconds: 60 })
    expect(tickets.consume(issued.ticket, 'main')).toBe(true)
    /** 重放无效 / a replay is refused */
    expect(tickets.consume(issued.ticket, 'main')).toBe(false)
    const other = tickets.issue({ organizationId: 'main', purpose: 'embed', expiresInSeconds: 60 })
    expect(tickets.consume(other.ticket, 'other')).toBe(false)
    const late = tickets.issue({ organizationId: 'main', purpose: 'embed', expiresInSeconds: 60 })
    now += 61_000
    expect(tickets.consume(late.ticket, 'main')).toBe(false)
  })
})

/** 提交一份带媒体的内容（走真 authoring 复核链）/ submits one media-carrying content (through the real authoring review) */
async function submitFor(storage: PublishingStorage, refs: ReadonlyArray<{ path: string }>, intent: SubmitInput['intent']) {
  await seedIntegration(storage, { id: 'int-a', state: 'ACTIVE' })
  const registry = new ChannelRegistry()
  registry.registerBuiltins()
  const input: SubmitInput = {
    organizationId: 'main',
    intent,
    publishAt: '2026-01-03T09:00:00.000Z',
    shortLinks: false,
    creationMethod: 'WEB',
    channels: [{ integrationId: 'int-a', settings: { __type: 'mock' }, items: [{ content: 'media', delayMinutes: 0, media: [...refs] }] }],
  }
  return await submit({
    store: storage,
    registry,
    nowUtc: () => FIXED_NOW,
    startWorkflows: async (ids) => ids.map(() => true),
  }, input)
}

describe('the media list', () => {
  it('drops a soft-deleted asset from the list', async () => {
    const { storage, faces } = await rigOf()
    const asset = await ingestMedia(faces, imageInput())
    expect(listMediaOf(storage, 'main').map((row) => row.id)).toEqual([asset.id])
    await removeMedia({ store: storage, nowUtc: () => FIXED_NOW }, 'main', asset.id)
    expect(listMediaOf(storage, 'main')).toHaveLength(0)
  })
})
