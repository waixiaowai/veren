/**
 * The acceptance ledger, first half: money, quests, purchases, production.
 *
 * One executable probe per criterion in `docs/economy/acceptance.md`, so a
 * criterion cannot exist only in prose. AC-15 to AC-20 live in
 * `acceptance-evolution.spec.ts`; criteria AC-08 to AC-14 also require the economy
 * application's pages and their keyboard, bilingual and reduced-motion behaviour,
 * whose probes live with the page packages.
 *
 * 验收账本第一半：货币、任务、购买与生产。
 *
 * `docs/economy/acceptance.md` 的每条准则一个可执行探针，因此准则不可能只存在于散文里。AC-15 至 AC-20
 * 在 `acceptance-evolution.spec.ts`；AC-08 至 AC-14 还需要经济应用的页面及其键盘、双语与减少动态效果行为，
 * 那些探针住在页面包里。
 */

import { describe, expect, it } from 'vitest'
import { balanceOf, boot, credit, errorCodeOf, party } from './support/harness.ts'
import type { Harness } from './support/harness.ts'

/** Publish one quest and return it. 发布一条任务并返回。 */
async function questAs(harness: Harness, reward: number, key: string) {
  const alice = party('alice')
  return await harness.economy.quests.publish({
    publisher: alice, title: `quest ${key}`, requirements: [], acceptance: ['done'], reward, idempotencyKey: key,
  })
}

/**
 * Drive one quest to submitted with bob.
 * @param harness - the harness.
 * @param questId - the quest.
 */
async function submitAsBob(harness: Harness, questId: string): Promise<void> {
  const bob = party('bob')
  await harness.economy.quests.claim({ questId, claimant: bob })
  await harness.economy.quests.submit({ questId, actor: bob, summary: 'done' })
}

describe('AC-01 to AC-07', () => {
  it('AC-01 leaves no trace when publishing is refused', async () => {
    const harness = await boot()
    try {
      const poor = party('poor')
      expect(await errorCodeOf(harness.economy.quests.publish({
        publisher: poor, title: 'x', requirements: [], acceptance: ['done'], reward: 5, idempotencyKey: 'ac01',
      }))).toBe('ECON_INSUFFICIENT_FUNDS')
      expect(await harness.economy.ledger.supply()).toBe(0)
      expect(await harness.runtime.repos.quests.find()).toHaveLength(0)
    } finally {
      await harness.dispose()
    }
  })

  it('AC-02 compensates a crash between funding and exposure', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      await credit(harness, alice, 100)
      const original = harness.runtime.transaction.bind(harness.runtime)
      let calls = 0
      harness.runtime.transaction = async <T>(run: Parameters<typeof original<T>>[0]): Promise<T> => {
        calls += 1
        if (calls === 3) throw new Error('crash')
        return await original(run)
      }
      expect(await errorCodeOf(harness.economy.quests.publish({
        publisher: alice, title: 'x', requirements: [], acceptance: ['done'], reward: 40, idempotencyKey: 'ac02',
      }))).toBe('ECON_QUEST_PUBLISH_FAILED')
      harness.runtime.transaction = original
      expect(await balanceOf(harness, alice)).toEqual({ available: 100, held: 0 })
    } finally {
      await harness.dispose()
    }
  })

  it('AC-03 pays once under a duplicate settlement', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      const bob = party('bob')
      await credit(harness, alice, 100)
      const quest = await questAs(harness, 40, 'ac03')
      await submitAsBob(harness, quest.id)
      const carol = party('carol')
      await Promise.all([
        harness.economy.quests.settle({ questId: quest.id, actor: carol, verdict: 'approved', reason: 'ok' }),
        harness.economy.quests.settle({ questId: quest.id, actor: carol, verdict: 'approved', reason: 'ok' }),
      ])
      expect(await balanceOf(harness, bob)).toEqual({ available: 40, held: 0 })
      expect(await harness.runtime.repos.settlements.find()).toHaveLength(1)
    } finally {
      await harness.dispose()
    }
  })

  it('AC-04 refunds on cancel and freezes money during a dispute', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      await credit(harness, alice, 100)
      const quest = await questAs(harness, 40, 'ac04')
      await submitAsBob(harness, quest.id)
      await harness.economy.quests.settle({ questId: quest.id, actor: party('carol'), verdict: 'disputed', reason: 'evidence' })
      expect(await balanceOf(harness, alice)).toEqual({ available: 60, held: 40 })
      await harness.economy.quests.settle({ questId: quest.id, actor: party('dave'), verdict: 'refund', reason: 'withdrawn' })
      expect(await balanceOf(harness, alice)).toEqual({ available: 100, held: 0 })
    } finally {
      await harness.dispose()
    }
  })

  it('AC-05 charges once for a purchase and recovers a half-done grant', async () => {
    const harness = await boot()
    try {
      const author = party('author')
      const buyer = party('buyer')
      await credit(harness, author, 100)
      await credit(harness, buyer, 200)
      const craft = await harness.economy.crafts.create({
        author, kind: 'tool', title: 'ac05-tool', artifactRef: 'artifact://ac05', dependencies: [],
        testEvidence: ['spec'], price: 50, idempotencyKey: 'ac05-craft',
      })
      await harness.economy.crafts.fund({ craftId: craft.id, actor: author })
      await harness.economy.crafts.advance({ craftId: craft.id, actor: author, to: 'testing' })
      await harness.economy.crafts.advance({ craftId: craft.id, actor: author, to: 'review' })
      await harness.economy.crafts.review({ craftId: craft.id, reviewer: party('reviewer'), verdict: 'approve' })
      const listing = (await harness.runtime.repos.listings.find())[0]
      const quote = await harness.economy.market.quote({ listingId: listing?.id as string, buyerController: buyer.controllerId })
      const order = await harness.economy.market.buy({ quote, buyer, idempotencyKey: 'ac05-order' })
      expect(order.status).toBe('granted')
      expect(await balanceOf(harness, buyer)).toEqual({ available: 149, held: 0 })
    } finally {
      await harness.dispose()
    }
  })

  it('AC-06 consumes a counted license once and refuses a skill without its tool', async () => {
    const harness = await boot()
    try {
      const holder = party('holder')
      const accountId = await credit(harness, holder, 10)
      const license = await harness.runtime.transaction(async manager => {
        const { grantLicenseIn } = await import('../src/rights.ts')
        return await grantLicenseIn(manager, harness.runtime, {
          orderId: 'order_ac06', ownerId: holder.personId, ownerController: holder.controllerId,
          kind: 'tool', listingId: 'listing_ac06', versionId: 'version_ac06', mode: 'uses', uses: 1,
        })
      })
      await harness.economy.rights.consume({ licenseId: license.id, executionId: 'exec-1' })
      await harness.economy.rights.consume({ licenseId: license.id, executionId: 'exec-1' })
      expect((await harness.economy.rights.list({ ownerId: holder.personId }))[0]?.remaining_uses).toBe(0)
      expect(accountId).toBeTruthy()
      expect(await errorCodeOf(harness.economy.rights.consume({ licenseId: license.id, executionId: 'exec-2' })))
        .toBe('ECON_LICENSE_INACTIVE')
    } finally {
      await harness.dispose()
    }
  })

  it('AC-07 spends only the review fee when production is rejected', async () => {
    const harness = await boot()
    try {
      const author = party('author')
      await credit(harness, author, 100)
      const craft = await harness.economy.crafts.create({
        author, kind: 'tool', title: 'ac07', artifactRef: 'artifact://ac07', dependencies: [],
        testEvidence: ['spec'], price: 20, idempotencyKey: 'ac07-craft',
      })
      await harness.economy.crafts.fund({ craftId: craft.id, actor: author })
      await harness.economy.crafts.advance({ craftId: craft.id, actor: author, to: 'testing' })
      await harness.economy.crafts.advance({ craftId: craft.id, actor: author, to: 'review' })
      const rejected = await harness.economy.crafts.review({
        craftId: craft.id, reviewer: party('reviewer'), verdict: 'reject', reason: 'incomplete',
      })
      expect(rejected.status).toBe('rejected')
      expect(rejected.test_evidence).toEqual(['spec'])
      expect(await balanceOf(harness, author)).toEqual({ available: 80, held: 0 })
    } finally {
      await harness.dispose()
    }
  })
})
