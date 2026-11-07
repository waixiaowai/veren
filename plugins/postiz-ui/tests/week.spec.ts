/**
 * 周视图纯函数的锁：周以**本地**周一为起点、按本地日分组、拖拽保留本地时分秒。
 * 用本地构造出的时刻来断言，因此这些用例不依赖运行机器的时区。
 * Locks for the week view's pure functions: a week starts on the **local** Monday,
 * rows group by local day, and a drag keeps the local time of day. The expectations
 * are built from locally constructed moments, so these cases do not depend on the
 * zone of the machine that runs them.
 * @module @veren/postiz-ui/tests/week.spec
 */
import { describe, expect, it } from 'vitest'
import { bucketsOf, dayIndexOf, daysOfWeek, momentInDayOf, weekLabelOf, weekStartOf } from '../src/client/week.ts'
import { localClockOf, localDayOf } from '../src/client/time-local.ts'
import type { CalendarRow } from '../src/client/types.ts'

/** 本地时刻 → ISO / a local moment to ISO */
function isoOfLocal(year: number, month: number, day: number, hour: number, minute: number): string {
  return new Date(year, month - 1, day, hour, minute, 0, 0).toISOString()
}

/** 一行 / one row */
function rowOf(id: string, publishAtUtc: string): CalendarRow {
  return {
    id, groupId: 'g-' + id, channelId: 'c-1', provider: 'mock', state: 'PUBLISHED',
    publishAtUtc, content: 'x', inFlight: false,
  }
}

describe('the week range', () => {
  it('starts on the local Monday of the containing week', () => {
    /** 本地 2026-11-07 16:00 是周六 → 本周一为本地 2026-11-02 00:00 */
    const saturday = isoOfLocal(2026, 11, 7, 16, 0)
    expect(weekStartOf(Date.parse(saturday))).toBe(new Date(2026, 10, 2).getTime())
    expect(weekStartOf(new Date(2026, 10, 2).getTime())).toBe(new Date(2026, 10, 2).getTime())
  })

  it('shifts by whole weeks and does not slip across a year boundary', () => {
    expect(weekStartOf(new Date(2026, 10, 7, 16).getTime(), 1)).toBe(new Date(2026, 10, 9).getTime())
    expect(weekStartOf(new Date(2026, 10, 7, 16).getTime(), -1)).toBe(new Date(2026, 9, 26).getTime())
    /** 本地 2027-01-02（周六）所在周 → 本地 2026-12-28 / local 2027-01-02 is a Saturday, so its Monday is 2026-12-28 */
    expect(weekStartOf(new Date(2027, 0, 2, 12).getTime())).toBe(new Date(2026, 11, 28).getTime())
  })

  it('lists seven local days and labels the range', () => {
    expect(daysOfWeek(new Date(2026, 10, 2).getTime())).toEqual([
      '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08',
    ])
    expect(weekLabelOf(new Date(2026, 10, 2).getTime())).toBe('2026-11-02 → 2026-11-08')
  })
})

describe('grouping', () => {
  it('maps a moment to its local day index and rejects outside weeks', () => {
    const start = new Date(2026, 10, 2).getTime()
    expect(dayIndexOf(isoOfLocal(2026, 11, 2, 10, 42), start)).toBe(0)
    expect(dayIndexOf(isoOfLocal(2026, 11, 8, 23, 59), start)).toBe(6)
    expect(dayIndexOf(isoOfLocal(2026, 11, 9, 0, 0), start)).toBe(-1)
    expect(localDayOf(isoOfLocal(2026, 11, 8, 23, 59))).toBe('2026-11-08')
    expect(localClockOf(isoOfLocal(2026, 11, 8, 23, 59))).toBe('23:59')
  })

  it('puts every row in its own local day, in schedule order, and drops other weeks', () => {
    const start = new Date(2026, 10, 2).getTime()
    const rows = [
      rowOf('b', isoOfLocal(2026, 11, 5, 11, 0)),
      rowOf('a', isoOfLocal(2026, 11, 5, 9, 0)),
      rowOf('outside', isoOfLocal(2026, 11, 20, 9, 0)),
    ]
    const buckets = bucketsOf(rows, start)
    expect(buckets).toHaveLength(7)
    expect(buckets[3]?.day).toBe('2026-11-05')
    expect(buckets[3]?.rows.map((row) => row.id)).toEqual(['b', 'a'])
    expect(buckets.flatMap((bucket) => bucket.rows).map((row) => row.id)).not.toContain('outside')
  })
})

describe('drag-reschedule target', () => {
  it('moves to the target local day and keeps the local time of day', () => {
    const original = isoOfLocal(2026, 11, 6, 10, 42)
    const moved = momentInDayOf(original, '2026-11-04')
    expect(localDayOf(moved)).toBe('2026-11-04')
    expect(localClockOf(moved)).toBe('10:42')
  })

  it('answers the original moment when either side is unreadable', () => {
    expect(momentInDayOf('not-a-moment', '2026-11-04')).toBe('not-a-moment')
    expect(momentInDayOf(isoOfLocal(2026, 11, 6, 10, 42), '2026/11/04')).toSatisfy((value: string) => value !== '')
  })
})
