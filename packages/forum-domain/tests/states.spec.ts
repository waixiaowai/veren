/**
 * The state machines are the design's tables. Every test below names the rule
 * it pins: a legal edge lands where states.md says, an illegal edge is refused
 * with the exact code the design prescribes, and a refusal never creates a
 * state the machine does not have.
 *
 * 状态机就是设计的表。每个用例点名它钉住的规则：合法边落到 states.md 指定的状态，非法边以
 * 设计规定的确切码被拒，且拒绝绝不产生状态机里不存在的状态。
 */

import { describe, expect, it } from 'vitest'
import {
  canReachReport, CONTENT_TRANSITIONS, ForumError, isExpired, isPublicContent,
  QUESTION_TRANSITIONS, resolveContentTransition, resolveQuestionTransition,
} from '../src/index.ts'

describe('content transitions', () => {
  it('publishes straight to published when no review rule hits', () => {
    expect(resolveContentTransition(null, 'publish', 'author')).toBe('published')
  })

  it('publishes into pendingReview when a review rule hits', () => {
    // 同一条 publish 边可以落到待审核：由准入判定选择目标，而不是改状态。
    const pending = CONTENT_TRANSITIONS.filter(
      item => item.from === null && item.action === 'publish' && item.to === 'pendingReview',
    )
    expect(pending).toHaveLength(1)
  })

  it('lets an admin approve pending content and only an admin', () => {
    expect(resolveContentTransition('pendingReview', 'approve', 'admin')).toBe('published')
    expect(() => resolveContentTransition('pendingReview', 'approve', 'author')).toThrow(ForumError)
  })

  it('refuses an author trying to edit pending content to bypass review', () => {
    // 断言的是**行为**（拒绝），不是措辞：permissions.md §4 要求拒绝不泄露目标状态，因此信息里不该出现状态名。
    // This asserts the behaviour (a refusal), not the wording: permissions.md §4 requires a
    // refusal not to leak the target's state, so no status name may appear in it.
    expect(() => resolveContentTransition('pendingReview', 'edit', 'author')).toThrow(ForumError)
  })

  it('keeps the internal status out of the refusal, which is what makes it safe to show', () => {
    const message = (() => {
      try {
        resolveContentTransition('pendingReview', 'edit', 'author')
        return ''
      } catch (error: unknown) {
        return String((error as { message?: unknown }).message)
      }
    })()
    expect(message).not.toMatch(/pendingReview|published|deleted/u)
  })

  it('lets the author delete their own published content', () => {
    expect(resolveContentTransition('published', 'delete', 'author')).toBe('deleted')
  })

  it('never lets an author restore deleted content', () => {
    expect(() => resolveContentTransition('deleted', 'restore', 'author')).toThrow(ForumError)
    expect(resolveContentTransition('deleted', 'restore', 'admin')).toBe('published')
  })

  it('reports noPermission, not the generic code, when the edge exists but the actor may not take it', () => {
    try {
      resolveContentTransition('deleted', 'restore', 'member')
      expect.unreachable('restore by a plain member must be refused')
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(ForumError)
      expect((error as ForumError).code).toBe(2)
    }
  })

  it('exposes only published content on the public surface', () => {
    expect(isPublicContent('published')).toBe(true)
    expect(isPublicContent('pendingReview')).toBe(false)
    expect(isPublicContent('deleted')).toBe(false)
  })
})

describe('question transitions', () => {
  it('pays the bounty when an answer is accepted', () => {
    const edge = resolveQuestionTransition('unsolved', 'accept', 'author')
    expect(edge.to).toBe('solved')
    expect(edge.paysBounty).toBe(true)
    expect(edge.reversesBounty).toBe(false)
  })

  it('reverses the bounty when acceptance is revoked', () => {
    const edge = resolveQuestionTransition('solved', 'revoke', 'author')
    expect(edge.to).toBe('unsolved')
    expect(edge.reversesBounty).toBe(true)
  })

  it('moves points when an accepted answer is replaced', () => {
    const edge = resolveQuestionTransition('solved', 'accept', 'author')
    expect(edge.reversesBounty).toBe(true)
    expect(edge.paysBounty).toBe(true)
  })

  it('never moves points on a forced administrative change', () => {
    const solve = resolveQuestionTransition('unsolved', 'forceSolve', 'admin')
    const unsolve = resolveQuestionTransition('solved', 'forceUnsolve', 'admin')
    for (const edge of [solve, unsolve]) {
      expect(edge.paysBounty).toBe(false)
      expect(edge.reversesBounty).toBe(false)
    }
  })

  it('refuses a plain member forcing a change', () => {
    expect(() => resolveQuestionTransition('unsolved', 'forceSolve', 'member')).toThrow(ForumError)
  })

  it('declares exactly five edges', () => {
    expect(QUESTION_TRANSITIONS).toHaveLength(5)
  })
})

describe('report transitions', () => {
  it('allows correcting a verdict in both directions', () => {
    expect(canReachReport('pending', 'confirmed')).toBe(true)
    expect(canReachReport('pending', 'rejected')).toBe(true)
    expect(canReachReport('confirmed', 'rejected')).toBe(true)
    expect(canReachReport('rejected', 'confirmed')).toBe(true)
  })

  it('treats a no-op as reachable', () => {
    expect(canReachReport('pending', 'pending')).toBe(true)
    expect(canReachReport('confirmed', 'confirmed')).toBe(true)
  })

  it('has no way back to pending', () => {
    expect(canReachReport('confirmed', 'pending')).toBe(false)
    expect(canReachReport('rejected', 'pending')).toBe(false)
  })
})

describe('derived expiry', () => {
  it('never expires when the deadline is zero', () => {
    expect(isExpired(0, 1_700_000_000_000)).toBe(false)
  })

  it('expires at and after the deadline', () => {
    expect(isExpired(1_000, 999)).toBe(false)
    expect(isExpired(1_000, 1_000)).toBe(true)
    expect(isExpired(1_000, 1_001)).toBe(true)
  })
})
