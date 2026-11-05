/**
 * trust.md's acceptance table, one case per row: a mailbox threshold refusal
 * writes nothing, a bad captcha refuses with `1000`, the review switch diverts,
 * a forbidden word diverts, a member limit can divert or reject, an IP limit
 * always rejects, and a comment is never diverted to review.
 *
 * The ordering tests exist because trust.md §4 warns that swapping two checks
 * leaks the throttling thresholds to an unverified member.
 *
 * trust.md 的验收表，每行一个用例：邮箱门槛拒绝时什么都不写、错误验证码以 `1000` 拒绝、审核开关转审、
 * 违禁词转审、成员限流可转审或拒绝、IP 限流一律拒绝、评论永不转审。顺序用例的存在是因为 trust.md §4
 * 提醒调换两项检查会把频控阈值泄露给未验证成员。
 */

import { describe, expect, it } from 'vitest'
import type { Principal } from '@veren/forum-access'
import { asMemberId, DEFAULT_CONFIG, type ConfigService } from './support.ts'
import {
  compileWordList, matchForbidden, ModerationGate, RateLimiter,
  type AdmissionContext, type ForbiddenWordRecord, type KindLimits, type TrustDeps,
} from '../src/index.ts'

const member = asMemberId('m1')

/**
 * A principal that passes every eligibility check.
 * @param overrides - traits to override.
 * @returns the principal.
 */
function principalOf(overrides: Partial<Principal> = {}): Principal {
  return {
    memberId: member, nickname: 'x', status: 'active', forbiddenUntil: 0, observedUntil: 0,
    roles: [], permissions: [], emailVerified: true, passwordSet: true, ...overrides,
  }
}

/**
 * A limits table where everything is off unless a test turns it on.
 * @param overrides - per-kind overrides.
 * @returns the limits.
 */
function limitsOf(overrides: Partial<Record<'topic' | 'article' | 'comment', KindLimits>> = {}) {
  const off = { enabled: false, windowSeconds: 60, maxEvents: 1, onExceed: 'reject' as const }
  return {
    topic: { member: off, ip: off },
    article: { member: off, ip: off },
    comment: { member: off, ip: off },
    ...overrides,
  }
}

/**
 * Build a gate over a chosen dictionary and configuration.
 * @param options - dictionary, limits, config patch and captcha outcome.
 * @returns the gate plus the pieces a test may inspect.
 */
function gateOf(options: {
  dictionary?: readonly ForbiddenWordRecord[]
  limits?: ReturnType<typeof limitsOf>
  config?: Partial<typeof DEFAULT_CONFIG>
  captcha?: boolean
} = {}) {
  const snapshot = { ...DEFAULT_CONFIG, ...options.config }
  const config = { snapshot: async () => snapshot } as unknown as ConfigService
  const dictionary = options.dictionary ?? []
  const limits = options.limits ?? limitsOf()
  const deps: TrustDeps = {
    dictionary: () => dictionary,
    verifyCaptcha: async () => options.captcha ?? true,
    limits: () => limits,
  }
  return { gate: new ModerationGate(deps, config), limits }
}

/**
 * A publish context that would otherwise pass.
 * @param overrides - facts to override.
 * @returns the context.
 */
function contextOf(overrides: Partial<AdmissionContext> = {}): AdmissionContext {
  return {
    principal: principalOf(), kind: 'topic', title: 'hello', content: 'world',
    ip: '10.0.0.1', now: 1_000_000, ...overrides,
  }
}

describe('mailbox threshold (TR-1)', () => {
  it('refuses with 1004 when the site requires verification and the member has none', async () => {
    const { gate } = gateOf({ config: { publish: { ...DEFAULT_CONFIG.publish, emailVerifiedForTopic: true } } })
    const decision = await gate.evaluatePublish(contextOf({ principal: principalOf({ emailVerified: false }) }))
    expect(decision).toMatchObject({ decision: 'reject', error: { code: 1004 } })
  })

  it('lets an unverified member through when the site does not require it', async () => {
    const { gate } = gateOf()
    const decision = await gate.evaluatePublish(contextOf({ principal: principalOf({ emailVerified: false }) }))
    expect(decision).toEqual({ decision: 'pass' })
  })
})

describe('captcha (TR-2)', () => {
  it('refuses with 1000 when the answer is wrong', async () => {
    const { gate } = gateOf({ config: { publish: { ...DEFAULT_CONFIG.publish, topicCaptcha: true } }, captcha: false })
    const decision = await gate.evaluatePublish(contextOf({
      captcha: { id: 'c', code: 'bad', protocol: 2 },
    }))
    expect(decision).toMatchObject({ decision: 'reject', error: { code: 1000 } })
  })

  it('refuses when no proof was supplied at all', async () => {
    const { gate } = gateOf({ config: { publish: { ...DEFAULT_CONFIG.publish, topicCaptcha: true } } })
    expect(await gate.evaluatePublish(contextOf())).toMatchObject({ decision: 'reject', error: { code: 1000 } })
  })

  it('only demands a captcha for topics, never for a tweet', async () => {
    const { gate } = gateOf({ config: { publish: { ...DEFAULT_CONFIG.publish, topicCaptcha: true } } })
    expect(await gate.evaluatePublish(contextOf({ kind: 'tweet' }))).toEqual({ decision: 'pass' })
  })
})

describe('review switches (TR-3, TR-4)', () => {
  it('diverts every topic when the global switch is on', async () => {
    const { gate } = gateOf({ config: { publish: { ...DEFAULT_CONFIG.publish, topicPending: true } } })
    expect(await gate.evaluatePublish(contextOf())).toEqual({ decision: 'review', reason: 'GLOBAL_REVIEW' })
  })

  it('diverts when a plain forbidden word appears in the body', async () => {
    const { gate } = gateOf({ dictionary: [{ type: 'word', word: 'spam' }] })
    const decision = await gate.evaluatePublish(contextOf({ title: 'hello', content: 'this is SPAM' }))
    expect(decision.decision).toBe('review')
    if (decision.decision === 'review') {
      expect(decision.reason).toBe('FORBIDDEN_WORD')
      expect(decision.hits?.[0]?.pattern).toBe('spam')
    }
  })

  it('diverts when a forbidden word appears only in the title', async () => {
    const { gate } = gateOf({ dictionary: [{ type: 'word', word: 'bad' }] })
    expect(await gate.evaluatePublish(contextOf({ title: 'a bad title', content: 'clean' })))
      .toMatchObject({ decision: 'review', reason: 'FORBIDDEN_WORD' })
  })

  it('diverts when a regular expression matches', async () => {
    const { gate } = gateOf({ dictionary: [{ type: 'regex', word: '\\b\\d{11}\\b' }] })
    expect(await gate.evaluatePublish(contextOf({ title: 'x', content: 'call 13800138000 now' })))
      .toMatchObject({ decision: 'review', reason: 'FORBIDDEN_WORD' })
  })
})

describe('rate limits (TR-5, TR-6)', () => {
  const reviewLimit = { enabled: true, windowSeconds: 60, maxEvents: 1, onExceed: 'review' as const }
  const rejectLimit = { enabled: true, windowSeconds: 60, maxEvents: 1, onExceed: 'reject' as const }
  const off = { enabled: false, windowSeconds: 60, maxEvents: 1, onExceed: 'reject' as const }

  it('lets the first event through and diverts the second when configured to review', async () => {
    const limits = limitsOf({ topic: { member: reviewLimit, ip: off } })
    const { gate } = gateOf({ limits })
    expect(await gate.evaluatePublish(contextOf())).toEqual({ decision: 'pass' })
    expect(await gate.evaluatePublish(contextOf({ now: 1_100 })))
      .toEqual({ decision: 'review', reason: 'RATE_LIMIT' })
  })

  it('rejects instead of diverting when the member limit says reject', async () => {
    const limits = limitsOf({ topic: { member: rejectLimit, ip: off } })
    const { gate } = gateOf({ limits })
    await gate.evaluatePublish(contextOf())
    expect(await gate.evaluatePublish(contextOf({ now: 1_100 }))).toMatchObject({ decision: 'reject' })
  })

  it('always rejects on the IP limit, never diverting (key decision 3)', async () => {
    const limits = limitsOf({ topic: { member: off, ip: { ...reviewLimit, onExceed: 'reject' } } })
    const { gate } = gateOf({ limits })
    await gate.evaluatePublish(contextOf())
    expect(await gate.evaluatePublish(contextOf({ now: 1_100 }))).toMatchObject({ decision: 'reject' })
  })

  it('forgets events that fell out of the sliding window', async () => {
    const limits = limitsOf({ topic: { member: reviewLimit, ip: off } })
    const { gate } = gateOf({ limits })
    await gate.evaluatePublish(contextOf({ now: 0 }))
    expect(await gate.evaluatePublish(contextOf({ now: 61_000 }))).toEqual({ decision: 'pass' })
  })
})

describe('comment path (key decision 4)', () => {
  it('never diverts a comment to review, even when the global switch is on', async () => {
    const { gate } = gateOf({ config: { publish: { ...DEFAULT_CONFIG.publish, topicPending: true } } })
    expect(await gate.evaluateComment(contextOf({ kind: 'comment' }))).toEqual({ decision: 'pass' })
  })

  it('rejects a comment over the member limit rather than diverting it', async () => {
    const on = { enabled: true, windowSeconds: 60, maxEvents: 1, onExceed: 'review' as const }
    const off = { enabled: false, windowSeconds: 60, maxEvents: 1, onExceed: 'reject' as const }
    const { gate } = gateOf({ limits: limitsOf({ comment: { member: on, ip: off } }) })
    await gate.evaluateComment(contextOf({ kind: 'comment' }))
    expect(await gate.evaluateComment(contextOf({ kind: 'comment', now: 1_100 })))
      .toMatchObject({ decision: 'reject' })
  })

  it('does not apply forbidden words to comments, because comments have no review queue', async () => {
    const { gate } = gateOf({ dictionary: [{ type: 'word', word: 'bad' }] })
    expect(await gate.evaluateComment(contextOf({ kind: 'comment', content: 'bad' })))
      .toEqual({ decision: 'pass' })
  })
})

describe('ordering (trust.md §4)', () => {
  it('checks the mailbox threshold before the rate limit, so a throttled member never learns the limit while unverified', async () => {
    const on = { enabled: true, windowSeconds: 60, maxEvents: 1, onExceed: 'reject' as const }
    const off = { enabled: false, windowSeconds: 60, maxEvents: 1, onExceed: 'reject' as const }
    const { gate } = gateOf({
      dictionary: [{ type: 'word', word: 'bad' }],
      limits: limitsOf({ topic: { member: on, ip: off } }),
      config: { publish: { ...DEFAULT_CONFIG.publish, emailVerifiedForTopic: true } },
    })
    // 未验证成员即便同时命中违禁词与频控，也只应看到邮箱门槛的 1004。
    const decision = await gate.evaluatePublish(contextOf({
      principal: principalOf({ emailVerified: false }), content: 'bad',
    }))
    expect(decision).toMatchObject({ decision: 'reject', error: { code: 1004 } })
  })

  it('checks the global review switch before forbidden words', async () => {
    const { gate } = gateOf({
      dictionary: [{ type: 'word', word: 'bad' }],
      config: { publish: { ...DEFAULT_CONFIG.publish, topicPending: true } },
    })
    expect(await gate.evaluatePublish(contextOf({ content: 'bad' })))
      .toMatchObject({ reason: 'GLOBAL_REVIEW' })
  })
})

describe('compileWordList', () => {
  it('reports a malformed pattern instead of throwing', () => {
    const compiled = compileWordList([{ type: 'regex', word: '([' }, { type: 'word', word: 'ok' }])
    expect(compiled.invalid).toEqual(['(['])
    expect(compiled.words).toEqual(['ok'])
  })

  it('lower-cases plain words once so matching is case-insensitive', () => {
    const compiled = compileWordList([{ type: 'word', word: '  SPAM  ' }])
    expect(compiled.words).toEqual(['spam'])
    expect(matchForbidden(compiled, 'SpAm')[0]?.pattern).toBe('spam')
  })

  it('returns no hits for empty text', () => {
    expect(matchForbidden(compileWordList([{ type: 'word', word: 'x' }]), '')).toEqual([])
  })
})

describe('RateLimiter', () => {
  const rule = { enabled: true, windowSeconds: 10, maxEvents: 2, onExceed: 'reject' as const }

  it('does not record when the rule is disabled', () => {
    const limiter = new RateLimiter()
    expect(limiter.record('k', 0, { ...rule, enabled: false })).toBe(false)
    expect(limiter.count('k', 0, rule)).toBe(0)
  })

  it('counts only inside the window', () => {
    const limiter = new RateLimiter()
    limiter.record('k', 0, rule)
    limiter.record('k', 5_000, rule)
    expect(limiter.count('k', 9_999, rule)).toBe(2)
    expect(limiter.count('k', 10_500, rule)).toBe(1)
  })

  it('keeps windows separate per key', () => {
    const limiter = new RateLimiter()
    limiter.record('a', 0, rule)
    expect(limiter.count('b', 0, rule)).toBe(0)
  })
})
