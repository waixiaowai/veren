/**
 * 分组与"在这天新建"的纯函数锁。
 * Locks for the list grouping and for "create on this day".
 * @module @veren/postiz-ui/tests/list-groups.spec
 */
import { describe, expect, it } from 'vitest'
import { listGroupsOf } from '../src/client/list-groups.ts'
import { morningOfLocalDay } from '../src/client/time-local.ts'
import type { CalendarRow } from '../src/client/types.ts'

/** 本地时刻 → ISO / a local moment to ISO */
function isoOfLocal(year: number, month: number, day: number, hour: number, minute: number): string {
  return new Date(year, month - 1, day, hour, minute, 0, 0).toISOString()
}

/** 一行 / one row */
function rowOf(id: string, publishAtUtc: string): CalendarRow {
  return {
    id, groupId: 'g-' + id, channelId: 'c-1', provider: 'mock', state: 'QUEUE',
    publishAtUtc, content: 'x', inFlight: false,
  }
}

describe('the list groups', () => {
  const nowMs = new Date(2026, 10, 6, 12, 0, 0, 0).getTime()

  it('splits today, the coming week and earlier, keeping order and start indices', () => {
    const rows = [
      rowOf('a', isoOfLocal(2026, 11, 3, 9, 0)),
      rowOf('b', isoOfLocal(2026, 11, 6, 9, 0)),
      rowOf('c', isoOfLocal(2026, 11, 6, 18, 0)),
      rowOf('d', isoOfLocal(2026, 11, 9, 9, 0)),
    ]
    const groups = listGroupsOf(rows, nowMs)
    expect(groups.map((group) => group.key)).toEqual(['earlier', 'today', 'thisWeek'])
    expect(groups.map((group) => group.startIndex)).toEqual([0, 1, 3])
    expect(groups[1]?.rows.map((row) => row.id)).toEqual(['b', 'c'])
  })

  it('leaves out empty groups and follows the rows order', () => {
    const groups = listGroupsOf([rowOf('only', isoOfLocal(2026, 12, 20, 9, 0))], nowMs)
    expect(groups.map((group) => group.key)).toEqual(['earlier'])
    expect(groups[0]?.rows).toHaveLength(1)
    expect(listGroupsOf([], nowMs)).toEqual([])
  })
})

describe('morningOfLocalDay', () => {
  it('answers 09:00 local on that day, as a UTC instant', () => {
    const iso = morningOfLocalDay('2026-11-09')
    expect(new Date(iso).getHours()).toBe(9)
    expect(new Date(iso).getMinutes()).toBe(0)
    expect(new Date(iso).getDate()).toBe(9)
    expect(iso.endsWith('Z')).toBe(true)
  })

  it('answers the input unchanged when it is not a local date', () => {
    expect(morningOfLocalDay('2026/11/09')).toBe('2026/11/09')
  })
})
