/**
 * Quest and settlement acceptance: a funded quest pays exactly once, only the
 * claimant may deliver, a conflicted reviewer is refused, a dispute freezes the
 * money, and a crash between funding and exposure refunds instead of leaving an
 * unfunded task open.
 *
 * 任务与结算验收：带资金的任务只支付一次、只有接取者能交付、有冲突的审核者被拒、争议冻结资金，
 * 而资助与公开之间的崩溃会退款，而不是留下一条没有资金的任务。
 */

import { describe, expect, it } from 'vitest'
import { asQuestId } from '@veren/economy-domain'
import type { EconomyQuestEntity } from '@veren/economy-store'
import { balanceOf, boot, credit, errorCodeOf, party, sibling, type Harness } from './support/harness.ts'
import { holdIn } from '../src/holds.ts'
import { accountOf } from '../src/ledger.ts'
import { repositoriesOf } from '../src/runtime.ts'

/** Publish one quest as alice and return its id. 以 alice 发布一条任务并返回 id。 */
async function publishedQuest(harness: Harness, reward = 40, key = 'quest-1'): Promise<string> {
  const alice = party('alice')
  const quest = await harness.economy.quests.publish({
    publisher: alice, title: 'write the report', requirements: ['no secrets'],
    acceptance: ['report attached', 'sources cited'], reward, idempotencyKey: key,
  })
  return quest.id
}

/**
 * Drive a quest to `submitted` with bob as the claimant.
 * @param harness - the harness.
 * @param questId - the quest.
 * @returns the claimed quest state.
 */
async function submittedQuest(harness: Harness, questId: string): Promise<void> {
  const bob = party('bob')
  await harness.economy.quests.claim({ questId, claimant: bob })
  await harness.economy.quests.submit({
    questId, actor: bob, summary: 'report attached', evidence: ['file://report.md'],
  })
}

describe('happy path', () => {
  it('pays the claimant once and marks the quest settled', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      const bob = party('bob')
      const carol = party('carol')
      await credit(harness, alice, 100)
      const questId = await publishedQuest(harness)
      await submittedQuest(harness, questId)
      const view = await harness.economy.quests.settle({
        questId, actor: carol, verdict: 'approved', reason: 'meets every criterion',
      })
      expect(view.status).toBe('paid')
      expect(await balanceOf(harness, bob)).toEqual({ available: 40, held: 0 })
      expect(await balanceOf(harness, alice)).toEqual({ available: 60, held: 0 })
      expect((await harness.economy.quests.read({ questId })).status).toBe('settled')
      expect(await harness.runtime.repos.reputation.find()).toHaveLength(1)
      const replay = await harness.economy.quests.settle({
        questId, actor: carol, verdict: 'approved', reason: 'again',
      })
      expect(replay.transactionId).toBe(view.transactionId)
      expect(await balanceOf(harness, bob)).toEqual({ available: 40, held: 0 })
    } finally {
      await harness.dispose()
    }
  })
})

describe('refusals', () => {
  it('refuses a delivery from anyone but the claimant', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      await credit(harness, alice, 100)
      const questId = await publishedQuest(harness)
      await harness.economy.quests.claim({ questId, claimant: alice })
      const code = await errorCodeOf(harness.economy.quests.submit({
        questId, actor: party('bob'), summary: 'mine',
      }))
      expect(code).toBe('ECON_NOT_CLAIMANT')
    } finally {
      await harness.dispose()
    }
  })

  it('refuses a conflicted reviewer, including a controller sibling', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      await credit(harness, alice, 100)
      const questId = await publishedQuest(harness)
      await submittedQuest(harness, questId)
      expect(await errorCodeOf(harness.economy.quests.settle({
        questId, actor: alice, verdict: 'approved', reason: 'self',
      }))).toBe('ECON_CONFLICT_OF_INTEREST')
      expect(await errorCodeOf(harness.economy.quests.settle({
        questId, actor: sibling('alice-2', alice), verdict: 'approved', reason: 'sibling',
      }))).toBe('ECON_CONFLICT_OF_INTEREST')
    } finally {
      await harness.dispose()
    }
  })

  it('refuses a settlement without a recorded reason', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      await credit(harness, alice, 100)
      const questId = await publishedQuest(harness)
      await submittedQuest(harness, questId)
      expect(await errorCodeOf(harness.economy.quests.settle({
        questId, actor: party('carol'), verdict: 'approved', reason: '   ',
      }))).toBe('ECON_REASON_REQUIRED')
    } finally {
      await harness.dispose()
    }
  })
})

describe('cancel and dispute', () => {
  it('refunds a cancelled quest to its publisher', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      await credit(harness, alice, 100)
      const questId = await publishedQuest(harness)
      await harness.economy.quests.cancel({ questId, actor: alice })
      expect(await balanceOf(harness, alice)).toEqual({ available: 100, held: 0 })
      expect((await harness.economy.quests.read({ questId })).status).toBe('refunded')
    } finally {
      await harness.dispose()
    }
  })

  it('freezes money while disputed and refuses a unilateral cancel', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      await credit(harness, alice, 100)
      const questId = await publishedQuest(harness)
      await submittedQuest(harness, questId)
      const disputed = await harness.economy.quests.settle({
        questId, actor: party('carol'), verdict: 'disputed', reason: 'sources are fabricated',
      })
      expect(disputed.status).toBe('disputed')
      expect(await balanceOf(harness, alice)).toEqual({ available: 60, held: 40 })
      expect(await errorCodeOf(harness.economy.quests.cancel({ questId, actor: alice }))).toBe('ECON_STATE_CONFLICT')
      const refunded = await harness.economy.quests.settle({
        questId, actor: party('dave'), verdict: 'refund', reason: 'claim withdrawn',
      })
      expect(refunded.status).toBe('refunded')
      expect(await balanceOf(harness, alice)).toEqual({ available: 100, held: 0 })
    } finally {
      await harness.dispose()
    }
  })
})

describe('crash recovery', () => {
  it('releases the reservation when exposing the quest fails', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      await credit(harness, alice, 100)
      const original = harness.runtime.transaction.bind(harness.runtime)
      let calls = 0
      harness.runtime.transaction = async <T>(run: Parameters<typeof original<T>>[0]): Promise<T> => {
        calls += 1
        if (calls === 3) throw new Error('simulated crash before exposure')
        return await original(run)
      }
      const code = await errorCodeOf(harness.economy.quests.publish({
        publisher: alice, title: 'crashy', requirements: [], acceptance: ['done'], reward: 40,
        idempotencyKey: 'crash-1',
      }))
      expect(code).toBe('ECON_QUEST_PUBLISH_FAILED')
      expect(await balanceOf(harness, alice)).toEqual({ available: 100, held: 0 })
      expect((await harness.runtime.repos.holds.find()).every(hold => hold.status === 'released')).toBe(true)
      harness.runtime.transaction = original
      const replay = await harness.economy.quests.publish({
        publisher: alice, title: 'crashy', requirements: [], acceptance: ['done'], reward: 40,
        idempotencyKey: 'crash-1',
      })
      expect(replay.status).toBe('refunded')
      expect(await balanceOf(harness, alice)).toEqual({ available: 100, held: 0 })
    } finally {
      await harness.dispose()
    }
  })

  it('exposes a funded quest left by a crash, idempotently', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      await credit(harness, alice, 50)
      const accountId = await accountOf(harness.runtime, {
        ownerKind: 'person', ownerId: alice.personId, controllerId: alice.controllerId,
      })
      const runtime = harness.runtime
      const now = runtime.now()
      const questId = runtime.newId('quest')
      await runtime.transaction(async manager => {
        const repos = repositoriesOf(manager)
        const hold = await holdIn(manager, runtime, {
          accountId, amount: 25, purpose: 'quest', referenceId: questId, businessKey: `quest:${questId}`,
        })
        const row: EconomyQuestEntity = {
          id: questId, publisher_id: alice.personId, publisher_controller: alice.controllerId,
          title: 'left funded', body: '', requirements: [], acceptance: ['done'], required_assets: [],
          reward: 25, hold_id: hold.id, status: 'funded', task_id: null, claimant_id: null,
          claimant_controller: null, expires_at: null, idempotency_key: `quest:${questId}`, revision: 1,
          create_time: now, update_time: now,
        }
        await repos.quests.save(row)
      })
      expect(await harness.economy.quests.recover()).toBe(1)
      expect((await harness.economy.quests.read({ questId })).status).toBe('open')
      expect(await harness.economy.quests.recover()).toBe(0)
    } finally {
      await harness.dispose()
    }
  })
})

describe('concurrency', () => {
  it('pays once when two reviewers decide the same quest at the same time', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      const bob = party('bob')
      await credit(harness, alice, 100)
      const questId = await publishedQuest(harness)
      await submittedQuest(harness, questId)
      const carol = party('carol')
      const [first, second] = await Promise.all([
        harness.economy.quests.settle({ questId, actor: carol, verdict: 'approved', reason: 'ok' }),
        harness.economy.quests.settle({ questId, actor: carol, verdict: 'approved', reason: 'ok again' }),
      ])
      expect(first.status).toBe('paid')
      expect(second.status).toBe('paid')
      expect(await balanceOf(harness, bob)).toEqual({ available: 40, held: 0 })
      const finals = await harness.runtime.repos.transactions.findBy({ business_key: `quest:${asQuestId(questId)}:final` })
      expect(finals).toHaveLength(1)
      expect(await harness.runtime.repos.settlements.find()).toHaveLength(1)
    } finally {
      await harness.dispose()
    }
  })
})
