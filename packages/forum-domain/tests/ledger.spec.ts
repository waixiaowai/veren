/**
 * Period keys and the points guard. Both are shared arithmetic: growth records
 * progress under a period key, engage records check-ins under a day name, and
 * media/growth move points. Getting either wrong corrupts ledgers, so both are
 * pinned here.
 *
 * 周期键与积分守卫。两者都是共用算术：成长按周期键记录进度，互动按日名记录签到，媒体与成长
 * 移动积分。任一算错都会弄坏账目，因此都在这里钉住。
 */

import { describe, expect, it } from 'vitest'
import { applyScoreDelta, dayNameOf, ForumError, periodKeyOf } from '../src/index.ts'

describe('periodKeyOf', () => {
  it('uses 0 for lifetime tasks', () => {
    expect(periodKeyOf('lifetime', Date.UTC(2026, 10, 6))).toBe('0')
  })

  it('uses yyyyMMdd for daily tasks', () => {
    expect(periodKeyOf('daily', Date.UTC(2026, 10, 6))).toBe('20261106')
    expect(periodKeyOf('daily', Date.UTC(2026, 0, 1))).toBe('20260101')
  })

  it('uses yyyyMM for monthly tasks', () => {
    expect(periodKeyOf('monthly', Date.UTC(2026, 10, 6))).toBe('202611')
  })

  it('uses yyyy for yearly tasks', () => {
    expect(periodKeyOf('yearly', Date.UTC(2026, 10, 6))).toBe('2026')
  })

  it('uses the ISO year-week for weekly tasks', () => {
    // 2026-01-01 是周四，属 ISO 第 1 周；2026-11-06 是周五，属第 45 周。
    expect(periodKeyOf('weekly', Date.UTC(2026, 0, 1))).toBe('202601')
    expect(periodKeyOf('weekly', Date.UTC(2026, 10, 6))).toBe('202645')
  })

  it('keeps the ISO week of dates that belong to the previous year', () => {
    // 2027-01-01 是周五，ISO 上属 2026 年第 53 周的后半段，第 1 周属于 2026-12-28 起。
    expect(periodKeyOf('weekly', Date.UTC(2026, 11, 31))).toBe('202653')
  })
})

describe('dayNameOf', () => {
  it('matches the daily period key', () => {
    const at = Date.UTC(2026, 10, 6, 23, 59)
    expect(dayNameOf(at)).toBe(periodKeyOf('daily', at))
  })
})

describe('applyScoreDelta', () => {
  it('adds and subtracts while staying solvent', () => {
    expect(applyScoreDelta(100, -30)).toBe(70)
    expect(applyScoreDelta(100, 50)).toBe(150)
    expect(applyScoreDelta(0, 0)).toBe(0)
  })

  it('allows spending down to exactly zero', () => {
    expect(applyScoreDelta(50, -50)).toBe(0)
  })

  it('refuses a movement that would go negative', () => {
    expect(() => applyScoreDelta(10, -11)).toThrow(ForumError)
    expect(() => applyScoreDelta(0, -1)).toThrow(/积分不足/)
  })
})
