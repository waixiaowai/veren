/**
 * The fold chevron must point where the pane will travel, not where it sits:
 * the room list and the info rail fold in opposite directions, so the same
 * collapsed state needs opposite glyphs. A regression here is visible at once
 * ("the arrow direction is wrong") but is exactly the kind of thing a state-only
 * template gets wrong.
 *
 * 折叠箭头必须指向窗格将去的方向，而不是它当前所在的位置：房间列表与信息栏的折叠方向相反，同一
 * 个收起状态需要相反的箭头。这类回归一眼就能看出来（「箭头方向搞错了」），却正是只按状态写模板
 * 会写错的地方。
 */

import { describe, expect, it } from 'vitest'
import { chevronPath } from '../src/client/pane-chevron.ts'

/** Left chevrons start by moving left from x=10; right chevrons start from x=6. */
const LEFT = 'M10 4L6 8l4 4'
const RIGHT = 'M6 4l4 4-4 4'

describe('pane fold chevrons', () => {
  it('points the open room list toward the left edge it folds to', () => {
    expect(chevronPath('left', false)).toBe(LEFT)
  })

  it('points the folded room list back toward the workspace', () => {
    expect(chevronPath('left', true)).toBe(RIGHT)
  })

  it('points the open info rail toward the right edge it folds to', () => {
    expect(chevronPath('right', false)).toBe(RIGHT)
  })

  it('points the folded info rail back toward the workspace', () => {
    expect(chevronPath('right', true)).toBe(LEFT)
  })
})
