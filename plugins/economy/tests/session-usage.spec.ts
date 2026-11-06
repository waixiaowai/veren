/**
 * The usage bridge's storage rules: a binding is what makes a session attributable,
 * cumulative samples become increments, an unbound session is never charged to a
 * guessed person, and a replayed or cleared session is rebased instead of
 * producing a negative cost.
 *
 * 用量桥的存储规则：绑定才让会话可归属；累计样本变成增量；未绑定的会话绝不记到猜测的人头上；重放或清空的
 * 会话以当前样本为新基线，而不是产生负成本。
 */

import { describe, expect, it } from 'vitest'
import { usageFromHost } from '@veren/economy-domain'
import { attributeSessionUsage, tokenUsageOf } from '../src/session-bridge.ts'
import { boot, party } from './support/harness.ts'

describe('projection guard', () => {
  it('accepts the four-bucket projection and refuses anything else', () => {
    expect(tokenUsageOf({ uncachedInputTokens: 10, outputTokens: 5, cacheReadTokens: 2, cacheWriteTokens: 1 }))
      .toEqual({ uncachedInputTokens: 10, outputTokens: 5, cacheReadTokens: 2, cacheWriteTokens: 1 })
    expect(tokenUsageOf(undefined)).toBeUndefined()
    expect(tokenUsageOf({ outputTokens: 5 })).toBeUndefined()
    expect(tokenUsageOf({ uncachedInputTokens: '10', outputTokens: 5, cacheReadTokens: 2, cacheWriteTokens: 1 })).toBeUndefined()
  })

  it('attributes a committed response only for a bound session', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      await harness.economy.patron.bindSession({
        sessionId: 'bridge-session', personId: alice.personId, controllerId: alice.controllerId,
      })
      const projection = { uncachedInputTokens: 100, outputTokens: 40, cacheReadTokens: 10, cacheWriteTokens: 5 }
      expect(await attributeSessionUsage(harness.economy.runtime, 'bridge-session', projection)).toBe(true)
      expect(await attributeSessionUsage(harness.economy.runtime, 'bridge-session', projection)).toBe(false)
      expect(await attributeSessionUsage(harness.economy.runtime, 'unbound-session', projection)).toBe(false)
      const rows = await harness.runtime.repos.usage.find()
      expect(rows).toHaveLength(1)
      expect(rows[0]?.owner_id).toBe(alice.personId)
      expect(rows[0]?.output_tokens).toBe(40)
    } finally {
      await harness.dispose()
    }
  })
})

describe('session binding', () => {
  it('binds idempotently and keeps the last counted sample on update', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      const first = await harness.economy.patron.bindSession({
        sessionId: 'session-1', personId: alice.personId, controllerId: alice.controllerId,
      })
      expect(first.last_output).toBe(0)
      const again = await harness.economy.patron.bindSession({
        sessionId: 'session-1', personId: alice.personId, controllerId: alice.controllerId,
      })
      expect(again.create_time).toBe(first.create_time)
      expect(await harness.runtime.repos.sessionBindings.find()).toHaveLength(1)
      expect((await harness.economy.patron.sessionBinding({ sessionId: 'session-1' }))?.person_id).toBe(alice.personId)
    } finally {
      await harness.dispose()
    }
  })

  it('records nothing for an unbound session', async () => {
    const harness = await boot()
    try {
      const recorded = await harness.economy.patron.recordSessionUsage({
        sessionId: 'unbound', cumulative: usageFromHost({ uncachedInputTokens: 10, outputTokens: 5 }), reported: true,
      })
      expect(recorded).toBeUndefined()
      expect(await harness.runtime.repos.usage.find()).toHaveLength(0)
    } finally {
      await harness.dispose()
    }
  })
})

describe('usage increments', () => {
  it('turns cumulative samples into increments and skips a repeated sample', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      await harness.economy.patron.bindSession({
        sessionId: 'session-2', personId: alice.personId, controllerId: alice.controllerId,
      })
      await harness.economy.patron.recordSessionUsage({
        sessionId: 'session-2', reported: true,
        cumulative: usageFromHost({ uncachedInputTokens: 60, outputTokens: 30, cacheReadTokens: 10, cacheWriteTokens: 5 }),
      })
      await harness.economy.patron.recordSessionUsage({
        sessionId: 'session-2', reported: true,
        cumulative: usageFromHost({
          uncachedInputTokens: 90, outputTokens: 45, cacheReadTokens: 15, cacheWriteTokens: 5,
        }),
      })
      expect(await harness.economy.patron.recordSessionUsage({
        sessionId: 'session-2', reported: true,
        cumulative: usageFromHost({
          uncachedInputTokens: 90, outputTokens: 45, cacheReadTokens: 15, cacheWriteTokens: 5,
        }),
      })).toBeUndefined()
      const rows = await harness.runtime.repos.usage.find()
      expect(rows).toHaveLength(2)
      expect(rows.map(row => [row.uncached_input_tokens, row.output_tokens])).toEqual([[60, 30], [30, 15]])
      expect(rows.every(row => row.reported)).toBe(true)
      expect(rows.every(row => row.owner_id === alice.personId)).toBe(true)
    } finally {
      await harness.dispose()
    }
  })

  it('marks an unreported sample as unknown instead of free', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      await harness.economy.patron.bindSession({
        sessionId: 'session-3', personId: alice.personId, controllerId: alice.controllerId,
      })
      const row = await harness.economy.patron.recordSessionUsage({
        sessionId: 'session-3', cumulative: usageFromHost({}), reported: false,
      })
      expect(row?.reported).toBe(false)
      expect(row?.output_tokens).toBe(0)
      const budget = await harness.economy.patron.budget({
        personId: alice.personId, controllerId: alice.controllerId, since: 0,
      })
      expect(budget.usage.reported).toBe(false)
    } finally {
      await harness.dispose()
    }
  })

  it('rebases a session whose cumulative sample went backwards', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      await harness.economy.patron.bindSession({
        sessionId: 'session-4', personId: alice.personId, controllerId: alice.controllerId,
      })
      await harness.economy.patron.recordSessionUsage({
        sessionId: 'session-4', reported: true, cumulative: usageFromHost({ uncachedInputTokens: 200, outputTokens: 100 }),
      })
      const rebased = await harness.economy.patron.recordSessionUsage({
        sessionId: 'session-4', reported: true, cumulative: usageFromHost({ uncachedInputTokens: 10, outputTokens: 5 }),
      })
      expect(rebased?.reported).toBe(false)
      const next = await harness.economy.patron.recordSessionUsage({
        sessionId: 'session-4', reported: true, cumulative: usageFromHost({ uncachedInputTokens: 30, outputTokens: 15 }),
      })
      expect(next?.uncached_input_tokens).toBe(20)
      const binding = await harness.economy.patron.sessionBinding({ sessionId: 'session-4' })
      expect(binding?.last_uncached_input).toBe(30)
    } finally {
      await harness.dispose()
    }
  })
})
