/**
 * The page view state that belongs in the URL (pages.md §1).
 *
 * Four pages live inside this plugin, so the tab itself is view state: `tab` is a
 * closed set, and each page keeps its own parameters. Filters use `push` (the
 * reader can go back), the search box uses `replace` (no history explosion), and
 * every illegal value falls back to its default *and* is corrected in the URL.
 * 属于 URL 的页面视图状态（pages.md §1）。
 *
 * 本插件里有四个页面，因此标签页本身就是视图状态：`tab` 是闭集，各页保留自己的参数。筛选走
 * `push`（可后退），搜索框走 `replace`（不炸历史），非法值一律回落到默认值**并**顺手修正 URL。
 * @module @veren/postiz-ui/client/view-state
 */

/** 面板的四个页面 / the panel's four pages */
export type PanelTab = 'calendar' | 'analytics' | 'media' | 'settings'

/** 允许的标签页（闭集）/ the allowed tabs (a closed set) */
export const PANEL_TABS: readonly PanelTab[] = ['calendar', 'analytics', 'media', 'settings']

/** 指标页允许的天数范围 / the analytics page's allowed day ranges */
export const ANALYTICS_RANGES: readonly number[] = [7, 30, 90]

/** 日历页的两种形态 / the calendar page's two shapes */
export type CalendarMode = 'list' | 'week'

/** 日历页的状态筛选（闭集，ALL = 不筛）/ the calendar's state filter (a closed set; ALL = no filter) */
export type CalendarStateFilter = 'ALL' | 'DRAFT' | 'QUEUE' | 'PUBLISHED' | 'ERROR'

/** 默认视图状态 / the default view state */
export interface PanelViewState {
  readonly tab: PanelTab
  readonly channel: string
  readonly range: number
  readonly page: number
  readonly search: string
  readonly state: CalendarStateFilter
  /** 日历形态（列表 / 周）/ the calendar shape (list / week) */
  readonly mode: CalendarMode
  /** 周视图的偏移（0 = 本周）/ the week view's offset (0 = this week) */
  readonly week: number
}

/** 默认值 / the defaults */
export const DEFAULT_VIEW_STATE: PanelViewState = {
  tab: 'calendar',
  channel: '',
  range: 7,
  page: 1,
  search: '',
  state: 'ALL',
  mode: 'list',
  week: 0,
}

/** 标签页是否合法 / whether a tab is legal */
export function isPanelTab(value: string): value is PanelTab {
  return (PANEL_TABS as readonly string[]).includes(value)
}

/** 状态筛选是否合法 / whether the calendar state filter is legal */
function isCalendarState(value: string): value is CalendarStateFilter {
  return value === 'ALL' || value === 'DRAFT' || value === 'QUEUE' || value === 'PUBLISHED' || value === 'ERROR'
}

/**
 * 解析查询串：非法值回落到默认（规则 1 之外，页面还会用 `corrected()` 把 URL 修正）。
 * Parses the query string: an illegal value falls back to its default (the page
 * then corrects the URL with `corrected()`).
 */
export function parseViewState(search: string): PanelViewState {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
  const tab = params.get('tab') ?? ''
  const range = Number(params.get('range') ?? '')
  const page = Number(params.get('page') ?? '')
  const state = params.get('state') ?? ''
  const mode = params.get('mode') ?? ''
  const week = Number(params.get('week') ?? '')
  return {
    tab: isPanelTab(tab) ? tab : DEFAULT_VIEW_STATE.tab,
    channel: params.get('channel') ?? '',
    range: ANALYTICS_RANGES.includes(range) ? range : DEFAULT_VIEW_STATE.range,
    page: Number.isInteger(page) && page > 0 ? page : DEFAULT_VIEW_STATE.page,
    search: params.get('search') ?? '',
    state: isCalendarState(state) ? state : DEFAULT_VIEW_STATE.state,
    mode: mode === 'week' ? 'week' : 'list',
    week: Number.isInteger(week) ? week : 0,
  }
}

/**
 * 序列化视图状态：空的与默认的键不写，URL 保持短（分享出去也不带噪声）。
 * Serializes the view state: empty and default keys are omitted so the URL stays
 * short and a shared link carries no noise.
 */
export function serializeViewState(state: PanelViewState): string {
  const params = new URLSearchParams()
  if (state.tab !== DEFAULT_VIEW_STATE.tab) params.set('tab', state.tab)
  if (state.channel.length > 0) params.set('channel', state.channel)
  if (state.range !== DEFAULT_VIEW_STATE.range) params.set('range', String(state.range))
  if (state.page !== DEFAULT_VIEW_STATE.page) params.set('page', String(state.page))
  if (state.search.length > 0) params.set('search', state.search)
  if (state.state !== DEFAULT_VIEW_STATE.state) params.set('state', state.state)
  if (state.mode !== DEFAULT_VIEW_STATE.mode) params.set('mode', state.mode)
  if (state.week !== DEFAULT_VIEW_STATE.week) params.set('week', String(state.week))
  const text = params.toString()
  return text.length === 0 ? '' : `?${text}`
}

/** 切换筛选时下钻与页码重置（规则 1）/ a filter change resets the drill-down and the page number (rule 1) */
export function withFilter(state: PanelViewState, patch: Partial<Pick<PanelViewState, 'channel' | 'range' | 'state' | 'tab'>>): PanelViewState {
  return { ...state, ...patch, page: 1 }
}

/** 切换日历形态（列表/周）：周视图回到本周，保留其它筛选 / switches the calendar shape (list/week); the week view starts at this week and keeps the other filters */
export function withMode(state: PanelViewState, mode: CalendarMode): PanelViewState {
  return { ...state, mode, week: 0 }
}

/** 平移周视图 / moves the week view by whole weeks */
export function withWeek(state: PanelViewState, week: number): PanelViewState {
  return { ...state, week }
}

/** 搜索输入只改搜索词，不重置页码（防抖后 replace）/ a search keystroke only moves the term (replaced after the debounce) */
export function withSearch(state: PanelViewState, search: string): PanelViewState {
  return { ...state, search }
}
