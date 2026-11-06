/**
 * Evolution rules are deterministic on purpose, so they are proven here without
 * a database: equal environments produce one key, thin samples stay uncertain,
 * reuse ranks by evidence rather than popularity, and a connector's scope — not
 * the caller's wish — decides whether external access runs now, waits or fails.
 *
 * 进化规则刻意是确定性的，因此在这里脱库证明：相同环境产生同一个键、薄样本保持不确定、
 * 复用按证据而不是热度排序、外部访问由连接器范围（而不是调用方愿望）决定立即执行、等待还是失败。
 */

import { describe, expect, it } from 'vitest'
import {
  assertTrialBudget, comparableEnvironments, decideExploration, judgeTrial, nicheKeyOf, rankReusable,
  type Environment, type ReusableCandidate, type TrialDimensions,
} from '../src/index.ts'

/** One environment; each case varies a single fact. 一个环境；每个用例只改一项事实。 */
const ENV: Environment = {
  observedInputs: ['summarise a PR'], environmentFacts: ['repo readable'], acceptanceRefs: ['summary.md'],
  budgetClass: 'small', evidenceVersion: 'v1',
}

/** One dimension set. 一组维度。 */
function dims(overrides: Partial<TrialDimensions> = {}): TrialDimensions {
  return { accepted: 2, rejected: 0, tokens: 100, externalCost: 0, humanInterventions: 0, ...overrides }
}

/** One reusable candidate. 一个可复用候选。 */
function candidate(overrides: Partial<ReusableCandidate> = {}): ReusableCandidate {
  return { id: 'c1', nicheKey: nicheKeyOf(ENV), status: 'trialing', baseline: false, passedTrials: 0, lastTokens: 100, ...overrides }
}

describe('observation keys', () => {
  it('are order-independent and change with evidence version or budget', () => {
    const reordered: Environment = { ...ENV, observedInputs: [...ENV.observedInputs].reverse() }
    expect(nicheKeyOf(reordered)).toBe(nicheKeyOf(ENV))
    expect(comparableEnvironments(reordered, ENV)).toBe(true)
    expect(nicheKeyOf({ ...ENV, evidenceVersion: 'v2' })).not.toBe(nicheKeyOf(ENV))
    expect(nicheKeyOf({ ...ENV, budgetClass: 'large' })).not.toBe(nicheKeyOf(ENV))
  })
})

describe('trial judgement', () => {
  it('fails on a rejected acceptance item regardless of cost', () => {
    const outcome = judgeTrial({ candidate: dims({ rejected: 1, tokens: 1 }), baseline: dims(), sampleSize: 9, comparable: true })
    expect(outcome.verdict).toBe('failed')
  })

  it('stays uncertain on a thin sample and passes a clear improvement', () => {
    expect(judgeTrial({ candidate: dims({ tokens: 50 }), baseline: dims(), sampleSize: 2, comparable: true }).verdict).toBe('uncertain')
    expect(judgeTrial({ candidate: dims({ tokens: 50 }), baseline: dims(), sampleSize: 3, comparable: true }).verdict).toBe('passed')
    expect(judgeTrial({ candidate: dims({ tokens: 150 }), baseline: dims(), sampleSize: 3, comparable: true }).verdict).toBe('failed')
  })

  it('marks a failing baseline as incomparable evidence', () => {
    const outcome = judgeTrial({ candidate: dims(), baseline: dims({ rejected: 1 }), sampleSize: 9, comparable: true })
    expect(outcome.comparable).toBe(false)
    expect(outcome.verdict).toBe('uncertain')
  })

  it('refuses an over-budget trial', () => {
    expect(() => assertTrialBudget(90, 20, 100)).toThrow()
    expect(() => assertTrialBudget(10, 20, 100)).not.toThrow()
  })
})

describe('reuse ranking', () => {
  it('puts the baseline first, then more passed trials, then lower cost', () => {
    const ranked = rankReusable([
      candidate({ id: 'cheap', passedTrials: 1, lastTokens: 10 }),
      candidate({ id: 'base', baseline: true, passedTrials: 0, lastTokens: 500 }),
      candidate({ id: 'proven', passedTrials: 3, lastTokens: 300 }),
      candidate({ id: 'retired', status: 'retired', passedTrials: 9 }),
      candidate({ id: 'other-niche', nicheKey: 'different' }),
    ], ENV)
    expect(ranked.map(entry => entry.id)).toEqual(['base', 'proven', 'cheap'])
  })
})

describe('connector scope', () => {
  it('runs an in-scope read, sends a write to a human, and refuses the rest', () => {
    const base = { mode: 'read-only' as const, status: 'active' as const, allowedTargets: ['docs'], tokenBudget: 100 }
    expect(decideExploration({ ...base, target: 'docs', risk: 'read', estimatedTokens: 10 }).status).toBe('approved')
    expect(decideExploration({ ...base, target: 'docs', risk: 'write', estimatedTokens: 10 }).status).toBe('pending-approval')
    expect(decideExploration({ ...base, target: 'elsewhere', risk: 'read', estimatedTokens: 10 }).status).toBe('denied')
    expect(decideExploration({ ...base, target: 'docs', risk: 'read', estimatedTokens: 500 }).status).toBe('denied')
    expect(decideExploration({ ...base, status: 'revoked', target: 'docs', risk: 'read', estimatedTokens: 1 }).status).toBe('denied')
  })
})
