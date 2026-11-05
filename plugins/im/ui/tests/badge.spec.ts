/**
 * The IM sidebar badge's derivations: the unread total across rooms, the digit
 * cap, and the copy both dictionaries must carry.
 *
 * IM 侧栏角标的派生逻辑：跨房间未读合计、数字封顶，以及两份词典都必须带的文案。
 */

import { describe, expect, it } from 'vitest'
import { badgeCountText, totalUnread } from '../src/client/format.ts'
import { en, zh } from '../src/client/locales.ts'
import type { UnreadCount } from '../src/client/remote.ts'

/** One room's unread count. / 一个房间的未读数。 */
function count(roomId: string, unread: number): UnreadCount {
  return { roomId, unread }
}

describe('totalUnread', () => {
  it('把各房间未读相加 / sums the per-room counts', () => {
    expect(totalUnread([count('a', 2), count('b', 3)])).toBe(5)
  })

  it('没有未读时为零 / reads zero when nothing waits', () => {
    expect(totalUnread([])).toBe(0)
    expect(totalUnread([count('a', 0), count('b', 0)])).toBe(0)
  })
})

describe('badgeCountText', () => {
  it('超过两位封顶，其余原样 / caps past two digits and keeps the rest verbatim', () => {
    expect(badgeCountText(1)).toBe('1')
    expect(badgeCountText(99)).toBe('99')
    expect(badgeCountText(100)).toBe('99+')
  })
})

describe('navUnread copy', () => {
  it('两种语言都带占位符 / both locales carry the placeholder', () => {
    for (const dictionary of [zh, en]) {
      expect(dictionary.navUnread).toContain('{n}')
    }
  })
})
