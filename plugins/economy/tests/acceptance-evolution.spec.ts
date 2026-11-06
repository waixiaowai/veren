/**
 * The acceptance ledger, second half: evolution, connector, token usage and
 * parameter publication.
 *
 * AC-01 to AC-07 stay in `acceptance.spec.ts`; splitting keeps each file within the
 * repository's per-file limit while every criterion still has one executable probe.
 *
 * 验收账本第二半：进化、连接器、token 用量与参数发布。
 *
 * AC-01 至 AC-07 留在 `acceptance.spec.ts`；拆分让每个文件都在仓库的单文件上限内，同时每条准则仍有
 * 一个可执行探针。
 */

import { describe, expect, it } from 'vitest'
import { usageFromHost } from '@veren/economy-domain'
import { balanceOf, boot, credit, errorCodeOf, party } from './support/harness.ts'

describe('AC-17 to AC-20', () => {
  it('AC-17 reuses the promoted baseline before generating and keeps the old default', async () => {
    const harness = await boot()
    try {
      const environment = {
        observedInputs: ['summarise a PR'], environmentFacts: ['repo readable'],
        acceptanceRefs: ['summary file'], budgetClass: 'small', evidenceVersion: 'v1',
      }
      const niche = await harness.economy.evolution.registerNiche(environment)
      const author = party('author')
      const first = await harness.economy.evolution.propose({
        authorId: author.personId, nicheKey: niche.niche_key, capabilityKey: 'summarise-pr', assetKind: 'skill',
        title: 'summary', artifactRef: 'artifact://a', versionLabel: '1', parentIds: [], motive: 'initial',
      })
      await harness.economy.evolution.trial({
        actorId: author.personId, candidateId: first.id, budgetVc: 0, budgetTokens: 100, spentVc: 0,
        spentTokens: 80, sampleSize: 3, acceptanceResults: ['passed'],
        dimensions: { accepted: 1, rejected: 0, tokens: 80, externalCost: 0, humanInterventions: 0 },
        evidenceRefs: ['session:a'], idempotencyKey: 'ac17-a',
      })
      await harness.economy.evolution.promote({
        nicheKey: niche.niche_key, candidateId: first.id, decisionBy: 'reviewer', evidenceRefs: ['ac17-a'],
      })
      const second = await harness.economy.evolution.propose({
        authorId: author.personId, nicheKey: niche.niche_key, capabilityKey: 'summarise-pr', assetKind: 'skill',
        title: 'summary', artifactRef: 'artifact://b', versionLabel: '2', parentIds: [first.id], motive: 'cheaper',
      })
      const ranked = await harness.economy.evolution.reuse(environment)
      expect(ranked.map(row => row.id)).toEqual([first.id, second.id])
      expect((await harness.runtime.repos.candidates.find()).find(row => row.id === first.id)?.status).toBe('promoted')
    } finally {
      await harness.dispose()
    }
  })

  it('AC-18 lets self-directed candidates exist without an order and records lineage', async () => {
    const harness = await boot()
    try {
      const environment = {
        observedInputs: ['write a poem'], environmentFacts: ['no data needed'],
        acceptanceRefs: ['audience feedback'], budgetClass: 'small', evidenceVersion: 'v1',
      }
      const niche = await harness.economy.evolution.registerNiche(environment)
      const author = party('author')
      const genesis = await harness.economy.evolution.propose({
        authorId: author.personId, nicheKey: niche.niche_key, capabilityKey: 'poem', assetKind: 'skill',
        title: 'poem', artifactRef: 'artifact://p1', versionLabel: '1', parentIds: [], motive: 'own idea',
      })
      const derived = await harness.economy.evolution.propose({
        authorId: author.personId, nicheKey: niche.niche_key, capabilityKey: 'poem', assetKind: 'skill',
        title: 'poem', artifactRef: 'artifact://p2', versionLabel: '2', parentIds: [genesis.id], motive: 'derive',
      })
      expect(derived.parent_ids).toEqual([genesis.id])
      expect(await harness.runtime.repos.orders.find()).toHaveLength(0)
    } finally {
      await harness.dispose()
    }
  })

  it('AC-19 keeps a thin sample uncertain and starts a new niche on a new environment', async () => {
    const harness = await boot()
    try {
      const base = {
        observedInputs: ['x'], environmentFacts: ['y'], acceptanceRefs: ['z'], budgetClass: 'small', evidenceVersion: 'v1',
      }
      const niche = await harness.economy.evolution.registerNiche(base)
      const author = party('author')
      const candidate = await harness.economy.evolution.propose({
        authorId: author.personId, nicheKey: niche.niche_key, capabilityKey: 'cap', assetKind: 'tool',
        title: 'cap', artifactRef: 'artifact://c', versionLabel: '1', parentIds: [], motive: 'initial',
      })
      const trial = await harness.economy.evolution.trial({
        actorId: author.personId, candidateId: candidate.id, budgetVc: 0, budgetTokens: 100, spentVc: 0,
        spentTokens: 10, sampleSize: 1, acceptanceResults: ['passed'],
        dimensions: { accepted: 1, rejected: 0, tokens: 10, externalCost: 0, humanInterventions: 0 },
        evidenceRefs: ['session:t'], idempotencyKey: 'ac19-a',
      })
      expect(trial.verdict).toBe('uncertain')
      const changed = { ...base, evidenceVersion: 'v2' }
      expect(await harness.economy.evolution.reuse(changed)).toEqual([])
    } finally {
      await harness.dispose()
    }
  })

  it('AC-20 refuses out-of-scope external access while local work continues', async () => {
    const harness = await boot()
    try {
      const owner = party('owner')
      const connector = await harness.economy.connector.register({
        ownerId: owner.personId, ownerController: owner.controllerId, name: 'docs',
        mode: 'read-only', allowedTargets: ['docs.example'], tokenBudget: 100,
      })
      expect(await errorCodeOf(harness.economy.connector.explore({
        connectorId: connector.id, target: 'other.example', purpose: 'read', risk: 'read',
        estimatedTokens: 10, idempotencyKey: 'ac20-denied',
      }))).toBe('ECON_CONNECTOR_SCOPE_DENIED')
      const alice = party('alice')
      await credit(harness, alice, 100)
      const quest = await harness.economy.quests.publish({
        publisher: alice, title: 'local', requirements: [], acceptance: ['done'], reward: 10,
        idempotencyKey: 'ac20-local',
      })
      expect(quest.status).toBe('open')
      expect(await harness.runtime.repos.explorations.find()).toHaveLength(1)
    } finally {
      await harness.dispose()
    }
  })
})

describe('AC-21', () => {
  it('AC-21 keeps the default on a converged trial and refuses an exhausted budget', async () => {
    const harness = await boot()
    try {
      const environment = {
        observedInputs: ['summarise a PR'], environmentFacts: ['repo readable'],
        acceptanceRefs: ['summary file'], budgetClass: 'small', evidenceVersion: 'v1',
      }
      const niche = await harness.economy.evolution.registerNiche(environment)
      const author = party('author')
      const first = await harness.economy.evolution.propose({
        authorId: author.personId, nicheKey: niche.niche_key, capabilityKey: 'summarise-pr', assetKind: 'skill',
        title: 'summary', artifactRef: 'artifact://ac21-a', versionLabel: '1', parentIds: [], motive: 'initial',
      })
      await harness.economy.evolution.trial({
        actorId: author.personId, candidateId: first.id, budgetVc: 0, budgetTokens: 100, spentVc: 0,
        spentTokens: 80, sampleSize: 3, acceptanceResults: ['passed', 'passed', 'passed'],
        dimensions: { accepted: 3, rejected: 0, tokens: 200, externalCost: 0, humanInterventions: 0 },
        evidenceRefs: ['session:ac21'], idempotencyKey: 'ac21-passed',
      })
      await harness.economy.evolution.promote({
        nicheKey: niche.niche_key, candidateId: first.id, decisionBy: 'reviewer', evidenceRefs: ['ac21-passed'],
      })
      const second = await harness.economy.evolution.propose({
        authorId: author.personId, nicheKey: niche.niche_key, capabilityKey: 'summarise-pr', assetKind: 'skill',
        title: 'summary', artifactRef: 'artifact://ac21-b', versionLabel: '2', parentIds: [first.id], motive: 'cheaper',
      })
      const converged = await harness.economy.evolution.trial({
        actorId: author.personId, candidateId: second.id, budgetVc: 0, budgetTokens: 100, spentVc: 0,
        spentTokens: 60, sampleSize: 2, acceptanceResults: ['rejected', 'rejected'],
        dimensions: { accepted: 0, rejected: 2, tokens: 120, externalCost: 0, humanInterventions: 0 },
        evidenceRefs: ['session:ac21-failed'], idempotencyKey: 'ac21-failed',
      })
      expect(converged.verdict).toBe('failed')
      expect(await errorCodeOf(harness.economy.evolution.promote({
        nicheKey: niche.niche_key, candidateId: second.id, decisionBy: 'reviewer', evidenceRefs: ['ac21-failed'],
      }))).toBe('ECON_EVIDENCE_INCOMPARABLE')
      expect((await harness.economy.evolution.baseline({ nicheKey: niche.niche_key }))?.candidate_id).toBe(first.id)
      expect(await errorCodeOf(harness.economy.evolution.trial({
        actorId: author.personId, candidateId: second.id, budgetVc: 0, budgetTokens: 100, spentVc: 0,
        spentTokens: 200, sampleSize: 2, acceptanceResults: ['passed'], evidenceRefs: ['session:ac21-over'],
        idempotencyKey: 'ac21-over',
      }))).toBe('ECON_TRIAL_BUDGET_EXCEEDED')
      const changed = { ...environment, evidenceVersion: 'v2' }
      const otherNiche = await harness.economy.evolution.registerNiche(changed)
      expect(await harness.economy.evolution.baseline({ nicheKey: otherNiche.niche_key })).toBeUndefined()
    } finally {
      await harness.dispose()
    }
  })
})

describe('AC-15 and AC-16', () => {
  it('AC-15 keeps tokens separate from VC and marks unreported usage', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      const before = await harness.economy.ledger.supply()
      await harness.economy.patron.recordUsage({
        personId: alice.personId, sessionId: 's1', reported: true,
        usage: usageFromHost({ uncachedInputTokens: 70, outputTokens: 30, cacheReadTokens: 5, cacheWriteTokens: 2 }),
      })
      await harness.economy.patron.recordUsage({
        personId: alice.personId, sessionId: 's1', reported: false, usage: usageFromHost({}),
      })
      expect(await harness.economy.ledger.supply()).toBe(before)
      const budget = await harness.economy.patron.budget({
        personId: alice.personId, controllerId: alice.controllerId, since: 0,
      })
      expect(budget.usage.reported).toBe(false)
      expect(budget.usage.usage.outputTokens).toBe(30)
      expect(budget.usage.usage.cacheReadTokens).toBe(5)
    } finally {
      await harness.dispose()
    }
  })

  it('AC-16 lets an operator publish parameters without touching any balance', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      await harness.economy.ledger.grantStarter({ personId: alice.personId, controllerId: alice.controllerId })
      const before = await harness.economy.ledger.supply()
      await harness.economy.policy.setParameters({
        marketFeeBps: 500, craftReviewFee: 30, starterBudget: 1_000, updatedBy: 'operator',
      })
      expect(await harness.economy.ledger.supply()).toBe(before)
      expect(await balanceOf(harness, alice)).toEqual({ available: 1_000, held: 0 })
      expect(Object.keys(harness.economy.policy)).not.toContain('balance')
      expect((await harness.economy.policy.parameters()).market_fee_bps).toBe(500)
    } finally {
      await harness.dispose()
    }
  })
})
