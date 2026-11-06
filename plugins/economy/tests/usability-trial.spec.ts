/**
 * The trial pack's preconditions, exercised over the same seeding path the
 * facilitator's CLI uses: every UT task starts from a reachable state, and the
 * seeded pack lets a full quest walk complete without extra setup.
 *
 * 试跑包的前提条件，走主持者 CLI 使用的同一条播种路径：每个 UT 任务都从可达状态开始，且播种后的包
 * 允许一次完整任务走完而不需额外准备。
 *
 * @module @veren/economy/tests/usability-trial
 */

import { describe, expect, it } from 'vitest'
import { packIsUsable, queryUrl, seedTrial, partyOf, TRIAL_PARTIES } from '../scripts/trial-seed.mjs'
import { boot, party } from './support/harness.ts'

describe('trial pack', () => {
  it('seeds one reachable starting state per core task', async () => {
    const harness = await boot()
    try {
      const pack = await seedTrial(harness.economy)
      const openQuests = await harness.economy.quests.list({ status: 'open' })
      expect(openQuests.map(quest => quest.id)).toContain(pack.quests.open)
      const claimed = await harness.economy.quests.read({ questId: pack.quests.claimed })
      expect(claimed.status).toBe('claimed')
      const listings = await harness.economy.market.search({ kind: 'tool', text: 'UT-3' })
      expect(listings).toHaveLength(1)
      expect(listings[0]?.license_mode).toBe('uses')
      const draft = await harness.runtime.repos.crafts.findOneBy({ id: pack.draftCraftId })
      expect(draft?.status).toBe('draft')
      const alice = partyOf(TRIAL_PARTIES.alice)
      const budget = await harness.economy.patron.budget({
        personId: alice.personId, controllerId: alice.controllerId, since: 0,
      })
      expect(budget.allowance?.vcLimit).toBe(200)
      expect(budget.allowance?.modelTokenLimit).toBe(200_000)
      expect(budget.allowance?.requiresApprovalAbove).toBe(60)
      expect(pack.urls.wallet).toBe(queryUrl('/apps/economy/wallet/', alice))
      expect(pack.urls.wallet).toContain('personId=trial_alice')
    } finally {
      await harness.dispose()
    }
  })

  it('lets the tester finish UT-2 from the seeded state', async () => {
    const harness = await boot()
    try {
      const pack = await seedTrial(harness.economy)
      const bob = partyOf(TRIAL_PARTIES.bob)
      await harness.economy.quests.submit({
        questId: pack.quests.claimed, actor: bob, summary: '已交付 README 与测试输出', evidence: ['npm test passed'],
      })
      const settled = await harness.economy.quests.settle({
        questId: pack.quests.claimed, actor: party('trial_reviewer'), verdict: 'approved', reason: 'meets the seeded acceptance',
      })
      expect(settled.status).toBe('paid')
      const bobBudget = await harness.economy.patron.budget({
        personId: bob.personId, controllerId: bob.controllerId, since: 0,
      })
      expect(bobBudget.usage.reported).toBe(true)
    } finally {
      await harness.dispose()
    }
  })

  it('recognizes a usable pack and refuses a consumed one', async () => {
    const harness = await boot()
    try {
      const pack = await seedTrial(harness.economy)
      expect(await packIsUsable(harness.economy, pack)).toBe(true)
      expect(await packIsUsable(harness.economy, { ...pack, draftCraftId: 'craft_missing' })).toBe(false)
      const bob = partyOf(TRIAL_PARTIES.bob)
      await harness.economy.quests.submit({
        questId: pack.quests.claimed, actor: bob, summary: '已交付 README 与测试输出', evidence: ['npm test passed'],
      })
      await harness.economy.quests.settle({
        questId: pack.quests.claimed, actor: party('trial_reviewer'), verdict: 'approved', reason: 'meets the seeded acceptance',
      })
      expect(await packIsUsable(harness.economy, pack)).toBe(false)
    } finally {
      await harness.dispose()
    }
  })
})
