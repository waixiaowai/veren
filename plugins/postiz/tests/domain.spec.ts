/**
 * 领域纯函数的单元锁：时刻规范化、状态机护栏、时隙建议。
 * Unit locks over the pure domain functions: moment normalization, the
 * state-machine guards, and slot suggestion.
 * @module @veren/postiz/tests/domain.spec
 */
import { describe, expect, it } from 'vitest'
import { normalizeUtcMoment, isAtOrBefore } from '../src/domain/time.ts'
import { assertRescheduleAllowed } from '../src/domain/states.ts'
import { suggestSlot, occupiedSlotKeys } from '../src/scheduling/slots.ts'

describe('normalizeUtcMoment', () => {
  it('keeps utc precision at the minute', () => {
    expect(normalizeUtcMoment('2026-01-02T09:30:21Z')).toBe('2026-01-02T09:30:00.000Z')
  })
  it('converts a zoned moment to utc', () => {
    expect(normalizeUtcMoment('2026-01-02T17:30:00+08:00')).toBe('2026-01-02T09:30:00.000Z')
  })
  it('refuses naive moments and garbage (422 path)', () => {
    expect(() => normalizeUtcMoment('2026-01-02 09:30')).toThrow(/INVALID_TIME_FORMAT/)
    expect(() => normalizeUtcMoment('nope')).toThrow(/INVALID_TIME_FORMAT/)
  })
  it('compares iso moments in time order', () => {
    expect(isAtOrBefore('2026-01-02T09:00:00.000Z', '2026-01-02T09:00:00.000Z')).toBe(true)
    expect(isAtOrBefore('2026-01-02T09:00:00.000Z', '2026-01-02T08:59:00.000Z')).toBe(false)
  })
})

describe('assertRescheduleAllowed', () => {
  it('refuses a published root without republish (ALREADY_PUBLISHED 403)', () => {
    expect(assertRescheduleAllowed('PUBLISHED', false)).toBe('ALREADY_PUBLISHED')
    expect(assertRescheduleAllowed('PUBLISHED', true)).toBeUndefined()
  })
  it('lets queue,error,draft reschedule freely', () => {
    for (const state of ['QUEUE', 'ERROR', 'DRAFT'] as const) {
      expect(assertRescheduleAllowed(state, false)).toBeUndefined()
    }
  })
})

describe('suggestSlot', () => {
  const nowMs = Date.parse('2026-01-02T08:00:00.000Z')

  it('takes the first free configured slot after the from-moment', () => {
    const suggestion = suggestSlot({ postingTimes: [540, 600], takenMomentsUtc: [], fromUtc: '2026-01-02T08:00:00.000Z', nowMs })
    expect(suggestion).toEqual({ publishAtUtc: '2026-01-02T09:00:00.000Z', basis: 'configured' })
  })
  it('advances to the next day when the day is occupied', () => {
    const taken = ['2026-01-02T09:00:00.000Z', '2026-01-02T10:00:00.000Z']
    const suggestion = suggestSlot({ postingTimes: [540, 600], takenMomentsUtc: taken, fromUtc: '2026-01-02T08:00:00.000Z', nowMs })
    expect(suggestion).toEqual({ publishAtUtc: '2026-01-03T09:00:00.000Z', basis: 'configured' })
  })
  it('falls back to the next day start without configured slots', () => {
    const suggestion = suggestSlot({ postingTimes: [], takenMomentsUtc: [], fromUtc: '2026-01-02T08:00:00.000Z', nowMs })
    expect(suggestion.basis).toBe('fallback')
  })
  it('groups occupied keys per utc day and minute', () => {
    const dayStart = Date.parse('2026-01-02T00:00:00.000Z')
    const taken = occupiedSlotKeys(['2026-01-02T09:30:00.000Z'])
    expect(taken.has(`${dayStart}#570`)).toBe(true)
  })
})
