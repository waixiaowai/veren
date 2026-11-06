/**
 * The feed's own state: its rows, its cursor and the filter that narrows it.
 *
 * These are hooks rather than plain functions because a read has state across
 * renders: `useState` separates "not loaded yet" (`undefined`) from "loaded and
 * empty" (`[]`), and that difference is exactly a skeleton versus an honest empty
 * state. A request sequence guards the answers: when filters change quickly, an
 * older response must not overwrite a newer result.
 *
 * 流自己的状态：它的行、它的游标，以及收窄它的筛选。
 *
 * 这些是 hook 而不是普通函数，因为一次读取跨多次渲染有状态：`useState` 把「还没加载」（`undefined`）与「已加载但为空」
 * （`[]`）分开，而这个差别正是骨架与诚实空态之间的差别。请求序号守住这些答复：快速切换筛选时，较早的响应不得覆盖较新的结果。
 *
 * @module @veren/forum-ui/client/feed-state
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchCategories, type ApiCategory } from './api.ts'
import { loadFeedPage, type LoadOutcome } from './feed-load.ts'
import type { FeedSort } from './toolbar.tsx'
import type { TopicListItem } from './composite.tsx'

/** The feed's filter: sort plus board, both answered by the server. 流的筛选：排序与板块，两者都由服务端回答。 */
export interface FeedFilter {
  readonly sort: FeedSort
  readonly categoryId: string
}

/** The initial filter: newest first, all boards. 初始筛选：最新、全部板块。 */
export const INITIAL_FILTER: FeedFilter = { sort: 'new', categoryId: '' }

/** The cursor that continues a feed. 续一条流的游标。 */
interface FeedCursor {
  readonly next: string
  readonly more: boolean
}

/** Everything the feed holds while it loads. 流在加载期间持有的一切。 */
export interface FeedState {
  readonly rows: readonly TopicListItem[] | undefined
  readonly cursor: FeedCursor
  readonly filter: FeedFilter
}

/** The state a feed starts in. 流的初始状态。 */
const INITIAL_STATE: FeedState = { rows: undefined, cursor: { next: '', more: false }, filter: INITIAL_FILTER }

/** What the feed hook hands back. 流 hook 交回的东西。 */
export interface FeedRows {
  readonly state: FeedState
  readonly load: (from: string, append: boolean) => void
  readonly reload: () => void
  readonly applyFilter: (filter: FeedFilter) => void
}

/** The boards the toolbar filters by. 工具栏用来筛选的板块。 */
export interface CategoryList {
  readonly list: readonly ApiCategory[]
  readonly nameOf: (categoryId: string) => string
}

/**
 * Hold the feed's rows, its cursor and its filter.
 * 持有流的行、游标与筛选。
 * @param fetchImpl - the fetch implementation.
 * @param setErrorText - the failure setter the panel shows.
 * @returns the feed's state and the actions that change it.
 */
export function useFeedRows(fetchImpl: typeof fetch, setErrorText: (text: string | undefined) => void): FeedRows {
  const [state, setState] = useState<FeedState>(INITIAL_STATE)
  const sequence = useRef(0)

  const load = useCallback((from: string, append: boolean, active: FeedFilter): void => {
    const id = ++sequence.current
    setErrorText(undefined)
    void loadFeedPage(fetchImpl, from, append, filterOf(active)).then(outcome => {
      if (id !== sequence.current) return
      if (outcome.rows === undefined) { setErrorText(outcome.errorText); return }
      setState(current => foldOutcome(current, outcome))
      if (outcome.errorText !== undefined) setErrorText(outcome.errorText)
    })
  }, [fetchImpl, setErrorText])

  useEffect(() => { load('', false, state.filter) }, [load, state.filter])

  const applyFilter = useCallback((filter: FeedFilter): void => {
    setState(current => ({ ...current, rows: undefined, cursor: { next: '', more: false }, filter }))
  }, [])

  return {
    state,
    load: (from: string, append: boolean) => { load(from, append, state.filter) },
    reload: () => { load('', false, state.filter) },
    applyFilter,
  }
}

/**
 * Read the boards the toolbar filters by.
 * 读工具栏用来筛选的板块。
 * @param fetchImpl - the fetch implementation.
 * @returns the boards and a resolver from a board id to its name.
 */
export function useCategories(fetchImpl: typeof fetch): CategoryList {
  const [list, setList] = useState<readonly ApiCategory[]>([])
  useEffect(() => {
    let active = true
    void fetchCategories({ fetchImpl }).then(categories => { if (active) setList(categories) })
    return () => { active = false }
  }, [fetchImpl])
  const nameOf = useCallback(
    (categoryId: string): string => list.find(category => category.id === categoryId)?.name ?? '',
    [list],
  )
  return { list, nameOf }
}

/**
 * The query a filter asks the server for.
 * 一个筛选向服务端要的查询。
 * @param filter - the active filter.
 * @returns the query the feed route understands.
 */
function filterOf(filter: FeedFilter): { readonly sort?: 'new' | 'heat', readonly categoryId?: string } {
  return { sort: filter.sort, ...filter.categoryId === '' ? {} : { categoryId: filter.categoryId } }
}

/**
 * Fold one load outcome into the feed's state.
 * 把一次加载的结果折进流的状态。
 * @param current - the state before the load.
 * @param outcome - what the load produced.
 * @returns the state after it.
 */
function foldOutcome(current: FeedState, outcome: LoadOutcome): FeedState {
  return {
    ...current,
    rows: outcome.append ? [...current.rows ?? [], ...outcome.rows ?? []] : outcome.rows,
    cursor: { next: outcome.nextCursor, more: outcome.hasMore },
  }
}
