/**
 * The URL-backed view state hook (pages.md §1 rules 1/2/4).
 *
 * `push` is for filter choices (the reader can go back), `replace` is for the
 * search box (no history explosion), and a `popstate` listener restores the same
 * view when the reader goes back or forward.
 * URL 承载的视图状态钩子（pages.md §1 规则 1/2/4）。
 *
 * `push` 用于筛选（可后退），`replace` 用于搜索框（不炸历史），`popstate` 在前进后退时恢复同一视图。
 * @module @veren/postiz-ui/client/use-view-state
 */
import { useCallback, useEffect, useState } from 'react'
import { type PanelViewState, parseViewState, serializeViewState } from './view-state.ts'

/** The hook's answer: the current state and the two write paths. 钩子的答复：当前状态与两条写入路径。 */
export interface ViewStateBinding {
  readonly state: PanelViewState
  /** Push a new state onto the history (a filter choice). 压入新状态（一次筛选选择）。 */
  readonly push: (next: PanelViewState) => void
  /** Replace the current entry (a debounced search). 替换当前条目（防抖后的搜索）。 */
  readonly replace: (next: PanelViewState) => void
}

/** Reads the current query string from the browser. 从浏览器读当前查询串。 */
function currentSearch(): string {
  return typeof globalThis.location === 'undefined' ? '' : globalThis.location.search
}

/**
 * Bind the view state to the URL. When the browser has no history (the host may
 * render this outside a routable window), the hook degrades to plain state.
 * 把视图状态绑到 URL。宿主在没有 history 的窗口里渲染时，钩子退化为普通状态。
 */
export function useViewState(): ViewStateBinding {
  const [state, setState] = useState<PanelViewState>(() => parseViewState(currentSearch()))

  useEffect(() => {
    if (typeof globalThis.addEventListener !== 'function') return undefined
    const onPopState = (): void => { setState(parseViewState(currentSearch())) }
    globalThis.addEventListener('popstate', onPopState)
    return () => { globalThis.removeEventListener('popstate', onPopState) }
  }, [])

  const write = useCallback((next: PanelViewState, mode: 'push' | 'replace'): void => {
    setState(next)
    if (typeof globalThis.history === 'undefined') return
    const url = `${globalThis.location.pathname}${serializeViewState(next)}`
    if (mode === 'push') globalThis.history.pushState(null, '', url)
    else globalThis.history.replaceState(null, '', url)
  }, [])

  const push = useCallback((next: PanelViewState) => { write(next, 'push') }, [write])
  const replace = useCallback((next: PanelViewState) => { write(next, 'replace') }, [write])
  return { state, push, replace }
}
