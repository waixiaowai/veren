/**
 * authoring 提交链的单元锁：复核拒绝、整组落库、幂等就地更新、
 * 已发布护栏、草稿不登记作业、登记失败不抛错。
 * Unit locks over the authoring chain: rejections, whole-group landing,
 * idempotent in-place updates, the published guard, drafts registering no
 * job, and a failed registration that never throws.
 * @module @veren/postiz/tests/authoring.spec
 */
import { describe, expect, it } from 'vitest'
import { DomainError } from '../src/domain/errors.ts'
import type { SubmitInput } from '../src/domain/inputs.ts'
import { submit } from '../src/authoring/submit.ts'
import { validateInput } from '../src/authoring/validate.ts'
import { submitRigOf } from './helpers/rig.ts'

/** 标准两渠道提交输入 / the standard two-channel submission input */
function inputOf(overrides: Partial<SubmitInput> & { content?: string } = {}): SubmitInput {
  const content = overrides.content ?? 'hello world'
  return {
    organizationId: 'main',
    intent: overrides.intent ?? 'schedule',
    publishAt: overrides.publishAt ?? '2026-01-02T09:30:00Z',
    group: overrides.group,
    shortLinks: false,
    republish: overrides.republish,
    creationMethod: 'MCP',
    channels: overrides.channels ?? ['int-a', 'int-b'].map((integrationId) => ({
      integrationId,
      settings: { __type: 'mock' },
      items: [{ content, delayMinutes: 0, media: [] }],
    })),
  }
}

describe('validateInput', () => {
  it('flags the empty content per channel', async () => {
    const { faces } = await submitRigOf()
    const verdict = await validateInput(faces, inputOf({ content: '' }))
    expect(verdict.map((line) => line.code)).toEqual(['EMPTY_CONTENT', 'EMPTY_CONTENT'])
    expect(verdict[0]?.integrationId).toBe('int-a')
  })

  it('flags TOO_LONG only for the over-limit channel (SY2 / A1)', async () => {
    const { faces, storage } = await submitRigOf()
    const long = 'x'.repeat(300)
    const verdict = await validateInput(faces, inputOf({
      channels: [
        { integrationId: 'int-a', settings: { __type: 'mock' }, items: [{ content: long, delayMinutes: 0, media: [] }] },
        { integrationId: 'int-b', settings: { __type: 'mock' }, items: [{ content: 'short', delayMinutes: 0, media: [] }] },
      ],
    }))
    expect(verdict).toHaveLength(1)
    expect(verdict[0]).toMatchObject({ integrationId: 'int-a', code: 'TOO_LONG' })
    expect(storage.posts()).toHaveLength(0)
  })

  it('refuses an unknown channel with CHANNEL_NOT_FOUND', async () => {
    const { faces } = await submitRigOf()
    const verdict = await validateInput(faces, inputOf({
      channels: [{ integrationId: 'missing', settings: { __type: 'mock' }, items: [{ content: 'ok', delayMinutes: 0, media: [] }] }],
    }))
    expect(verdict[0]?.code).toBe('CHANNEL_NOT_FOUND')
  })
})

describe('submit', () => {
  it('lands one root per channel in one group and registers both jobs', async () => {
    const { faces, storage, jobs } = await submitRigOf()
    const result = await submit(faces, inputOf())
    expect(result.state).toBe('QUEUE')
    expect(result.rootPostIds).toHaveLength(2)
    const rows = storage.posts()
    expect(rows).toHaveLength(2)
    expect(new Set(rows.map((row) => row.groupId))).toEqual(new Set([result.group]))
    expect(rows.every((row) => row.state === 'QUEUE')).toBe(true)
    expect(jobs.started.size).toBe(2)
    expect(result.publishAtUtc).toBe('2026-01-02T09:30:00.000Z')
  })

  it('rejects the whole group when any channel fails review (no half content)', async () => {
    const { faces, storage } = await submitRigOf()
    await expect(submit(faces, inputOf({ content: 'x'.repeat(300) }))).rejects.toBeInstanceOf(DomainError)
    expect(storage.posts()).toHaveLength(0)
  })

  it('draft needs non-empty content but registers no job', async () => {
    const { faces, storage, jobs } = await submitRigOf()
    const result = await submit(faces, inputOf({ intent: 'draft' }))
    expect(result.state).toBe('DRAFT')
    expect(storage.posts().every((row) => row.state === 'DRAFT')).toBe(true)
    expect(jobs.started.size).toBe(0)
  })

  it('updates in place when the same group and item ids resubmit (A3 idempotency)', async () => {
    const { faces, storage, jobs } = await submitRigOf()
    const first = await submit(faces, inputOf())
    const rows = storage.posts()
    const resubmit = await submit(faces, {
      ...inputOf({ group: first.group, content: 'edited' }),
      channels: rows.map((row) => ({
        integrationId: row.integrationId,
        settings: { __type: 'mock' },
        items: [{ id: row.id, content: 'edited', delayMinutes: 0, media: [] }],
      })),
    })
    expect(storage.posts()).toHaveLength(2)
    expect(resubmit.group).toBe(first.group)
    expect(storage.posts().every((row) => row.content === 'edited')).toBe(true)
    expect(jobs.started.size).toBe(2)
  })

  it('refuses a published root without republish intent (A4)', async () => {
    const { faces, storage } = await submitRigOf()
    const first = await submit(faces, inputOf())
    const [root] = storage.posts()
    await storage.putPost({ ...root!, state: 'PUBLISHED', releaseUrl: 'https://mock.platform/post/1' })
    await expect(submit(faces, {
      ...inputOf({ group: first.group }),
      channels: [{ integrationId: root!.integrationId, settings: { __type: 'mock' }, items: [{ id: root!.id, content: 'again', delayMinutes: 0, media: [] }] }],
    })).rejects.toMatchObject({ code: 'ALREADY_PUBLISHED' })
  })

  it('accepts a published root with explicit republish intent', async () => {
    const { faces, storage } = await submitRigOf()
    const first = await submit(faces, inputOf())
    const [root] = storage.posts()
    await storage.putPost({ ...root!, state: 'PUBLISHED', releaseUrl: 'https://mock.platform/post/1' })
    const requeued = await submit(faces, {
      ...inputOf({ group: first.group, republish: true }),
      channels: [{ integrationId: root!.integrationId, settings: { __type: 'mock' }, items: [{ id: root!.id, content: 'again', delayMinutes: 0, media: [] }] }],
    })
    expect(requeued.state).toBe('QUEUE')
  })

  it('drops to workflowStarted=false when registration fails (the sweep re-registers)', async () => {
    const { faces } = await submitRigOf({ failStart: true })
    const result = await submit(faces, inputOf())
    expect(result.workflowStarted).toBe(false)
  })

  it('lands chain children with cumulative delays', async () => {
    const { faces, storage } = await submitRigOf()
    await submit(faces, inputOf({
      channels: [{
        integrationId: 'int-a',
        settings: { __type: 'mock' },
        items: [
          { content: 'root', delayMinutes: 0, media: [] },
          { content: 'reply 1', delayMinutes: 5, media: [] },
          { content: 'reply 2', delayMinutes: 10, media: [] },
        ],
      }],
    }))
    const children = storage.posts().filter((row) => row.parentPostId !== undefined)
      .sort((one, other) => one.publishAtUtc.localeCompare(other.publishAtUtc))
    expect(children.map((row) => row.publishAtUtc)).toEqual([
      '2026-01-02T09:35:00.000Z',
      '2026-01-02T09:45:00.000Z',
    ])
  })

  it('rejects an ERROR root settings-only update (SY13)', async () => {
    const { faces, storage } = await submitRigOf()
    const first = await submit(faces, inputOf())
    const [root] = storage.posts()
    await storage.putPost({ ...root!, state: 'ERROR', error: 'platform rejected' })
    await expect(submit(faces, {
      ...inputOf({ group: first.group, intent: 'update' }),
      channels: [{ integrationId: root!.integrationId, settings: { __type: 'mock' }, items: [{ id: root!.id, content: 'edit', delayMinutes: 0, media: [] }] }],
    })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
  })
})
