/**
 * The conversations workspace's view state: how wide each side pane is, whether
 * the room list is folded away, whether the info rail is showing, and how a drag
 * or a fold turns into the next state.
 *
 * The geometry lives in `pane-layout.ts`; this hook only wires it to the DOM
 * (the workspace's own box) and to storage. Nothing here reaches the host: pane
 * widths are presentation, the rooms are the facts.
 *
 * The rail is special: below {@link RAIL_AUTO_FOLD_BELOW} it starts folded so
 * the chat never gets squeezed, and a click on its seam handle is remembered as
 * an explicit choice for the rest of the visit.
 *
 * 会话工作区的视图状态：两个侧栏各多宽、房间列表是否收起、信息栏是否显示，以及一次拖动或一次
 * 折叠如何变成下一个状态。
 *
 * 几何在 `pane-layout.ts`；本钩子只把它接到 DOM（工作区自身的盒子）与存储上。这里没有任何
 * 东西上送宿主：窗格宽度是呈现，房间才是事实。
 *
 * 信息栏是特例：窄于 {@link RAIL_AUTO_FOLD_BELOW} 时它默认收起，聊天区因此不会被挤扁；
 * 点它接缝上的把手会被记成本次访问期间的明确选择。
 *
 * @module @veren/im-ui/client/use-pane-state
 */

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import {
  fitToBox,
  PANE_STORAGE_KEY,
  RAIL_AUTO_FOLD_BELOW,
  RAIL_DEFAULT,
  readPaneWidths,
  railWidthAt,
  sameWidths,
  SIDE_DEFAULT,
  sideWidthAt,
  STACK_BELOW,
  writePaneWidths,
  type PaneSide,
  type PaneWidths,
} from './pane-layout.ts'

/** What {@link usePanes} hands to the workspace. / {@link usePanes} 交给工作区的东西。 */
export interface PaneState {
  readonly widths: PaneWidths
  /** The room list is folded away. / 房间列表已收起。 */
  readonly sideFolded: boolean
  /** The info rail is showing (auto-fold and the user's pin both count). */
  /** 信息栏是否显示（自动收起与用户选择都参与判定）。 */
  readonly railOpen: boolean
  /** The stylesheet owns a single-column, stacked shape. / 样式表已接管单列堆叠形状。 */
  readonly stacked: boolean
  readonly boxRef: RefObject<HTMLDivElement | null>
  /** Point one pane's drag at `clientX`, fit the pair, and keep the result. */
  /** 把某一窗格的拖动指向 `clientX`，适配这一对宽度，并保存结果。 */
  readonly setWidth: (pane: PaneSide, clientX: number) => void
  readonly toggleSide: () => void
  readonly toggleRail: () => void
  /** The two widths as CSS custom properties. / 以 CSS 自定义属性表示的两个宽度。 */
  readonly cssVars: React.CSSProperties
}

/**
 * Own the panes. Widths survive a reload through storage; the room list's fold
 * is deliberately not stored, so every visit starts fully expanded.
 * 拥有这两个窗格。宽度通过存储跨刷新存活；房间列表的收起刻意不存，每次进入都是展开的。
 */
export function usePanes(): PaneState {
  const boxRef = useRef<HTMLDivElement | null>(null)
  const store = useStoredWidths()
  const [sideFolded, setSideFolded] = useState(false)
  // 自动收起的例外：用户点过把手之后，这一枚记住他的选择（undefined = 还没表态）。
  // The auto-fold's exception: once the user clicks the handle, this remembers
  // the choice (undefined = no opinion yet).
  const [railPinned, setRailPinned] = useState<boolean | undefined>(undefined)
  const boxWidth = useBoxWidth(boxRef)
  const setWidth = useSetWidth(boxRef, store.widthsRef, store.setWidths)
  const stacked = useViewportWidth() <= STACK_BELOW
  const railOpen = !stacked && (railPinned ?? !isNarrow(boxWidth))
  const toggleSide = useCallback(() => { setSideFolded(folded => !folded) }, [])
  // 记住的是「下一次」的意图：开着就收起，收着（含窄窗自动收起）就叫回来。
  // The pin records the *next* intent: fold it while it is showing, bring it back
  // while it is hidden (auto-fold included).
  const toggleRail = useCallback(() => { setRailPinned(!railOpen) }, [railOpen])
  return {
    widths: store.widths,
    sideFolded,
    railOpen,
    stacked,
    boxRef,
    setWidth,
    toggleSide,
    toggleRail,
    cssVars: cssVarsOf(store.widths),
  }
}

/** Width state paired with the ref the drag callback reads without re-binding. */
/** 宽度状态，配一个拖动回调无需重绑就能读的 ref。 */
interface StoredWidths {
  readonly widths: PaneWidths
  readonly widthsRef: RefObject<PaneWidths>
  readonly setWidths: (next: PaneWidths) => void
}

/** Read the stored pair once, mirror every change back to storage, and keep a ref. */
/** 读取一次已存宽度对，每次变化写回存储，并保留一个 ref。 */
function useStoredWidths(): StoredWidths {
  const [widths, setWidths] = useState<PaneWidths>(readStored)
  const widthsRef = useRef(widths)
  widthsRef.current = widths
  useEffect(() => { persist(widths) }, [widths])
  return { widths, widthsRef, setWidths }
}

/** The drag callback: pointer x plus the pane being dragged becomes a stored pair. */
/** 拖动回调：指针 x 与被拖的窗格一起变成存下的宽度对。 */
function useSetWidth(
  boxRef: RefObject<HTMLDivElement | null>,
  widthsRef: RefObject<PaneWidths>,
  update: (next: PaneWidths) => void,
): (pane: PaneSide, clientX: number) => void {
  return useCallback((pane: PaneSide, clientX: number): void => {
    const box = boxRef.current?.getBoundingClientRect()
    if (box === undefined || box.width === 0) return
    const next = fitToBox(draggedWidths(pane, clientX, box, widthsRef.current), box.width)
    if (!sameWidths(next, widthsRef.current)) update(next)
  }, [boxRef, widthsRef, update])
}

/** Whether the workspace is narrow enough for the rail to fold itself away. */
/** 工作区是否窄到信息栏该自动收起。 */
function isNarrow(boxWidth: number): boolean {
  return boxWidth > 0 && boxWidth < RAIL_AUTO_FOLD_BELOW
}

/** The two widths as the workspace's CSS custom properties. */
/** 把两个宽度表示成工作区的 CSS 自定义属性。 */
function cssVarsOf(widths: PaneWidths): React.CSSProperties {
  return {
    '--im-side-width': `${widths.side}px`,
    '--im-rail-width': `${widths.rail}px`,
  } as React.CSSProperties
}

/** The width pair a drag would produce, before the box fit. / 一次拖动在适配盒子之前产生的宽度对。 */
function draggedWidths(pane: PaneSide, clientX: number, box: DOMRect, current: PaneWidths): PaneWidths {
  return pane === 'side'
    ? { side: sideWidthAt(clientX, box.left, current, box.width), rail: current.rail }
    : { side: current.side, rail: railWidthAt(clientX, box.right, current, box.width) }
}

/** Mirror the workspace's own width into state so the rail's auto-fold can react. */
/** 把工作区自身宽度同步进状态，信息栏的自动收起据此响应。 */
function useBoxWidth(boxRef: RefObject<HTMLDivElement | null>): number {
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const element = boxRef.current
    if (element === null) return
    const measure = (): void => { setWidth(element.clientWidth) }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => { observer.disconnect() }
  }, [boxRef])
  return width
}

/**
 * The viewport width. The stacked shape is a stylesheet contract (the
 * `@media (max-width: 768px)` block), so the markup has to read the same number
 * the media query does, not the workspace's own width.
 * 视口宽度。塌成一栏是样式表的契约（`@media (max-width: 768px)` 块），所以结构层必须读与
 * 媒体查询相同的数字，而不是工作区自身宽度。
 */
function useViewportWidth(): number {
  const [width, setWidth] = useState(() => window.innerWidth)
  useEffect(() => {
    const measure = (): void => { setWidth(window.innerWidth) }
    window.addEventListener('resize', measure)
    return () => { window.removeEventListener('resize', measure) }
  }, [])
  return width
}

/** Keep the chosen pair in storage; a private-mode refusal costs nothing. */
/** 把选定的宽度对存进存储；无痕模式拒绝时没有损失。 */
function persist(widths: PaneWidths): void {
  try { window.localStorage.setItem(PANE_STORAGE_KEY, writePaneWidths(widths)) } catch { /* private mode: widths stay in memory only */ }
}

/** Read the stored pair, or the defaults when storage is unavailable. / 读取已存的宽度对；存储不可用时用默认值。 */
function readStored(): PaneWidths {
  try { return readPaneWidths(window.localStorage.getItem(PANE_STORAGE_KEY)) } catch { return { side: SIDE_DEFAULT, rail: RAIL_DEFAULT } }
}
