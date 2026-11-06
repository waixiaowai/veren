/**
 * Geometry and storage contract of the conversations workspace panes.
 *
 * The component tests wait for a browser; these numbers do not, so the widths,
 * the chat-area floor, and the storage fallback are pinned here.
 *
 * 会话工作区窗格的几何与存储契约。
 *
 * 组件测试要等浏览器，这些数字不等，所以宽度、聊天区下限与存储回落都钉在这里。
 */

import { describe, expect, it } from 'vitest'
import {
  CHAT_MIN,
  clampWidths,
  fitToBox,
  limitByChat,
  RAIL_AUTO_FOLD_BELOW,
  RAIL_DEFAULT,
  RAIL_MAX,
  RAIL_MIN,
  railWidthAt,
  readPaneWidths,
  sameWidths,
  SIDE_DEFAULT,
  SIDE_MAX,
  SIDE_MIN,
  STACK_BELOW,
  sideWidthAt,
  writePaneWidths,
} from '../src/client/pane-layout.ts'

const base = { side: SIDE_DEFAULT, rail: RAIL_DEFAULT }
/** A workspace wide enough for both panes at their maximum and the chat floor. */
const WIDE = SIDE_MAX + RAIL_MAX + CHAT_MIN + 400

describe('pane constants', () => {
  it('keeps the rail at the 300px default inside its own 240-360 bounds', () => {
    expect(RAIL_DEFAULT).toBe(300)
    expect(RAIL_MIN).toBe(240)
    expect(RAIL_MAX).toBe(360)
    expect(RAIL_MIN).toBeLessThan(RAIL_DEFAULT)
    expect(RAIL_DEFAULT).toBeLessThan(RAIL_MAX)
  })

  it('orders the two breakpoints: stack first, then the rail auto-fold', () => {
    expect(STACK_BELOW).toBe(768)
    expect(RAIL_AUTO_FOLD_BELOW).toBe(1180)
    expect(STACK_BELOW).toBeLessThan(RAIL_AUTO_FOLD_BELOW)
  })
})

describe('clampWidths', () => {
  it('keeps each pane inside its own bounds', () => {
    expect(clampWidths({ side: 10, rail: 5000 })).toEqual({ side: SIDE_MIN, rail: RAIL_MAX })
  })

  it('keeps an in-range pair untouched', () => {
    expect(clampWidths(base)).toEqual(base)
  })
})

describe('sideWidthAt', () => {
  it('reads the pointer offset from the workspace left edge', () => {
    expect(sideWidthAt(500, 100, base, WIDE)).toBe(400)
  })

  it('never lets the list shrink below its floor', () => {
    expect(sideWidthAt(120, 100, base, WIDE)).toBe(SIDE_MIN)
  })

  it('never lets the list grow past its ceiling', () => {
    expect(sideWidthAt(5000, 100, base, WIDE)).toBe(SIDE_MAX)
  })

  it('stops growing when the chat area would drop below its floor', () => {
    const available = SIDE_DEFAULT + RAIL_DEFAULT + CHAT_MIN + 20
    const ceiling = available - RAIL_DEFAULT - CHAT_MIN
    expect(sideWidthAt(5000, 0, base, available)).toBe(ceiling)
  })
})

describe('railWidthAt', () => {
  it('measures from the workspace right edge', () => {
    expect(railWidthAt(900, 1200, base, WIDE)).toBe(300)
  })

  it('follows the floor and the ceiling', () => {
    expect(railWidthAt(1190, 1200, base, WIDE)).toBe(RAIL_MIN)
    expect(railWidthAt(0, 1200, base, WIDE)).toBe(RAIL_MAX)
  })
})

describe('limitByChat', () => {
  it('never returns less than the moving pane floor, even in a cramped box', () => {
    expect(limitByChat(SIDE_MAX, 300, base, 'side')).toBe(SIDE_MIN)
  })
})

describe('fitToBox', () => {
  it('leaves a wide box alone', () => {
    expect(fitToBox(base, WIDE)).toEqual(base)
  })

  it('takes the room list first, then the rail', () => {
    // 100px short: the list gives all of it (320 → 220), because it has the room.
    // 差 100px：列表先把这 100px 全都让出来（320 → 220），因为它有这份余量。
    const available = SIDE_DEFAULT + RAIL_DEFAULT + CHAT_MIN - 100
    expect(fitToBox({ side: SIDE_DEFAULT, rail: RAIL_DEFAULT }, available))
      .toEqual({ side: SIDE_MIN, rail: RAIL_DEFAULT })
  })

  it('spills into the rail once the list hits its floor', () => {
    // 140px short: the list yields 100, the rail the remaining 40.
    // 差 140px：列表让出 100，信息栏让出余下 40。
    const available = SIDE_DEFAULT + RAIL_DEFAULT + CHAT_MIN - 140
    expect(fitToBox({ side: SIDE_DEFAULT, rail: RAIL_DEFAULT }, available))
      .toEqual({ side: SIDE_MIN, rail: RAIL_DEFAULT - 40 })
  })

  it('parks both panes on their floors when even those do not fit', () => {
    expect(fitToBox({ side: SIDE_DEFAULT, rail: RAIL_DEFAULT }, 400))
      .toEqual({ side: SIDE_MIN, rail: RAIL_MIN })
  })
})

describe('sameWidths', () => {
  it('compares numbers, not identity', () => {
    expect(sameWidths({ side: 300, rail: 200 }, { side: 300, rail: 200 })).toBe(true)
    expect(sameWidths({ side: 300, rail: 200 }, { side: 301, rail: 200 })).toBe(false)
  })
})

describe('storage', () => {
  it('round-trips a pair', () => {
    expect(readPaneWidths(writePaneWidths({ side: 400, rail: 260 }))).toEqual({ side: 400, rail: 260 })
  })

  it('falls back to the defaults for missing, malformed, or partial data', () => {
    const fallback = { side: SIDE_DEFAULT, rail: RAIL_DEFAULT }
    expect(readPaneWidths(null)).toEqual(fallback)
    expect(readPaneWidths('not json')).toEqual(fallback)
    expect(readPaneWidths('[]')).toEqual(fallback)
    expect(readPaneWidths('{"side":400}')).toEqual({ side: 400, rail: RAIL_DEFAULT })
  })

  it('clamps a stored value that no longer fits the current bounds', () => {
    expect(readPaneWidths('{"side":9,"rail":9999}')).toEqual({ side: SIDE_MIN, rail: RAIL_MAX })
  })
})
