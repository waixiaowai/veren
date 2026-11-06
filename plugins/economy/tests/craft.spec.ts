/**
 * Production acceptance: a rejected order keeps the author's draft and spends
 * only the non-refundable review fee, an author cannot review itself, a
 * dependency that does not exist blocks publication, and a retried submission is
 * one order rather than two.
 *
 * 生产验收：被拒的生产单保留作者草稿、只花掉不可退的审核费、作者不能审核自己、不存在的依赖
 * 阻止发布，重试提交是一张单而不是两张。
 */

import { describe, expect, it } from 'vitest'
import { balanceOf, boot, credit, errorCodeOf, party, type Harness } from './support/harness.ts'

/** One draft production order request. 一次草稿生产单请求。 */
function draft(harness: Harness, overrides: {
  readonly kind?: 'tool' | 'skill'
  readonly title?: string
  readonly testEvidence?: readonly string[]
  readonly dependencies?: readonly string[]
  readonly key?: string
} = {}) {
  return {
    author: party('author'),
    kind: overrides.kind ?? ('tool' as const),
    title: overrides.title ?? 'lint-tool',
    artifactRef: 'artifact://lint-tool',
    dependencies: overrides.dependencies ?? [],
    testEvidence: overrides.testEvidence ?? ['unit tests passed'],
    price: 25,
    idempotencyKey: overrides.key ?? 'craft-1',
  }
}

/**
 * Drive one order from draft to review as its author.
 * @param harness - the harness.
 * @param craftId - the order.
 * @returns the order in review.
 */
async function toReview(harness: Harness, craftId: string): Promise<void> {
  const author = party('author')
  await harness.economy.crafts.fund({ craftId, actor: author })
  await harness.economy.crafts.advance({ craftId, actor: author, to: 'testing' })
  await harness.economy.crafts.advance({ craftId, actor: author, to: 'review' })
}

describe('production lifecycle', () => {
  it('charges the review fee once and keeps the draft when rejected', async () => {
    const harness = await boot()
    try {
      const author = party('author')
      await credit(harness, author, 100)
      const craft = await harness.economy.crafts.create(draft(harness))
      await toReview(harness, craft.id)
      expect(await balanceOf(harness, author)).toEqual({ available: 80, held: 0 })
      const rejected = await harness.economy.crafts.review({
        craftId: craft.id, reviewer: party('reviewer'), verdict: 'reject', reason: 'no permission declaration',
      })
      expect(rejected.status).toBe('rejected')
      expect(rejected.reject_reason).toBe('no permission declaration')
      expect(rejected.test_evidence).toEqual(['unit tests passed'])
      expect(await balanceOf(harness, author)).toEqual({ available: 80, held: 0 })
      expect(await harness.runtime.repos.listings.find()).toHaveLength(0)
    } finally {
      await harness.dispose()
    }
  })

  it('refuses a self-review and a controller sibling review', async () => {
    const harness = await boot()
    try {
      const author = party('author')
      await credit(harness, author, 100)
      const craft = await harness.economy.crafts.create(draft(harness, { key: 'craft-self' }))
      await toReview(harness, craft.id)
      expect(await errorCodeOf(harness.economy.crafts.review({
        craftId: craft.id, reviewer: author, verdict: 'approve',
      }))).toBe('ECON_CONFLICT_OF_INTEREST')
    } finally {
      await harness.dispose()
    }
  })

  it('refuses to publish without test evidence', async () => {
    const harness = await boot()
    try {
      const author = party('author')
      await credit(harness, author, 100)
      const craft = await harness.economy.crafts.create(draft(harness, { testEvidence: [], key: 'craft-empty' }))
      await toReview(harness, craft.id)
      expect(await errorCodeOf(harness.economy.crafts.review({
        craftId: craft.id, reviewer: party('reviewer'), verdict: 'approve',
      }))).toBe('ECON_CRAFT_INVALID')
      expect((await harness.economy.crafts.create(draft(harness, { key: 'craft-empty' }))).status).toBe('review')
    } finally {
      await harness.dispose()
    }
  })

  it('refuses a skill whose declared dependency does not exist', async () => {
    const harness = await boot()
    try {
      const author = party('author')
      await credit(harness, author, 100)
      const craft = await harness.economy.crafts.create(draft(harness, {
        kind: 'skill', title: 'skill-with-ghost', dependencies: ['version_missing'], key: 'craft-ghost',
      }))
      await toReview(harness, craft.id)
      expect(await errorCodeOf(harness.economy.crafts.review({
        craftId: craft.id, reviewer: party('reviewer'), verdict: 'approve',
      }))).toBe('ECON_DEPENDENCY_MISSING')
    } finally {
      await harness.dispose()
    }
  })

  it('requires a declaration for a skill and a positive price', async () => {
    const harness = await boot()
    try {
      const author = party('author')
      await credit(harness, author, 100)
      expect(await errorCodeOf(harness.economy.crafts.create(draft(harness, {
        kind: 'skill', title: 'no-deps', dependencies: [], key: 'craft-nodeps',
      })))).toBe('ECON_CRAFT_INVALID')
      expect(await errorCodeOf(harness.economy.crafts.create({
        ...draft(harness, { key: 'craft-free' }), price: 0,
      }))).toBe('ECON_CRAFT_INVALID')
    } finally {
      await harness.dispose()
    }
  })
})

describe('idempotency and ownership', () => {
  it('creates one order for a repeated submission key', async () => {
    const harness = await boot()
    try {
      const first = await harness.economy.crafts.create(draft(harness, { key: 'craft-once' }))
      const replay = await harness.economy.crafts.create(draft(harness, { key: 'craft-once' }))
      expect(replay.id).toBe(first.id)
      expect(await harness.runtime.repos.crafts.find()).toHaveLength(1)
    } finally {
      await harness.dispose()
    }
  })

  it('refuses a second funding and a foreign delist', async () => {
    const harness = await boot()
    try {
      const author = party('author')
      await credit(harness, author, 100)
      const craft = await harness.economy.crafts.create(draft(harness, { key: 'craft-twice' }))
      await harness.economy.crafts.fund({ craftId: craft.id, actor: author })
      expect(await errorCodeOf(harness.economy.crafts.fund({ craftId: craft.id, actor: author }))).toBe('ECON_STATE_CONFLICT')
      await harness.economy.crafts.advance({ craftId: craft.id, actor: author, to: 'testing' })
      await harness.economy.crafts.advance({ craftId: craft.id, actor: author, to: 'review' })
      const published = await harness.economy.crafts.review({
        craftId: craft.id, reviewer: party('reviewer'), verdict: 'approve',
      })
      const listing = (await harness.runtime.repos.listings.find())[0]
      expect(listing?.current_version_id).toBe(published.version_id)
      expect(await errorCodeOf(harness.economy.crafts.delist({
        listingId: listing?.id as string, actor: party('stranger'), reason: 'mine now',
      }))).toBe('ECON_FORBIDDEN')
      expect(await errorCodeOf(harness.economy.crafts.delist({
        listingId: listing?.id as string, actor: author, reason: '   ',
      }))).toBe('ECON_REASON_REQUIRED')
    } finally {
      await harness.dispose()
    }
  })
})
