/**
 * 视图状态的锁（pages.md §1/PG1/PG2）：非法值回落并在 URL 里被修正、筛选切换重置页码、
 * 空的与默认的键不写进 URL、搜索只改词不重置页码。
 * Locks for the view state (pages.md §1/PG1/PG2): an illegal value falls back and is
 * corrected in the URL, a filter change resets the page, empty and default keys stay
 * out of the URL, and a search keystroke never resets the page.
 * @module @veren/postiz-ui/tests/view-state.spec
 */
import { describe, expect, it } from 'vitest'
import { DEFAULT_VIEW_STATE, parseViewState, serializeViewState, withFilter, withSearch } from '../src/client/view-state.ts'

describe('parsing', () => {
  it('falls back to the defaults for illegal values', () => {
    const state = parseViewState('?tab=nope&range=13&page=-2&state=WHAT')
    expect(state.tab).toBe('calendar')
    expect(state.range).toBe(7)
    expect(state.page).toBe(1)
    expect(state.state).toBe('ALL')
  })

  it('keeps legal values, including a search term verbatim', () => {
    const state = parseViewState('?tab=media&range=30&page=3&search=a%20b%26c&state=ERROR&channel=c-1')
    expect(state).toMatchObject({ tab: 'media', range: 30, page: 3, search: 'a b&c', state: 'ERROR', channel: 'c-1' })
  })

  it('accepts an empty search string and a missing query', () => {
    expect(parseViewState('')).toEqual(DEFAULT_VIEW_STATE)
  })
})

describe('serializing', () => {
  it('omits empty and default keys so a shared link carries no noise', () => {
    expect(serializeViewState(DEFAULT_VIEW_STATE)).toBe('')
    expect(serializeViewState({ ...DEFAULT_VIEW_STATE, tab: 'analytics' })).toBe('?tab=analytics')
  })

  it('round-trips through the parser (PG1: a refresh restores the same view)', () => {
    const state = { tab: 'analytics', channel: 'c-1', range: 30, page: 2, search: 'x y', state: 'QUEUE', mode: 'week', week: 2 } as const
    const text = serializeViewState(state)
    expect(parseViewState(text)).toEqual(state)
  })
})

describe('resets', () => {
  it('resets the page when a filter changes (rule 1)', () => {
    expect(withFilter({ ...DEFAULT_VIEW_STATE, page: 4 }, { range: 30 })).toMatchObject({ range: 30, page: 1 })
  })

  it('keeps the page when only the search term changes (rule 2)', () => {
    expect(withSearch({ ...DEFAULT_VIEW_STATE, page: 4 }, 'abc')).toMatchObject({ search: 'abc', page: 4 })
  })
})
