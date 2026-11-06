/**
 * The derivations the page draws from one read.
 *
 * Schedule order is the page's whole ordering rule, and the previews and names are
 * what a row shows before it is opened. These are pure functions, so the rules are
 * pinned here instead of by looking at a rendered row.
 *
 * 页面从一次读取派生出的东西。
 *
 * 排期顺序是页面唯一的排序规则，预览与名称是一行在被打开前展示的内容。它们是纯函数，因此规则在这里钉住，
 * 而不是靠看一行渲染结果。
 */

import { describe, expect, it } from 'vitest'
import { channelNameOf, hasRows, previewOf, rowOf, rowsInScheduleOrder } from '../src/client/derive.ts'
import type { CalendarRow, ChannelView } from '../src/client/types.ts'

/**
 * Build one calendar row.
 * @param id - the row id.
 * @param publishAtUtc - the moment it sits at.
 * @param content - its body.
 * @returns the row.
 */
function row(id: string, publishAtUtc: string, content = 'body'): CalendarRow {
  return {
    id, groupId: `group-${id}`, channelId: 'channel-1', provider: 'mock', state: 'QUEUE',
    publishAtUtc, content, inFlight: false,
  }
}

/** One channel, for the name lookup. 一个渠道，用于名称查找。 */
const CHANNELS: readonly ChannelView[] = [
  { id: 'channel-1', provider: 'mock', name: '主号', state: 'ACTIVE', postingTimes: [510] },
]

describe('rowsInScheduleOrder / 排期顺序', () => {
  it('orders by moment ascending without touching the input', () => {
    const input = [row('b', '2026-11-08T00:00:00Z'), row('a', '2026-11-07T00:00:00Z')]
    expect(rowsInScheduleOrder(input).map(entry => entry.id)).toEqual(['a', 'b'])
    expect(input.map(entry => entry.id)).toEqual(['b', 'a'])
  })
})

describe('channelNameOf / 渠道名', () => {
  it('uses the channel name when the read carried it', () => {
    expect(channelNameOf(CHANNELS, 'channel-1')).toBe('主号')
  })

  it('falls back to the id rather than showing nothing', () => {
    expect(channelNameOf(CHANNELS, 'channel-9')).toBe('channel-9')
  })
})

describe('previewOf / 正文预览', () => {
  it('collapses whitespace', () => {
    expect(previewOf('  a\n\n b  ')).toBe('a b')
  })

  it('truncates to the preview length with an ellipsis', () => {
    const preview = previewOf('x'.repeat(120))
    expect(preview.endsWith('…')).toBe(true)
    expect(preview.length).toBe(81)
  })
})

describe('hasRows / 空态判据', () => {
  it('is false before the first read and for a read with no rows', () => {
    expect(hasRows(undefined)).toBe(false)
    expect(hasRows({ rows: [], channels: [], quota: { plan: 'free', limit: 1, used: 0 } })).toBe(false)
  })

  it('is true once a read carries a row', () => {
    expect(hasRows({ rows: [row('a', '2026-11-07T00:00:00Z')], channels: [], quota: { plan: 'free', limit: 1, used: 1 } })).toBe(true)
  })
})

describe('rowOf / 选中行', () => {
  it('finds the selected row', () => {
    const view = { rows: [row('a', '2026-11-07T00:00:00Z')], channels: [], quota: { plan: 'free', limit: 1, used: 1 } }
    expect(rowOf(view, 'a')?.id).toBe('a')
  })

  it('returns nothing for a stale selection', () => {
    const view = { rows: [row('a', '2026-11-07T00:00:00Z')], channels: [], quota: { plan: 'free', limit: 1, used: 1 } }
    expect(rowOf(view, 'gone')).toBeUndefined()
    expect(rowOf(view, undefined)).toBeUndefined()
    expect(rowOf(undefined, 'a')).toBeUndefined()
  })
})
