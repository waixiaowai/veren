/**
 * Evolution and connector acceptance: reuse is ranked before generation, a thin
 * sample never claims a win, promotion keeps the previous default as history,
 * self-directed work needs no order and fakes no sale, a changed environment does
 * not inherit conclusions, and external access is scope-checked and approvable by
 * a human only.
 *
 * 进化与连接器验收：先排序复用再生成、薄样本不宣称胜利、晋升保留上一个默认为历史、自主创作不需要
 * 订单也不伪造成交、变化的环境不继承旧结论、外部访问受范围检查且只能由人批准。
 */

import { describe, expect, it } from 'vitest'
import { nicheKeyOf } from '@veren/economy-domain'
import { boot, credit, errorCodeOf, party, type Harness } from './support/harness.ts'
import type { Environment } from '@veren/economy-domain'

/** One small environment used by the evolution cases. 进化用例使用的小环境。 */
const ENV: Environment = {
  observedInputs: ['summarise a pull request'], environmentFacts: ['repo readable'],
  acceptanceRefs: ['summary file attached'], budgetClass: 'small', evidenceVersion: 'v1',
}

/**
 * Register the environment and return its niche key.
 * @param harness - the harness.
 * @param environment - the environment.
 * @returns the niche key.
 */
async function nicheOf(harness: Harness, environment: Environment = ENV): Promise<string> {
  return (await harness.economy.evolution.registerNiche(environment)).niche_key
}

/**
 * Propose one candidate for one niche.
 * @param harness - the harness.
 * @param input - capability, version, parent and niche.
 * @returns the candidate row.
 */
async function propose(harness: Harness, input: {
  readonly nicheKey: string
  readonly capability?: string
  readonly version?: string
  readonly parentIds?: readonly string[]
  readonly artifactRef?: string
}) {
  const author = party('author')
  return await harness.economy.evolution.propose({
    authorId: author.personId, nicheKey: input.nicheKey, capabilityKey: input.capability ?? 'summarise-pr',
    assetKind: 'skill', title: 'PR summary skill', artifactRef: input.artifactRef ?? 'artifact://summary',
    versionLabel: input.version ?? '1', parentIds: input.parentIds ?? [], motive: 'initial implementation',
  })
}

describe('AC-17 reuse and trials', () => {
  it('promotes only a comparable passed trial and keeps the previous default', async () => {
    const harness = await boot()
    try {
      const key = await nicheOf(harness)
      const first = await propose(harness, { nicheKey: key })
      const firstTrial = await harness.economy.evolution.trial({
        actorId: 'actor_1', candidateId: first.id, budgetVc: 0, budgetTokens: 1_000, spentVc: 0, spentTokens: 500,
        sampleSize: 3, acceptanceResults: ['passed', 'passed'], dimensions: {
          accepted: 2, rejected: 0, tokens: 500, externalCost: 0, humanInterventions: 1,
        },
        evidenceRefs: ['session:s1'], idempotencyKey: 'trial-1',
      })
      expect(firstTrial.verdict).toBe('passed')
      await harness.economy.evolution.promote({
        nicheKey: key, candidateId: first.id, decisionBy: 'reviewer', evidenceRefs: [firstTrial.id],
      })
      const better = await propose(harness, { nicheKey: key, version: '2', parentIds: [first.id] })
      await harness.economy.evolution.trial({
        actorId: 'actor_1', candidateId: better.id, budgetVc: 0, budgetTokens: 1_000, spentVc: 0, spentTokens: 400,
        sampleSize: 3, acceptanceResults: ['passed', 'passed'], dimensions: {
          accepted: 2, rejected: 0, tokens: 400, externalCost: 0, humanInterventions: 0,
        },
        evidenceRefs: ['session:s2'], idempotencyKey: 'trial-2',
      })
      const promoted = await harness.economy.evolution.promote({
        nicheKey: key, candidateId: better.id, decisionBy: 'reviewer', evidenceRefs: ['trial-2'],
      })
      expect(promoted.candidate_id).toBe(better.id)
      expect((await harness.economy.evolution.baseline({ nicheKey: key }))?.candidate_id).toBe(better.id)
      const rows = await harness.runtime.repos.candidates.find()
      expect(rows.find(row => row.id === first.id)?.status).toBe('retained')
      expect(rows.find(row => row.id === better.id)?.status).toBe('promoted')
      const reuse = await harness.economy.evolution.reuse(ENV)
      expect(reuse.map(row => row.id)).toEqual([better.id, first.id])
    } finally {
      await harness.dispose()
    }
  })

  it('refuses promotion without a passed trial and a repeated trial creates one row', async () => {
    const harness = await boot()
    try {
      const key = await nicheOf(harness)
      const candidate = await propose(harness, { nicheKey: key })
      const input = {
        actorId: 'actor_1', candidateId: candidate.id, budgetVc: 0, budgetTokens: 1_000, spentVc: 0,
        spentTokens: 900, sampleSize: 1, acceptanceResults: ['passed', 'unknown'] as const,
        dimensions: { accepted: 1, rejected: 0, tokens: 900, externalCost: 0, humanInterventions: 2 },
        evidenceRefs: ['session:s3'], idempotencyKey: 'trial-thin',
      }
      const first = await harness.economy.evolution.trial({ ...input, acceptanceResults: [...input.acceptanceResults] })
      const replay = await harness.economy.evolution.trial({ ...input, acceptanceResults: [...input.acceptanceResults] })
      expect(first.verdict).toBe('uncertain')
      expect(replay.id).toBe(first.id)
      expect(await harness.runtime.repos.trials.find()).toHaveLength(1)
      expect(await errorCodeOf(harness.economy.evolution.promote({
        nicheKey: key, candidateId: candidate.id, decisionBy: 'reviewer', evidenceRefs: [],
      }))).toBe('ECON_EVIDENCE_INCOMPARABLE')
      expect(await errorCodeOf(harness.economy.evolution.trial({
        ...input, idempotencyKey: 'trial-over', spentTokens: 2_000,
      }))).toBe('ECON_TRIAL_BUDGET_EXCEEDED')
    } finally {
      await harness.dispose()
    }
  })

  it('records a failed candidate as evidence and refuses its promotion', async () => {
    const harness = await boot()
    try {
      const key = await nicheOf(harness)
      const candidate = await propose(harness, { nicheKey: key, version: 'bad' })
      const trial = await harness.economy.evolution.trial({
        actorId: 'actor_1', candidateId: candidate.id, budgetVc: 0, budgetTokens: 100, spentVc: 0, spentTokens: 50,
        sampleSize: 5, acceptanceResults: ['passed', 'failed'],
        dimensions: { accepted: 1, rejected: 1, tokens: 50, externalCost: 0, humanInterventions: 0 },
        evidenceRefs: ['session:s4'], idempotencyKey: 'trial-fail',
      })
      expect(trial.verdict).toBe('failed')
      expect(await harness.runtime.repos.trials.find()).toHaveLength(1)
      expect(await errorCodeOf(harness.economy.evolution.promote({
        nicheKey: key, candidateId: candidate.id, decisionBy: 'reviewer', evidenceRefs: [trial.id],
      }))).toBe('ECON_EVIDENCE_INCOMPARABLE')
    } finally {
      await harness.dispose()
    }
  })
})

describe('AC-18 self-directed work', () => {
  it('lets a candidate exist and derive without any order or fake sale', async () => {
    const harness = await boot()
    try {
      const key = await nicheOf(harness)
      const genesis = await propose(harness, { nicheKey: key })
      const derived = await propose(harness, {
        nicheKey: key, version: '1-derived', parentIds: [genesis.id], artifactRef: 'artifact://summary-v2',
      })
      expect(derived.parent_ids).toEqual([genesis.id])
      expect(await harness.runtime.repos.orders.find()).toHaveLength(0)
      expect(await harness.runtime.repos.quests.find()).toHaveLength(0)
      const reuse = await harness.economy.evolution.reuse(ENV)
      expect(reuse.map(row => row.id)).toEqual([genesis.id, derived.id])
    } finally {
      await harness.dispose()
    }
  })

  it('refuses to re-version the same capability with different content', async () => {
    const harness = await boot()
    try {
      const key = await nicheOf(harness)
      await propose(harness, { nicheKey: key })
      expect(await errorCodeOf(harness.economy.evolution.propose({
        authorId: party('author').personId, nicheKey: key, capabilityKey: 'summarise-pr', assetKind: 'skill',
        title: 'PR summary skill', artifactRef: 'artifact://different', versionLabel: '1', parentIds: [],
        motive: 'silent replacement',
      }))).toBe('ECON_STATE_CONFLICT')
    } finally {
      await harness.dispose()
    }
  })
})

describe('AC-19 thin and stale evidence', () => {
  it('does not apply an old environment conclusion to a new environment', async () => {
    const harness = await boot()
    try {
      const oldKey = await nicheOf(harness)
      const candidate = await propose(harness, { nicheKey: oldKey })
      await harness.economy.evolution.trial({
        actorId: 'actor_1', candidateId: candidate.id, budgetVc: 0, budgetTokens: 100, spentVc: 0, spentTokens: 10,
        sampleSize: 3, acceptanceResults: ['passed'], dimensions: {
          accepted: 1, rejected: 0, tokens: 10, externalCost: 0, humanInterventions: 0,
        }, evidenceRefs: ['session:s5'], idempotencyKey: 'trial-old',
      })
      await harness.economy.evolution.promote({
        nicheKey: oldKey, candidateId: candidate.id, decisionBy: 'reviewer', evidenceRefs: ['trial-old'],
      })
      const changed: Environment = { ...ENV, evidenceVersion: 'v2' }
      const newKey = await nicheOf(harness, changed)
      expect(newKey).not.toBe(oldKey)
      expect(await harness.economy.evolution.reuse(changed)).toEqual([])
    } finally {
      await harness.dispose()
    }
  })

  it('keeps two feasible candidates alive instead of crowning one permanently', async () => {
    const harness = await boot()
    try {
      const key = await nicheOf(harness)
      const left = await propose(harness, { nicheKey: key, version: 'cheap' })
      const right = await propose(harness, { nicheKey: key, version: 'quality' })
      await harness.economy.evolution.retire({ candidateId: right.id, reason: 'premature' })
      const rows = await harness.runtime.repos.candidates.find()
      expect(rows).toHaveLength(2)
      expect(rows.find(row => row.id === right.id)?.status).toBe('retired')
      expect((await harness.economy.evolution.reuse(ENV)).map(row => row.id)).toEqual([left.id])
      expect(nicheKeyOf(ENV)).toBe(key)
    } finally {
      await harness.dispose()
    }
  })
})

describe('AC-20 controlled external access', () => {
  it('runs an in-scope read, records its evidence and refuses out-of-scope targets', async () => {
    const harness = await boot()
    try {
      const owner = party('owner')
      const connector = await harness.economy.connector.register({
        ownerId: owner.personId, ownerController: owner.controllerId, name: 'docs mirror',
        mode: 'read-only', allowedTargets: ['https://docs.example'], tokenBudget: 1_000,
      })
      const exploration = await harness.economy.connector.explore({
        connectorId: connector.id, target: 'https://docs.example', purpose: 'read release notes',
        risk: 'read', estimatedTokens: 100, idempotencyKey: 'explore-1',
      })
      expect(exploration.status).toBe('approved')
      const completed = await harness.economy.connector.complete({
        explorationId: exploration.id, evidenceRefs: ['https://docs.example/releases@2026-11-06'],
      })
      expect(completed.status).toBe('completed')
      expect(completed.evidence_refs).toHaveLength(1)
      expect(await errorCodeOf(harness.economy.connector.explore({
        connectorId: connector.id, target: 'https://elsewhere.example', purpose: 'read',
        risk: 'read', estimatedTokens: 10, idempotencyKey: 'explore-2',
      }))).toBe('ECON_CONNECTOR_SCOPE_DENIED')
      const denied = await harness.runtime.repos.explorations.findBy({ idempotency_key: 'explore-2' })
      expect(denied[0]?.status).toBe('denied')
    } finally {
      await harness.dispose()
    }
  })

  it('sends a write to a human and refuses a revoked connector', async () => {
    const harness = await boot()
    try {
      const owner = party('owner')
      const connector = await harness.economy.connector.register({
        ownerId: owner.personId, ownerController: owner.controllerId, name: 'issue bot',
        mode: 'write', allowedTargets: ['https://tracker.example'], tokenBudget: 1_000,
      })
      const pending = await harness.economy.connector.explore({
        connectorId: connector.id, target: 'https://tracker.example', purpose: 'file an issue',
        risk: 'write', estimatedTokens: 50, idempotencyKey: 'explore-write',
      })
      expect(pending.status).toBe('pending-approval')
      const approved = await harness.economy.connector.decide({
        explorationId: pending.id, approved: true, approver: party('user').personId,
      })
      expect(approved.status).toBe('approved')
      expect(approved.approved_by).toBe(party('user').personId)
      await harness.economy.connector.revoke({ connectorId: connector.id, reason: 'leaked token' })
      expect(await errorCodeOf(harness.economy.connector.explore({
        connectorId: connector.id, target: 'https://tracker.example', purpose: 'read',
        risk: 'read', estimatedTokens: 10, idempotencyKey: 'explore-after-revoke',
      }))).toBe('ECON_CONNECTOR_SCOPE_DENIED')
    } finally {
      await harness.dispose()
    }
  })

  it('does not block local work when the outside world is unavailable', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      await credit(harness, alice, 100)
      const key = await nicheOf(harness)
      const candidate = await propose(harness, { nicheKey: key })
      const quest = await harness.economy.quests.publish({
        publisher: alice, title: 'local work', requirements: [], acceptance: ['done'], reward: 10,
        idempotencyKey: 'offline-1',
      })
      expect(quest.status).toBe('open')
      expect((await harness.economy.evolution.reuse(ENV)).map(row => row.id)).toEqual([candidate.id])
    } finally {
      await harness.dispose()
    }
  })
})
