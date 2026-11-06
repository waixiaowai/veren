/**
 * Relative time: the list's wording, and the line between "relative" and "date".
 *
 * ui.md §6 asks lists to read relatively and everything else absolutely, and English
 * needs a singular key at exactly one. Both are structural facts, so both are pinned.
 *
 * 相对时间：列表的措辞，以及「相对」与「日期」的分界。
 *
 * ui.md §6 要求列表读相对、其他读绝对，而英文在恰好为一时需要单数键。两者都是结构事实，因此都钉住。
 */

import { describe, expect, it } from 'vitest'
import { relativeTimeLabel, relativeTimeOf, TIME_FALLBACK } from '../src/client/time.ts'

/** A fixed reference instant, so the assertions never depend on the wall clock. 固定参照时刻，使断言不依赖墙上时钟。 */
const NOW = Date.UTC(2026, 10, 6, 1, 0, 0)

describe('relativeTimeOf', () => {
  it('reads anything under a minute as just now', () => {
    expect(relativeTimeOf(NOW, NOW)).toEqual({ unit: 'justNow' })
    expect(relativeTimeOf(NOW - 59_000, NOW)).toEqual({ unit: 'justNow' })
  })

  it('reads a future timestamp as just now rather than a negative number', () => {
    // 时钟漂移或服务端时区错会让时间戳落在未来；列表里出现「-3 分钟前」没有意义。
    // Clock drift or a server in another timezone puts a timestamp in the future; a list
    // that says "-3 minutes ago" is telling the reader nothing.
    expect(relativeTimeOf(NOW + 60_000, NOW)).toEqual({ unit: 'justNow' })
  })

  it('counts minutes, hours and days below the one-week line', () => {
    expect(relativeTimeOf(NOW - 5 * 60_000, NOW)).toEqual({ unit: 'minute', value: 5 })
    expect(relativeTimeOf(NOW - 90 * 60_000, NOW)).toEqual({ unit: 'hour', value: 1 })
    expect(relativeTimeOf(NOW - 26 * 3_600_000, NOW)).toEqual({ unit: 'day', value: 1 })
    expect(relativeTimeOf(NOW - 6 * 24 * 3_600_000, NOW)).toEqual({ unit: 'day', value: 6 })
  })

  it('switches to a plain date at the one-week line', () => {
    const older = relativeTimeOf(NOW - 8 * 24 * 3_600_000, NOW)
    expect(older.unit).toBe('date')
    expect(older.unit === 'date' ? older.text : '').toMatch(/^\d{4}-\d{2}-\d{2}$/u)
  })
})

describe('relativeTimeLabel', () => {
  it('uses the singular key at exactly one and the plural key above it', () => {
    const singular = relativeTimeLabel({ unit: 'minute', value: 1 }, key => `[${key}]`)
    const plural = relativeTimeLabel({ unit: 'minute', value: 2 }, key => `[${key}]`)
    expect(singular).toBe('1 [minuteAgo]')
    expect(plural).toBe('2 [minutesAgo]')
  })

  it('has a fallback for every key it can ask for, so no row shows an empty time slot', () => {
    for (const unit of ['justNow', 'minuteAgo', 'minutesAgo', 'hourAgo', 'hoursAgo', 'dayAgo', 'daysAgo'] as const) {
      expect(TIME_FALLBACK[unit]).not.toBe('')
    }
  })
})
