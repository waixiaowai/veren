/**
 * The state machines are the design's states.md transcribed, so these specs
 * check the properties that make the tables structural: terminal states have no
 * way out, and an absent edge refuses with the one prescribed code.
 *
 * 状态机就是设计 states.md 的代码化，因此这些用例检查让转移表成为结构的性质：终态无路可走，
 * 缺失的边以唯一规定的码拒绝。
 */

import { describe, expect, it } from 'vitest'
import {
  CRAFT_EDGES, LICENSE_EDGES, ORDER_EDGES, QUEST_EDGES, QUEST_STATUSES, assertTransition, canTransition,
  isQuestEditable, isQuestFinal,
} from '../src/index.ts'
import type { QuestStatus } from '../src/index.ts'

describe('quest machine', () => {
  it('has no outgoing edge from settled or refunded', () => {
    expect(QUEST_EDGES.settled).toEqual([])
    expect(QUEST_EDGES.refunded).toEqual([])
    expect(QUEST_STATUSES.filter(status => canTransition(QUEST_EDGES, status, 'settled'))).toEqual(['submitted', 'disputed'])
    expect(QUEST_STATUSES.filter(status => canTransition(QUEST_EDGES, status, 'refunded'))).toEqual(['funded', 'open', 'claimed', 'submitted', 'disputed'])
  })

  it('allows funding, publishing, claiming, delivering and settling', () => {
    const path: readonly QuestStatus[] = ['draft', 'funded', 'open', 'claimed', 'submitted', 'settled']
    for (let index = 0; index < path.length - 1; index += 1) {
      expect(canTransition(QUEST_EDGES, path[index] as QuestStatus, path[index + 1] as QuestStatus)).toBe(true)
    }
  })

  it('refuses to reopen a settled quest', () => {
    const error = catchOf(() => assertTransition(QUEST_EDGES, 'settled', 'open', 'quest'))
    expect(error?.code).toBe('ECON_STATE_CONFLICT')
  })

  it('treats settled and refunded as final and editable states as pre-claim', () => {
    expect(isQuestFinal('settled')).toBe(true)
    expect(isQuestFinal('refunded')).toBe(true)
    expect(isQuestFinal('submitted')).toBe(false)
    expect(isQuestEditable('open')).toBe(true)
    expect(isQuestEditable('claimed')).toBe(false)
  })
})

describe('order, craft and license machines', () => {
  it('never jumps an order back to quoted', () => {
    expect(canTransition(ORDER_EDGES, 'granted', 'quoted')).toBe(false)
    expect(canTransition(ORDER_EDGES, 'recovery', 'granted')).toBe(true)
    expect(ORDER_EDGES.granted).toEqual(['refunded'])
  })

  it('keeps a rejected craft final and lets a published one only delist', () => {
    expect(CRAFT_EDGES.rejected).toEqual([])
    expect(CRAFT_EDGES.published).toEqual(['delisted'])
    expect(canTransition(CRAFT_EDGES, 'published', 'published')).toBe(false)
  })

  it('never reactivates a finished license', () => {
    expect(LICENSE_EDGES.exhausted).toEqual([])
    expect(LICENSE_EDGES.revoked).toEqual([])
    expect(canTransition(LICENSE_EDGES, 'active', 'exhausted')).toBe(true)
  })
})

/**
 * Capture the thrown value so a spec can assert on its stable code.
 * @param run - the call expected to throw.
 * @returns the thrown value, or `undefined` when nothing threw.
 */
function catchOf(run: () => unknown): { readonly code: string } | undefined {
  try {
    run()
    return undefined
  } catch (error: unknown) {
    return error as { readonly code: string }
  }
}
