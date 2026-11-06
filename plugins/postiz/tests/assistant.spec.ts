/**
 * 生成的验收锁（assistant.md G1–G4）：有额度时流式给候选并记用量；额度用尽立刻以错误事件
 * 收尾；模型中断也以错误事件收尾（不悬挂）；生成内容同样被复核拒绝（不进入队列）。
 * Acceptance locks for generation (assistant.md G1–G4): with quota the stream answers
 * candidates and records usage; an exhausted quota ends the stream with an error
 * event; a model failure also ends it as an error event (never hangs); generated
 * content is refused by the same review (never queued).
 * @module @veren/postiz/tests/assistant.spec
 */
import { describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { PublishingStorage } from '../src/store/store.ts'
import { fakeDomainStore } from './helpers/fake-storage.ts'
import { AI_QUOTA, collectGeneration, draftWeek, generateStream, quotaOf, usedOf, type AssistantFaces, type GenerationEvent } from '../src/assistant/generate.ts'
import { createTemplateModel, type AssistantModel } from '../src/assistant/model.ts'
import { submit } from '../src/authoring/submit.ts'
import { ChannelRegistry } from '../src/channel/registry.ts'
import { seedIntegration, FIXED_NOW } from './helpers/rig.ts'
import type { PlanTier } from '../src/billing/quota.ts'

/** 造一套生成装备 / builds the generation rig */
async function rigOf(options: { plan?: PlanTier, model?: AssistantModel, used?: number } = {}) {
  const tables = fakeDomainStore()
  const ctx = {
    storageDomain: { get: () => undefined, open: tables.open },
    logger: { info: () => undefined, warn: () => undefined },
  } as unknown as Context
  const storage = new PublishingStorage()
  await storage.open(ctx)
  const warnings: string[] = []
  const faces: AssistantFaces = {
    store: storage,
    model: options.model ?? createTemplateModel(),
    planOf: () => options.plan ?? 'STANDARD',
    nowUtc: () => FIXED_NOW,
    logger: { warn: (message) => { warnings.push(message) } },
  }
  if (options.used !== undefined) {
    await storage.putAiUsage({ organizationId: 'main', period: FIXED_NOW.slice(0, 7), used: options.used, updatedAt: FIXED_NOW })
  }
  return { storage, faces, warnings }
}

/** 请求 / a request */
const request = {
  organizationId: 'main',
  channelIdentifiers: ['int-a'],
  topic: '发布节奏',
  locale: 'zh-CN',
  variants: 3,
} as const

describe('G1 a stream with quota', () => {
  it('answers chunks, three candidates and a done, then records the usage', async () => {
    const { storage, faces } = await rigOf()
    const events: GenerationEvent[] = []
    for await (const event of generateStream(faces, request)) events.push(event)
    expect(events.filter((event) => event.type === 'chunk').length).toBeGreaterThan(0)
    expect(events.filter((event) => event.type === 'candidate')).toHaveLength(3)
    expect(events.at(-1)).toEqual({ type: 'done' })
    expect(usedOf(faces, 'main', FIXED_NOW)).toBe(3)
    expect(storage.aiUsage()).toHaveLength(1)
  })

  it('answers the same candidates for the same input', async () => {
    const first = await rigOf()
    const second = await rigOf()
    const one = await collectGeneration(first.faces, request)
    const other = await collectGeneration(second.faces, request)
    expect(one.candidates).toEqual(other.candidates)
  })
})

describe('G2 an exhausted quota', () => {
  it('answers an error event first and ends without candidates or usage growth', async () => {
    const { faces } = await rigOf({ used: AI_QUOTA.STANDARD })
    const events: GenerationEvent[] = []
    for await (const event of generateStream(faces, request)) events.push(event)
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ type: 'error' })
    if (events[0]?.type === 'error') expect(events[0].message).toContain('AI_QUOTA_EXCEEDED')
    expect(usedOf(faces, 'main', FIXED_NOW)).toBe(AI_QUOTA.STANDARD)
    expect(quotaOf(faces, 'main')).toMatchObject({ allowed: false, limit: AI_QUOTA.STANDARD })
  })
})

describe('G3 a broken model', () => {
  it('ends the stream as an error event instead of hanging', async () => {
    const broken: AssistantModel = {
      stream: () => ({ [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(new Error('model down')) }) }) as AsyncIterable<string>,
      candidates: async () => Promise.reject(new Error('model down')),
    }
    const { faces, warnings } = await rigOf({ model: broken })
    const events: GenerationEvent[] = []
    for await (const event of generateStream(faces, request)) events.push(event)
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ type: 'error' })
    if (events[0]?.type === 'error') expect(events[0].message).toContain('GENERATION_FAILED')
    expect(warnings[0]).toContain('the generation failed')
  })
})

describe('G4 generated content passes the same review', () => {
  it('refuses an over-long generated candidate instead of queueing it', async () => {
    const { storage } = await rigOf()
    await seedIntegration(storage, { id: 'int-a', state: 'ACTIVE' })
    const registry = new ChannelRegistry()
    registry.registerBuiltins()
    const overLong = 'x'.repeat(300)
    await expect(submit({
      store: storage,
      registry,
      nowUtc: () => FIXED_NOW,
      startWorkflows: async (ids) => ids.map(() => true),
    }, {
      organizationId: 'main',
      intent: 'schedule',
      publishAt: FIXED_NOW,
      shortLinks: false,
      creationMethod: 'MCP',
      channels: [{ integrationId: 'int-a', settings: { __type: 'mock' }, items: [{ content: overLong, delayMinutes: 0, media: [] }] }],
    })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(storage.posts()).toHaveLength(0)
  })
})

describe('a missing organization', () => {
  it('is refused loudly instead of writing usage onto an empty principal', async () => {
    const { storage, faces } = await rigOf()
    const empty = { ...request, organizationId: '' }
    await expect(async () => { for await (const _event of generateStream(faces, empty)) void _event }).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(storage.aiUsage()).toEqual([])
  })
})

describe('draft_week lands drafts, never schedules', () => {
  it('creates seven draft groups on the given channels', async () => {
    const { storage } = await rigOf()
    await seedIntegration(storage, { id: 'int-a', state: 'ACTIVE' })
    const registry = new ChannelRegistry()
    registry.registerBuiltins()
    const groups: string[] = []
    const result = await draftWeek({
      submit: async (input) => {
        const answer = await submit({ store: storage, registry, nowUtc: () => FIXED_NOW, startWorkflows: async (ids) => ids.map(() => true) }, input)
        groups.push(answer.group)
        return answer
      },
      providerOf: () => 'mock',
      nowUtc: () => FIXED_NOW,
    }, { organizationId: 'main', week: 45, year: 2026, brief: '本周讲发布节奏', channelIds: ['int-a'] })
    expect(result.draftGroupIds).toHaveLength(7)
    expect(groups).toHaveLength(7)
    expect(storage.posts()).toHaveLength(7)
    expect(storage.posts().every((row) => row.state === 'DRAFT')).toBe(true)
  })
})
