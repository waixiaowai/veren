/**
 * The moment format, the moment parser, and the posting-time reading.
 *
 * Every moment in this application is UTC, so the panel formats and edits it in UTC.
 * These specs pin that: a value read off a row and the value the reschedule field
 * starts at name the same instant, and a moment the gateway would refuse does not
 * pass the parser.
 *
 * 时刻格式、时刻解析器与发布时段读数。
 *
 * 本应用里每个时刻都是 UTC，因此面板按 UTC 格式化与编辑。这些测试钉住这一点：从行上读到的值与改期字段
 * 预填的值指向同一个瞬时；网关会拒绝的时刻无法通过解析器。
 */

import { describe, expect, it } from 'vitest'
import { defaultMoment, formatMoment, formatPostingTime, isMomentInput, momentInputOf } from '../src/client/time.ts'

describe('formatMoment / 时刻格式化', () => {
  it('reads an instant in UTC', () => {
    expect(formatMoment('2026-11-07T08:30:00.000Z')).toBe('2026-11-07 08:30 UTC')
  })

  it('keeps the input when it does not parse', () => {
    expect(formatMoment('not a moment')).toBe('not a moment')
  })
})

describe('momentInputOf / 编辑形态', () => {
  it('drops milliseconds and keeps the Z', () => {
    expect(momentInputOf('2026-11-07T08:30:00.000Z')).toBe('2026-11-07T08:30:00Z')
  })

  it('keeps the input when it does not parse', () => {
    expect(momentInputOf('nope')).toBe('nope')
  })
})

describe('isMomentInput / 时刻校验', () => {
  it('accepts the gateway form', () => {
    expect(isMomentInput('2026-11-07T08:30:00Z')).toBe(true)
  })

  it('refuses an offset, a space, and a missing second', () => {
    expect(isMomentInput('2026-11-07T08:30:00+08:00')).toBe(false)
    expect(isMomentInput('2026-11-07 08:30:00Z')).toBe(false)
    expect(isMomentInput('2026-11-07T08:30Z')).toBe(false)
  })

  it('refuses a calendar date that does not exist', () => {
    expect(isMomentInput('2026-13-01T00:00:00Z')).toBe(false)
  })
})

describe('defaultMoment / 默认时刻', () => {
  it('starts one hour ahead, to the minute', () => {
    expect(defaultMoment(Date.UTC(2026, 10, 7, 7, 0, 0))).toBe('2026-11-07T08:00:00Z')
  })
})

describe('formatPostingTime / 发布时段', () => {
  it('reads minutes after midnight as a wall clock', () => {
    expect(formatPostingTime(510)).toBe('08:30')
    expect(formatPostingTime(0)).toBe('00:00')
  })
})
