/**
 * 本地时间词汇的锁：相对说法、datetime-local 往返、快捷时刻都必须是纯函数。
 * Locks for the local-time vocabulary: the relative wording, the `datetime-local`
 * round trip, and the quick moments are all pure functions.
 * @module @veren/postiz-ui/tests/time-local.spec
 */
import { describe, expect, it } from 'vitest'
import {
  formatLocalMoment, formatRelativeMoment, formatUtcClock, localClockOf, localDayOf,
  localInputOf, localZoneName, quickMomentsOf, utcOfLocalInput,
} from '../src/client/time-local.ts'

/** 本地某个时刻的 ISO（用本地构造，因此断言与时区无关）/ the ISO of one local moment (built locally, so the assertions are zone-independent) */
function isoOfLocal(year: number, month: number, day: number, hour: number, minute: number): string {
  return new Date(year, month - 1, day, hour, minute, 0, 0).toISOString()
}

describe('local readings', () => {
  it('reads a moment in the reader time zone and keeps UTC as the second line', () => {
    const iso = isoOfLocal(2026, 11, 6, 18, 42)
    expect(formatLocalMoment(iso)).toBe('2026-11-06 18:42')
    expect(localClockOf(iso)).toBe('18:42')
    expect(localDayOf(iso)).toBe('2026-11-06')
    expect(formatUtcClock(iso)).toMatch(/^UTC \d{2}:\d{2}$/)
  })

  it('says today, tomorrow, yesterday and the weekday for the near future', () => {
    /** 用一个固定"现在"（本地 2026-11-06 12:00），断言与时区无关 */
    const nowMs = new Date(2026, 10, 6, 12, 0, 0, 0).getTime()
    expect(formatRelativeMoment(isoOfLocal(2026, 11, 6, 18, 42), nowMs)).toBe('今天 18:42')
    expect(formatRelativeMoment(isoOfLocal(2026, 11, 7, 9, 0), nowMs)).toBe('明天 09:00')
    expect(formatRelativeMoment(isoOfLocal(2026, 11, 5, 9, 0), nowMs)).toBe('昨天 09:00')
    expect(formatRelativeMoment(isoOfLocal(2026, 11, 9, 9, 0), nowMs)).toBe('周一 09:00')
    expect(formatRelativeMoment(isoOfLocal(2026, 11, 20, 9, 0), nowMs)).toBe('2026-11-20 09:00')
  })

  it('answers the input unchanged when it does not parse', () => {
    expect(formatLocalMoment('nonsense')).toBe('nonsense')
    expect(formatRelativeMoment('nonsense', Date.now())).toBe('nonsense')
  })
})

describe('the datetime-local round trip', () => {
  it('formats a UTC instant for the input and parses it back to the same minute', () => {
    const iso = isoOfLocal(2026, 11, 6, 18, 42)
    const input = localInputOf(iso)
    expect(input).toBe('2026-11-06T18:42')
    expect(utcOfLocalInput(input)).toBe(`${iso.slice(0, 19)}Z`)
  })

  it('rejects an unreadable value instead of guessing', () => {
    expect(utcOfLocalInput('2026/11/06 18:42')).toBeUndefined()
    expect(utcOfLocalInput('')).toBeUndefined()
  })
})

describe('the quick moments', () => {
  it('offers one hour out and local nine-o-clock mornings', () => {
    const nowMs = new Date(2026, 10, 6, 12, 0, 0, 0).getTime()
    const moments = quickMomentsOf(nowMs)
    expect(moments.map((moment) => moment.kind)).toEqual(['inOneHour', 'tomorrowNine', 'nextMondayNine'])
    const localHour = (iso: string): number => new Date(iso).getHours()
    expect(localHour(moments[0]?.iso ?? '')).toBe(13)
    expect(localHour(moments[1]?.iso ?? '')).toBe(9)
    expect(localHour(moments[2]?.iso ?? '')).toBe(9)
    expect(new Date(moments[2]?.iso ?? '').getDay()).toBe(1)
  })
})

describe('the zone name', () => {
  it('is either empty or a real IANA name (never a crash)', () => {
    const name = localZoneName()
    expect(name === '' || name.includes('/')).toBe(true)
  })
})
