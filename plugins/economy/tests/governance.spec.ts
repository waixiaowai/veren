/**
 * Governance acceptance: a user's allowance caps a person and parks an over-limit
 * charge for approval instead of charging it, model usage stays separate from VC
 * and keeps unreported calls visible, parameters are versioned, and a chat
 * proposal moves money only after the counterparty accepts and a party applies.
 *
 * 治理验收：用户额度为人的动作设上限、超限动作挂起待批准而不是先扣款、模型用量与 VC 分开且
 * 保留未报告调用、参数带版本，而聊天提议只有在对方接受且一方应用后才移动资金。
 */

import { describe, expect, it } from 'vitest'
import { balanceOf, boot, credit, errorCodeOf, party, type Harness } from './support/harness.ts'
import { usageFromHost } from '@veren/economy-domain'

/** The user granting budgets in this spec. 本用例中发放预算的用户。 */
const user = party('user')

/**
 * Give one person a budget and the money it may spend.
 * @param harness - the harness.
 * @param who - the person.
 * @param amount - how much to fund.
 */
async function patronFunds(harness: Harness, who: ReturnType<typeof party>, amount: number): Promise<void> {
  await fundStarterUser(harness)
  await harness.economy.patron.fund({
    userId: user.personId, userControllerId: user.controllerId,
    personId: who.personId, personControllerId: who.controllerId, amount,
    idempotencyKey: `fund-${who.personId}`,
  })
}

/**
 * Ensure the user itself received its starter budget.
 * @param harness - the harness.
 */
async function fundStarterUser(harness: Harness): Promise<void> {
  await harness.economy.ledger.grantStarter({ personId: user.personId, controllerId: user.controllerId })
}

describe('allowances and approvals', () => {
  it('parks an over-threshold charge for the user and charges nothing until approved', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      await patronFunds(harness, alice, 200)
      await harness.economy.patron.setAllowance({
        userId: user.personId, userControllerId: user.controllerId, personId: alice.personId,
        personControllerId: alice.controllerId, vcLimit: 100, modelTokenLimit: 1_000,
        requiresApprovalAbove: 30, period: 'day',
      })
      const input = {
        publisher: alice, title: 'needs approval', requirements: [], acceptance: ['done'], reward: 50,
        idempotencyKey: 'approval-1',
      }
      expect(await errorCodeOf(harness.economy.quests.publish(input))).toBe('ECON_USER_APPROVAL_REQUIRED')
      expect(await balanceOf(harness, alice)).toEqual({ available: 200, held: 0 })
      expect(await errorCodeOf(harness.economy.quests.publish(input))).toBe('ECON_USER_APPROVAL_REQUIRED')
      const pending = await harness.runtime.repos.approvals.find()
      expect(pending).toHaveLength(1)
      expect(pending[0]?.status).toBe('pending')
      await harness.economy.patron.approve({ userId: user.personId, actionKey: 'quest:approval-1', approved: true })
      const quest = await harness.economy.quests.publish(input)
      expect(quest.status).toBe('open')
      expect(await balanceOf(harness, alice)).toEqual({ available: 150, held: 50 })
    } finally {
      await harness.dispose()
    }
  })

  it('refuses an amount above the allowance', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      await patronFunds(harness, alice, 500)
      await harness.economy.patron.setAllowance({
        userId: user.personId, userControllerId: user.controllerId, personId: alice.personId,
        personControllerId: alice.controllerId, vcLimit: 100, modelTokenLimit: 1_000,
        requiresApprovalAbove: 100, period: 'day',
      })
      expect(await errorCodeOf(harness.economy.quests.publish({
        publisher: alice, title: 'too big', requirements: [], acceptance: ['done'], reward: 150,
        idempotencyKey: 'over-1',
      }))).toBe('ECON_ALLOWANCE_EXCEEDED')
      expect(await harness.runtime.repos.quests.find()).toHaveLength(0)
    } finally {
      await harness.dispose()
    }
  })

  it('refuses to approve with a different user', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      await patronFunds(harness, alice, 200)
      await harness.economy.patron.setAllowance({
        userId: user.personId, userControllerId: user.controllerId, personId: alice.personId,
        personControllerId: alice.controllerId, vcLimit: 100, modelTokenLimit: 1_000,
        requiresApprovalAbove: 30, period: 'day',
      })
      await errorCodeOf(harness.economy.quests.publish({
        publisher: alice, title: 'x', requirements: [], acceptance: ['done'], reward: 50, idempotencyKey: 'a2',
      }))
      expect(await errorCodeOf(harness.economy.patron.approve({
        userId: party('intruder').personId, actionKey: 'quest:a2', approved: true,
      }))).toBe('ECON_FORBIDDEN')
    } finally {
      await harness.dispose()
    }
  })

  it('moves user money into a person account without changing the supply', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      await fundStarterUser(harness)
      const before = await harness.economy.ledger.supply()
      await harness.economy.patron.fund({
        userId: user.personId, userControllerId: user.controllerId, personId: alice.personId,
        personControllerId: alice.controllerId, amount: 300, idempotencyKey: 'fund-1',
      })
      expect(await balanceOf(harness, alice)).toEqual({ available: 300, held: 0 })
      expect(await balanceOf(harness, user)).toEqual({ available: 700, held: 0 })
      expect(await harness.economy.ledger.supply()).toBe(before)
      await harness.economy.patron.fund({
        userId: user.personId, userControllerId: user.controllerId, personId: alice.personId,
        personControllerId: alice.controllerId, amount: 300, idempotencyKey: 'fund-1',
      })
      expect(await balanceOf(harness, alice)).toEqual({ available: 300, held: 0 })
    } finally {
      await harness.dispose()
    }
  })
})

describe('model usage and token budget', () => {
  it('aggregates tokens, keeps unreported calls visible and refuses an over-budget call', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      await harness.economy.patron.recordUsage({
        personId: alice.personId, sessionId: 's1', reported: true,
        usage: usageFromHost({ uncachedInputTokens: 80, outputTokens: 20 }),
      })
      await harness.economy.patron.recordUsage({
        personId: alice.personId, sessionId: 's1', reported: false, usage: usageFromHost({}),
      })
      const budget = await harness.economy.patron.budget({
        personId: alice.personId, controllerId: alice.controllerId, since: 0,
      })
      expect(budget.usage.usage.outputTokens).toBe(20)
      expect(budget.usage.reported).toBe(false)
      expect(await errorCodeOf(harness.economy.policy.guardTokenBudget({
        personId: alice.personId, since: 0, estimatedTokens: 1, limitTokens: 100,
      }))).toBe('ECON_TOKEN_BUDGET_EXCEEDED')
      const health = await harness.economy.policy.health()
      expect(health.modelTokens).toBe(100)
      expect(health.unreportedUsageCalls).toBe(1)
    } finally {
      await harness.dispose()
    }
  })
})

describe('parameters', () => {
  it('publishes versioned parameters and keeps the old versions', async () => {
    const harness = await boot()
    try {
      const first = await harness.economy.policy.parameters()
      expect(first.version).toBe(1)
      expect(first.market_fee_bps).toBe(200)
      expect(first.craft_review_fee).toBe(20)
      const second = await harness.economy.policy.setParameters({
        marketFeeBps: 500, craftReviewFee: 25, starterBudget: 1_000, updatedBy: 'operator',
      })
      expect(second.version).toBe(2)
      expect((await harness.economy.policy.parameters()).market_fee_bps).toBe(500)
      expect(await harness.runtime.repos.parameters.find()).toHaveLength(2)
      expect(await errorCodeOf(harness.economy.policy.setParameters({
        marketFeeBps: 10_001, craftReviewFee: 25, starterBudget: 1_000, updatedBy: 'operator',
      }))).toBe('ECON_AMOUNT_INVALID')
    } finally {
      await harness.dispose()
    }
  })
})

describe('negotiation', () => {
  it('moves no money until the counterparty accepts and a party applies the revision', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      const bob = party('bob')
      await credit(harness, alice, 200)
      const quest = await harness.economy.quests.publish({
        publisher: alice, title: 'negotiable', requirements: [], acceptance: ['done'], reward: 40,
        idempotencyKey: 'nego-1',
      })
      const proposal = await harness.economy.social.propose({
        actor: bob, referenceKind: 'quest', referenceId: quest.id, revision: 1,
        body: 'I will do it for 60', amount: 60,
      })
      expect(await balanceOf(harness, alice)).toEqual({ available: 160, held: 40 })
      expect(await errorCodeOf(harness.economy.social.decide({
        negotiationId: proposal.id, actor: bob, accepted: true,
      }))).toBe('ECON_CONFLICT_OF_INTEREST')
      await harness.economy.social.decide({ negotiationId: proposal.id, actor: alice, accepted: true })
      expect(await balanceOf(harness, alice)).toEqual({ available: 160, held: 40 })
      const revised = await harness.economy.social.apply({ negotiationId: proposal.id, actor: alice })
      expect(revised.reward).toBe(60)
      expect(revised.revision).toBeGreaterThan(2)
      expect(await balanceOf(harness, alice)).toEqual({ available: 140, held: 60 })
    } finally {
      await harness.dispose()
    }
  })

  it('refuses to apply a rejected proposal', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      const bob = party('bob')
      await credit(harness, alice, 100)
      const quest = await harness.economy.quests.publish({
        publisher: alice, title: 'rejected', requirements: [], acceptance: ['done'], reward: 40,
        idempotencyKey: 'nego-2',
      })
      const proposal = await harness.economy.social.propose({
        actor: bob, referenceKind: 'quest', referenceId: quest.id, revision: 1, body: '70', amount: 70,
      })
      await harness.economy.social.decide({ negotiationId: proposal.id, actor: alice, accepted: false })
      expect(await errorCodeOf(harness.economy.social.apply({ negotiationId: proposal.id, actor: alice })))
        .toBe('ECON_STATE_CONFLICT')
    } finally {
      await harness.dispose()
    }
  })
})
