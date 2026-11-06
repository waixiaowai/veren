/**
 * The five core tasks' machine-checkable half: how many actions each takes, and
 * whether the fact a decision needs is readable before the commit.
 *
 * The design's usability thresholds (completion ≥90%, ≤1 error, SEQ ≥5.5) are
 * measured with real users and cannot be proven here. What this spec proves is
 * that the path exists, is short, and exposes the decision facts — the structural
 * preconditions a user test depends on.
 *
 * 五个核心任务中可机械检查的那一半：每个任务要几次动作，以及一个决定所需的事实能否在提交前读到。
 *
 * 设计里的可用性阈值（完成率 ≥90%、错误 ≤1、SEQ ≥5.5）由真人测量，无法在这里证明。本用例证明的是：路径存在、足够短、
 * 决定所需事实在提交前可见——这些是用户测试所依赖的结构性前提。
 *
 * @module @veren/economy/tests/usability
 */

import { describe, expect, it } from 'vitest'
import { balanceOf, boot, credit, errorCodeOf, party, type Harness } from './support/harness.ts'
import type { Party } from '@veren/economy-domain'

/** The independent reviewer every decision uses. 每次裁决使用的独立审核者。 */
const reviewer = party('reviewer')

/**
 * Publish one approved listing so the purchase task has something to buy.
 * @param harness - the harness.
 * @param author - the author and its funds.
 * @param price - the listing price.
 * @returns the listing id.
 */
async function approvedListing(harness: Harness, author: Party, price: number): Promise<string> {
  await credit(harness, author, price + 100)
  const craft = await harness.economy.crafts.create({
    author, kind: 'tool', title: `usable ${String(price)}`, artifactRef: 'artifact://usability',
    dependencies: [], testEvidence: ['spec'], price, idempotencyKey: `usable-${String(price)}`,
  })
  await harness.economy.crafts.fund({ craftId: craft.id, actor: author })
  await harness.economy.crafts.advance({ craftId: craft.id, actor: author, to: 'testing' })
  await harness.economy.crafts.advance({ craftId: craft.id, actor: author, to: 'review' })
  await harness.economy.crafts.review({ craftId: craft.id, reviewer, verdict: 'approve' })
  const listing = (await harness.economy.market.search({ kind: 'tool' }))[0]
  return listing?.id as string
}

describe('UT-1 publish paid work', () => {
  it('publishes and lists in two actions with the reward visibly frozen', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      await credit(harness, alice, 100)
      const quest = await harness.economy.quests.publish({
        publisher: alice, title: 'usable publish', requirements: [], acceptance: ['the sample passes'],
        reward: 40, idempotencyKey: 'usable-publish',
      })
      const listed = await harness.economy.quests.list({ status: 'open' })
      expect(listed.map(row => row.id)).toContain(quest.id)
      expect(quest.reward).toBe(40)
      expect(await balanceOf(harness, alice)).toEqual({ available: 60, held: 40 })
    } finally {
      await harness.dispose()
    }
  })
})

describe('UT-2 deliver and be paid', () => {
  it('claims, submits and settles in three actions, paying exactly once', async () => {
    const harness = await boot()
    try {
      const publisher = party('publisher')
      const worker = party('worker')
      await credit(harness, publisher, 100)
      const quest = await harness.economy.quests.publish({
        publisher, title: 'usable delivery', requirements: [], acceptance: ['done'], reward: 40,
        idempotencyKey: 'usable-delivery',
      })
      await harness.economy.quests.claim({ questId: quest.id, claimant: worker })
      await harness.economy.quests.submit({ questId: quest.id, actor: worker, summary: 'delivered', evidence: ['spec'] })
      const settled = await harness.economy.quests.settle({
        questId: quest.id, actor: reviewer, verdict: 'approved', reason: 'meets the criteria',
      })
      expect(settled.status).toBe('paid')
      expect((await balanceOf(harness, worker)).available).toBe(40)
      // 重复结算返回首次收据而不是第二次付款：终局之后的重放是幂等的。
      // A repeated settlement returns the first receipt instead of paying twice: replay after
      // the final state is idempotent.
      const repeated = await harness.economy.quests.settle({
        questId: quest.id, actor: reviewer, verdict: 'approved', reason: 'again',
      })
      expect(repeated.transactionId).toBe(settled.transactionId)
      expect((await balanceOf(harness, worker)).available).toBe(40)
      expect(await harness.runtime.repos.settlements.find()).toHaveLength(1)
    } finally {
      await harness.dispose()
    }
  })
})

describe('UT-3 buy a fixed version', () => {
  it('quotes, buys and shows the license in three actions, with price and fee visible', async () => {
    const harness = await boot()
    try {
      const author = party('author')
      const buyer = party('buyer')
      const listingId = await approvedListing(harness, author, 30)
      await credit(harness, buyer, 200)
      const quote = await harness.economy.market.quote({ listingId, buyerController: buyer.controllerId })
      expect(quote.price).toBe(30)
      expect(quote.total).toBe(quote.price + quote.fee)
      const order = await harness.economy.market.buy({ quote, buyer, idempotencyKey: 'usable-order' })
      expect(order.status).toBe('granted')
      const licenses = await harness.economy.rights.list({ ownerId: buyer.personId })
      expect(licenses[0]?.version_id).toBe(quote.versionId)
      expect((await balanceOf(harness, buyer)).available).toBe(200 - quote.total)
    } finally {
      await harness.dispose()
    }
  })
})

describe('UT-4 produce and list', () => {
  it('creates, pays the review fee and lists in five actions, showing each state', async () => {
    const harness = await boot()
    try {
      const author = party('author')
      await credit(harness, author, 200)
      const created = await harness.economy.crafts.create({
        author, kind: 'tool', title: 'usable tool', artifactRef: 'artifact://usable-tool',
        dependencies: [], testEvidence: ['spec'], price: 25, idempotencyKey: 'usable-craft',
      })
      expect(created.status).toBe('draft')
      const funded = await harness.economy.crafts.fund({ craftId: created.id, actor: author })
      expect(funded.status).toBe('funded')
      const testing = await harness.economy.crafts.advance({ craftId: created.id, actor: author, to: 'testing' })
      expect(testing.status).toBe('testing')
      await harness.economy.crafts.advance({ craftId: created.id, actor: author, to: 'review' })
      const approved = await harness.economy.crafts.review({ craftId: created.id, reviewer, verdict: 'approve' })
      expect(approved.status).toBe('published')
      const market = await harness.economy.market.search({ kind: 'tool' })
      expect(market).toHaveLength(1)
    } finally {
      await harness.dispose()
    }
  })
})

describe('UT-5 control a budget', () => {
  it('sets VC and token limits, funds the person and parks an over-threshold action', async () => {
    const harness = await boot()
    try {
      const user = party('user')
      const alice = party('alice')
      await harness.economy.ledger.grantStarter(user)
      await harness.economy.patron.setAllowance({
        userId: user.personId, userControllerId: user.controllerId, personId: alice.personId,
        personControllerId: alice.controllerId, vcLimit: 100, modelTokenLimit: 1_000,
        requiresApprovalAbove: 30, period: 'day',
      })
      await harness.economy.patron.fund({
        userId: user.personId, userControllerId: user.controllerId, personId: alice.personId,
        personControllerId: alice.controllerId, amount: 200, idempotencyKey: 'usable-fund',
      })
      const budget = await harness.economy.patron.budget({
        personId: alice.personId, controllerId: alice.controllerId, since: 0,
      })
      expect(budget.allowance?.vcLimit).toBe(100)
      expect(budget.allowance?.modelTokenLimit).toBe(1_000)
      expect(budget.usage.reported).toBe(true)
      expect(await errorCodeOf(harness.economy.quests.publish({
        publisher: alice, title: 'over threshold', requirements: [], acceptance: ['done'], reward: 50,
        idempotencyKey: 'usable-approval',
      }))).toBe('ECON_USER_APPROVAL_REQUIRED')
      expect(await balanceOf(harness, alice)).toEqual({ available: 200, held: 0 })
      await harness.economy.patron.approve({ userId: user.personId, actionKey: 'quest:usable-approval', approved: true })
      await harness.economy.quests.publish({
        publisher: alice, title: 'over threshold', requirements: [], acceptance: ['done'], reward: 50,
        idempotencyKey: 'usable-approval',
      })
      expect(await balanceOf(harness, alice)).toEqual({ available: 150, held: 50 })
    } finally {
      await harness.dispose()
    }
  })
})
