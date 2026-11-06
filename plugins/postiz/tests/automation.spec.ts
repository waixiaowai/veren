/**
 * 订阅源规则的验收锁（automation.md T1/T2）：一次触发为两条新条目各生成一个内容组并记录条目标识；
 * 再触发同一订阅源不重复生成、返回跳过列表；提交失败不写去重标记；订阅源取不到只记录原因。
 * Acceptance locks for feed rules (automation.md T1/T2): one run creates one
 * content group per new entry and records the entry ids; a second run over the
 * same feed creates nothing and answers the skip list; a failed submission does
 * not mark the entry seen; an unreachable feed only records the reason.
 * @module @veren/postiz/tests/automation.spec
 */
import { describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { PublishingStorage } from '../src/store/store.ts'
import { fakeDomainStore } from './helpers/fake-storage.ts'
import { createHttpFeedSource, parseFeed } from '../src/automation/feed.ts'
import type { FeedSource } from '../src/automation/feed.ts'
import { runRule, type RuleFaces } from '../src/automation/rule.ts'
import { ChannelRegistry } from '../src/channel/registry.ts'
import { submit } from '../src/authoring/submit.ts'
import { seedIntegration, FIXED_NOW } from './helpers/rig.ts'

/** 造一套规则装备 / builds the rule rig */
async function rigOf(options: {
  entries?: Array<{ id: string, title: string, summary: string }>
  feedFails?: boolean
  submitFails?: boolean
} = {}) {
  const tables = fakeDomainStore()
  const ctx = {
    storageDomain: { get: () => undefined, open: tables.open },
    logger: { info: () => undefined, warn: () => undefined },
  } as unknown as Context
  const storage = new PublishingStorage()
  await storage.open(ctx)
  await seedIntegration(storage, { id: 'int-a', state: 'ACTIVE' })
  const registry = new ChannelRegistry()
  registry.registerBuiltins()
  const submitted: Array<{ creationMethod: string, publishAt: string }> = []
  const warnings: string[] = []
  const entries = options.entries ?? [
    { id: 'entry-1', title: 'First', summary: 'First summary' },
    { id: 'entry-2', title: 'Second', summary: 'Second summary' },
  ]
  const feeds: FeedSource = {
    fetch: () => options.feedFails === true
      ? Promise.reject(new Error('feed unreachable'))
      : Promise.resolve(entries.map((entry) => ({ ...entry, link: `https://example.test/${entry.id}` }))),
  }
  const faces: RuleFaces = {
    store: storage,
    feeds,
    suggestSlot: () => ({ publishAtUtc: '2026-01-03T09:00:00.000Z' }),
    submit: async (input) => {
      submitted.push({ creationMethod: input.creationMethod, publishAt: input.publishAt })
      if (options.submitFails === true) throw new Error('review refused')
      return await submit({ store: storage, registry, nowUtc: () => FIXED_NOW, startWorkflows: async (ids) => ids.map(() => true) }, input)
    },
    providerOf: () => 'mock',
    plan: 'STANDARD',
    nowUtc: () => FIXED_NOW,
    logger: { warn: (message) => { warnings.push(message) } },
  }
  await storage.putAutopostRule({
    id: 'rule-1', organizationId: 'main', feedUrl: 'https://example.test/feed.xml', title: '规则一',
    channelIds: ['int-a'], useNextSlot: true, onlyNew: true, addPicture: false, rewriteWithModel: false,
    active: true, createdAt: FIXED_NOW,
  })
  return { storage, faces, submitted, warnings }
}

describe('T1 one run creates one group per new entry', () => {
  it('creates two groups, schedules by the rule and records the entry ids', async () => {
    const { storage, faces, submitted } = await rigOf()
    const result = await runRule(faces, 'rule-1')
    expect(result.created).toHaveLength(2)
    expect(result.skipped).toEqual([])
    expect(storage.posts()).toHaveLength(2)
    expect(submitted.every((entry) => entry.creationMethod === 'AUTOPOST')).toBe(true)
    expect(submitted.every((entry) => entry.publishAt === '2026-01-03T09:00:00.000Z')).toBe(true)
    expect(storage.autopostSeen().map((row) => row.entryId).sort()).toEqual(['entry-1', 'entry-2'])
    expect(storage.autopostRules()[0]?.lastRunAt).toBe(FIXED_NOW)
  })

  it('uses the current moment when useNextSlot is off', async () => {
    const { storage, faces, submitted } = await rigOf()
    await storage.putAutopostRule({ ...storage.autopostRules()[0]!, useNextSlot: false })
    await runRule(faces, 'rule-1')
    expect(submitted.every((entry) => entry.publishAt === FIXED_NOW)).toBe(true)
  })
})

describe('T2 a second run skips every known entry', () => {
  it('creates nothing and answers the skip list', async () => {
    const { storage, faces } = await rigOf()
    await runRule(faces, 'rule-1')
    const second = await runRule(faces, 'rule-1')
    expect(second.created).toEqual([])
    expect(second.skipped.sort()).toEqual(['entry-1', 'entry-2'])
    expect(storage.posts()).toHaveLength(2)
  })

  it('only treats entries of the same rule as seen', async () => {
    const { storage, faces } = await rigOf()
    await runRule(faces, 'rule-1')
    await storage.putAutopostRule({ ...storage.autopostRules()[0]!, id: 'rule-2', title: '规则二' })
    const other = await runRule(faces, 'rule-2')
    expect(other.created).toHaveLength(2)
    expect(other.skipped).toEqual([])
  })
})

describe('failure handling', () => {
  it('does not mark an entry seen when the submission fails', async () => {
    const { storage, faces, warnings } = await rigOf({ submitFails: true })
    const result = await runRule(faces, 'rule-1')
    expect(result.created).toEqual([])
    expect(storage.autopostSeen()).toEqual([])
    expect(storage.autopostRules()[0]?.lastError).toContain('review refused')
    expect(warnings[0]).toContain('could not submit')
  })

  it('records the reason and creates nothing when the feed is unreachable', async () => {
    const { storage, faces, warnings } = await rigOf({ feedFails: true })
    const result = await runRule(faces, 'rule-1')
    expect(result).toEqual({ created: [], skipped: [] })
    expect(storage.autopostRules()[0]?.lastError).toContain('feed unreachable')
    expect(warnings[0]).toContain('could not read its source')
  })

  it('does nothing for an inactive rule or one without channels', async () => {
    const inactive = await rigOf()
    await inactive.storage.putAutopostRule({ ...inactive.storage.autopostRules()[0]!, active: false })
    expect(await runRule(inactive.faces, 'rule-1')).toEqual({ created: [], skipped: [] })
    const noChannels = await rigOf()
    await noChannels.storage.putAutopostRule({ ...noChannels.storage.autopostRules()[0]!, channelIds: [] })
    expect(await runRule(noChannels.faces, 'rule-1')).toEqual({ created: [], skipped: [] })
  })
})

describe('feed parsing', () => {
  it('reads RSS items with guids and descriptions', () => {
    const entries = parseFeed(`<rss><channel>
      <item><title>One</title><guid>g-1</guid><description><![CDATA[Hello <b>world</b>]]></description><link>https://example.test/1</link></item>
    </channel></rss>`)
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ id: 'g-1', title: 'One', summary: 'Hello <b>world</b>' })
  })

  it('reads Atom entries with ids, summaries and href links', () => {
    const entries = parseFeed(`<feed><entry><id>urn:1</id><title>Atom one</title><summary>Atom summary</summary>
      <link href="https://example.test/atom-1"/><updated>2026-01-01T00:00:00.000Z</updated></entry></feed>`)
    expect(entries[0]).toMatchObject({ id: 'urn:1', title: 'Atom one', summary: 'Atom summary', link: 'https://example.test/atom-1' })
  })

  it('reads the JSON shape and derives an id from the link when absent', () => {
    const entries = parseFeed(JSON.stringify({ items: [{ title: 'J one', content: 'J summary', link: 'https://example.test/j1' }] }))
    expect(entries[0]).toMatchObject({ id: 'https://example.test/j1', title: 'J one', summary: 'J summary' })
  })

  it('fetches a real feed over HTTP', async () => {
    const source = createHttpFeedSource(async () => new Response(JSON.stringify([{ id: 'x', title: 't', summary: 's' }]), { status: 200 }))
    const entries = await source.fetch('https://example.test/feed.json')
    expect(entries).toEqual([{ id: 'x', title: 't', summary: 's' }])
  })
})
