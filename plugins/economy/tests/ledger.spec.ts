/**
 * Ledger acceptance: a starter budget is granted once per controller, every
 * amount is a positive integer, and a request that cannot be funded leaves no
 * trace — no quest, no movement, no negative bucket.
 *
 * 账本验收：起始预算按控制主体发放一次、每个金额都是正整数、无法出资的请求不留下任何痕迹——
 * 没有任务、没有资金变动、没有负数桶。
 */

import { describe, expect, it } from 'vitest'
import { asQuestId } from '@veren/economy-domain'
import { balanceOf, boot, credit, errorCodeOf, fundWithStarter, party } from './support/harness.ts'

describe('starter budget', () => {
  it('grants once per controlling subject', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      await fundWithStarter(harness, alice)
      expect(await balanceOf(harness, alice)).toEqual({ available: 1_000, held: 0 })
      await fundWithStarter(harness, alice)
      expect(await balanceOf(harness, alice)).toEqual({ available: 1_000, held: 0 })
    } finally {
      await harness.dispose()
    }
  })

  it('never grants a second starter to another person of the same controller', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      const aliceSibling = party('alice-sibling')
      const shared = { personId: aliceSibling.personId, controllerId: alice.controllerId }
      await fundWithStarter(harness, alice)
      await fundWithStarter(harness, shared)
      expect(await balanceOf(harness, shared)).toEqual({ available: 0, held: 0 })
    } finally {
      await harness.dispose()
    }
  })
})

describe('amount validation', () => {
  it('refuses a zero, negative or fractional reward before writing anything', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      await credit(harness, alice, 100)
      for (const reward of [0, -1, 2.5]) {
        const code = await errorCodeOf(harness.economy.quests.publish({
          publisher: alice, title: 'bad', requirements: [], acceptance: ['done'], reward,
          idempotencyKey: `bad-${String(reward)}`,
        }))
        expect(code).toBe('ECON_AMOUNT_INVALID')
      }
      expect(await harness.runtime.repos.quests.find()).toHaveLength(0)
      expect(await balanceOf(harness, alice)).toEqual({ available: 100, held: 0 })
    } finally {
      await harness.dispose()
    }
  })

  it('refuses a quest with no observable acceptance criteria', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      await credit(harness, alice, 100)
      const code = await errorCodeOf(harness.economy.quests.publish({
        publisher: alice, title: 'no criteria', requirements: [], acceptance: [], reward: 10,
        idempotencyKey: 'no-criteria',
      }))
      expect(code).toBe('ECON_STATE_CONFLICT')
    } finally {
      await harness.dispose()
    }
  })
})

describe('insufficient funds', () => {
  it('refuses to publish when available is below the reward and writes nothing', async () => {
    const harness = await boot()
    try {
      const poor = party('poor')
      const code = await errorCodeOf(harness.economy.quests.publish({
        publisher: poor, title: 'too big', requirements: [], acceptance: ['done'], reward: 50,
        idempotencyKey: 'poor-1',
      }))
      expect(code).toBe('ECON_INSUFFICIENT_FUNDS')
      expect(await harness.runtime.repos.quests.find()).toHaveLength(0)
      expect(await harness.runtime.repos.holds.find()).toHaveLength(0)
      expect(await balanceOf(harness, poor)).toEqual({ available: 0, held: 0 })
    } finally {
      await harness.dispose()
    }
  })
})

describe('idempotent hold', () => {
  it('publishes one quest and freezes the reward once for a repeated key', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      await credit(harness, alice, 100)
      const input = {
        publisher: alice, title: 'write a report', requirements: [], acceptance: ['report attached'],
        reward: 40, idempotencyKey: 'once',
      }
      const first = await harness.economy.quests.publish(input)
      const replay = await harness.economy.quests.publish(input)
      expect(replay.id).toBe(first.id)
      expect(await harness.runtime.repos.quests.find()).toHaveLength(1)
      expect(await harness.runtime.repos.holds.find()).toHaveLength(1)
      expect(await balanceOf(harness, alice)).toEqual({ available: 60, held: 40 })
      expect((await harness.economy.quests.read({ questId: first.id })).status).toBe('open')
    } finally {
      await harness.dispose()
    }
  })
})

describe('supply', () => {
  it('keeps the supply constant across a hold and a release', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      await credit(harness, alice, 100)
      const before = await harness.economy.ledger.supply()
      const quest = await harness.economy.quests.publish({
        publisher: alice, title: 'held', requirements: [], acceptance: ['done'], reward: 30, idempotencyKey: 'supply-1',
      })
      expect(await harness.economy.ledger.supply()).toBe(before)
      await harness.economy.quests.cancel({ questId: quest.id, actor: alice })
      expect(await harness.economy.ledger.supply()).toBe(before)
      expect((await harness.economy.quests.read({ questId: quest.id })).status).toBe('refunded')
    } finally {
      await harness.dispose()
    }
  })
})

describe('quest lookup', () => {
  it('refuses an unknown quest with ECON_NOT_FOUND', async () => {
    const harness = await boot()
    try {
      const code = await errorCodeOf(harness.economy.quests.read({ questId: asQuestId('quest_missing') }))
      expect(code).toBe('ECON_NOT_FOUND')
    } finally {
      await harness.dispose()
    }
  })
})
