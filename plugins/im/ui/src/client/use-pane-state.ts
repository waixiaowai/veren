/**
 * The conversations workspace's view state: how wide each side pane is, whether
 * one is folded away, and how a drag or a fold turns into the next state.
 *
 * The geometry lives in `pane-layout.ts`; this hook only wires it to the DOM
 * (the workspace's own box) and to storage. Nothing here reaches the host: pane
 * widths are presentation, the rooms are the facts.
 *
 * 会话工作区的视图状态：两个侧栏各多宽、是否有一个收起，以及一次拖动或一次折叠如何变成
 * 下一个状态。
 *
 * 几何在 `pane-layout.ts`；本钩子只把它接到 DOM（工作区自身的盒子）与存储上。这里没有任何
 * 东西上送宿主：窗格宽度是呈现，房间才是事实。
 *
 * @module @veren/im-ui/client/use-pane-state
 */

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import {
  fitToBox,
  PANE_STORAGE_KEY,
  RAIL_DEFAULT,
  readPaneWidths,
  railWidthAt,
  sameWidths,
  SIDE_DEFAULT,
  sideWidthAt,
  writePaneWidths,
  type PaneSide,
  type PaneWidths,
} from './pane-layout.ts'

/** Which pane is folded away. `undefined` means both are open. / 收起的是哪一侧；`undefined` 表示都开着。 */
export type CollapsedPane = PaneSide

/** What {@link usePanes} hands to the workspace. / {@link usePanes} 交给工作区的东西。 */
export interface PaneState {
  readonly widths: PaneWidths
  readonly collapsed: CollapsedPane | undefined
  readonly boxRef: RefObject<HTMLDivElement | null>
  /** Point one pane's drag at `clientX`, fit the pair, and keep the result. */
  /** 把某一窗格的拖动指向 `clientX`，适配这一对宽度，并保存结果。 */
  readonly setWidth: (pane: PaneSide, clientX: number) => void
  readonly toggle: (pane: PaneSide) => void
  /** The two widths as CSS custom properties. / 以 CSS 自定义属性表示的两个宽度。 */
  readonly cssVars: React.CSSProperties
}

/**
 * Own the panes. Widths survive a reload through storage; which pane is folded
 * is deliberately not stored, so every visit starts fully expanded.
 * 拥有这两个窗格。宽度通过存储跨刷新存活；折叠的是哪一侧刻意不存，每次进入都是全部展开。
 */
export function usePanes(): PaneState {
  const boxRef = useRef<HTMLDivElement | null>(null)
  const [widths, setWidths] = useState<PaneWidths>(readStored)
  const [collapsed, setCollapsed] = useState<CollapsedPane | undefined>(undefined)
  const widthsRef = useRef(widths)
  widthsRef.current = widths

  useEffect(() => {
    try { window.localStorage.setItem(PANE_STORAGE_KEY, writePaneWidths(widths)) } catch { /* private mode: widths stay in memory only */ }
  }, [widths])

  const setWidth = useCallback((pane: PaneSide, clientX: number): void => {
    const box = boxRef.current?.getBoundingClientRect()
    if (box === undefined || box.width === 0) return
    const current = widthsRef.current
    const dragged: PaneWidths = pane === 'side'
      ? { side: sideWidthAt(clientX, box.left, current, box.width), rail: current.rail }
      : { side: current.side, rail: railWidthAt(clientX, box.right, current, box.width) }
    const next = fitToBox(dragged, box.width)
    if (!sameWidths(next, current)) setWidths(next)
  }, [])

  const toggle = useCallback((pane: PaneSide): void => {
    setCollapsed(current => current === pane ? undefined : pane)
  }, [])

  const cssVars = useMemo(() => ({
    '--im-side-width': `${widths.side}px`,
    '--im-rail-width': `${widths.rail}px`,
  }) as React.CSSProperties, [widths])

  return { widths, collapsed, boxRef, setWidth, toggle, cssVars }
}

/** Read the stored pair, or the defaults when storage is unavailable. / 读取已存的宽度对；存储不可用时用默认值。 */
function readStored(): PaneWidths {
  try { return readPaneWidths(window.localStorage.getItem(PANE_STORAGE_KEY)) } catch { return { side: SIDE_DEFAULT, rail: RAIL_DEFAULT } }
}
