/**
 * The pointer-drag interaction shared by the split and collapse controls: a
 * divider that turns horizontal pointer movement into a width callback, and a
 * collapse toggle that remembers which side an edge lives on.
 *
 * Both controls speak the same two ARIA patterns (a `separator` with
 * `aria-valuenow`, a button with `aria-expanded`) so a keyboard user reaches the
 * same state as a mouse user.
 *
 * 分隔条与折叠控件共用的指针拖动交互：分隔条把水平指针位移换算成宽度回调，折叠按钮记住
 * 自己的边缘在哪一侧。
 *
 * 两个控件都说同一套 ARIA 语言（带 `aria-valuenow` 的 `separator`、带 `aria-expanded` 的
 * button），键盘用户因此与鼠标用户到达同一个状态。
 *
 * @module @veren/im-ui/client/pane-drag
 */

import { useCallback, useEffect, useRef, useState } from 'react'

/** Props of {@link usePaneDrag}. / {@link usePaneDrag} 的参数。 */
export interface PaneDragOptions {
  /** The width a drag reports, in client pixels. / 拖动上报的宽度（client px）。 */
  readonly onWidth: (clientX: number) => void
  /** Fired once with the final virtual position when the interaction settles. */
  /** 交互结束时以最终虚拟位置触发一次。 */
  readonly onDone?: (clientX: number) => void
  /** Arrow-key step, in pixels. Defaults to 16 (four grid steps). / 方向键步长（px）。默认 16。 */
  readonly step?: number
}

/** What {@link usePaneDrag} hands back to the divider element. / {@link usePaneDrag} 交给分隔条元素的东西。 */
export interface PaneDragHandlers {
  readonly dragging: boolean
  readonly onPointerDown: (event: React.PointerEvent<HTMLElement>) => void
  readonly onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => void
}

/**
 * Follow one pointer drag on a divider. The pointer's position is read on every
 * move and again on release, so the pane tracks the handle even when the pointer
 * outruns the events (a fast flick, a stalled frame).
 * 在分隔条上跟随一次指针拖动。每次移动以及松开时都重新读取指针位置，因此即使指针跑过了
 * 事件（快速甩动、掉帧），窗格也始终跟着把手走。
 */
/** The refs one drag mutates, passed explicitly so the handlers stay free functions. 一次拖动会修改的 ref，显式传入使处理函数保持为自由函数。 */
interface DragRefs {
  readonly latest: React.MutableRefObject<PaneDragOptions>
  readonly active: React.MutableRefObject<boolean>
  readonly setDragging: (dragging: boolean) => void
}

/**
 * Settle one drag: clear the flag and report the final position when asked.
 * @param refs - the drag's refs.
 * @param clientX - where the pointer (or key press) ended.
 * @param commit - whether to fire `onDone`.
 */
function stopDrag(refs: DragRefs, clientX: number, commit: boolean): void {
  if (!refs.active.current) return
  refs.active.current = false
  refs.setDragging(false)
  if (commit) refs.latest.current.onDone?.(clientX)
}

/**
 * Follow the pointer for the whole window while a drag is live.
 *
 * The options travel as an argument rather than through a module-level slot, so
 * several dividers on one page never share a handler.
 * 拖动存活期间在整个窗口上跟随指针。参数以实参传入而不是走模块级槽位，因此同一页面上的多个分隔条绝不共用处理函数。
 * @param stop - the settle handler the listeners call on release.
 * @param refs - the drag's refs.
 */
function usePointerTracking(stop: (clientX: number, commit: boolean) => void, refs: DragRefs): void {
  useEffect(() => {
    const move = (event: PointerEvent): void => {
      if (refs.active.current) refs.latest.current.onWidth(event.clientX)
    }
    const up = (event: PointerEvent): void => { stop(event.clientX, false) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [stop, refs])
}

/**
 * The pointer-down handler: take the pane on the primary button only.
 * @param refs - the drag's refs.
 * @returns the React handler.
 */
function pointerDownOf(refs: DragRefs): (event: React.PointerEvent<HTMLElement>) => void {
  return (event: React.PointerEvent<HTMLElement>): void => {
    if (event.button !== 0) return
    event.preventDefault()
    refs.active.current = true
    refs.setDragging(true)
    refs.latest.current.onWidth(event.clientX)
  }
}

/**
 * Translate one key press into the width it stands for.
 *
 * Separator semantics: arrows step, Home/End jump to the edge. The drag maths
 * therefore runs unchanged for pointer and keyboard.
 * 把一次按键翻译成它代表的宽度。分隔条语义：方向键步进、Home/End 跳到边缘。指针与键盘因此共用同一套拖动换算。
 * @param event - the key event.
 * @param latest - the live options.
 */
function keyboardResize(event: React.KeyboardEvent<HTMLElement>, latest: React.MutableRefObject<PaneDragOptions>): void {
  const step = latest.current.step ?? 16
  const from = edgeOf(event.currentTarget)
  const resize = (clientX: number): void => {
    latest.current.onWidth(clientX)
    latest.current.onDone?.(clientX)
  }
  if (event.key === 'Home' || event.key === 'End') {
    event.preventDefault()
    resize(from)
    return
  }
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
  event.preventDefault()
  resize(event.key === 'ArrowLeft' ? from - step : from + step)
}

/**
 * Follow one pointer drag on a divider.
 * @param options - the live options.
 * @returns the handlers the divider binds.
 */
export function usePaneDrag(options: PaneDragOptions): PaneDragHandlers {
  const [dragging, setDragging] = useState(false)
  const latest = useRef(options)
  latest.current = options
  const active = useRef(false)
  const refs: DragRefs = { latest, active, setDragging }
  const stop = useCallback((clientX: number, commit: boolean): void => { stopDrag(refs, clientX, commit) }, [])
  usePointerTracking(stop, refs)
  const onPointerDown = useCallback(pointerDownOf(refs), [])
  const onKeyDown = useCallback((event: React.KeyboardEvent<HTMLElement>): void => { keyboardResize(event, latest) }, [])
  return { dragging, onPointerDown, onKeyDown }
}

/**
 * The position a key press stands in for: the divider's own centre. The drag
 * maths then runs unchanged for pointer and keyboard, because a divider sits
 * exactly on the edge it resizes.
 * 一次按键所代理的位置：分隔条自身的中心。分隔条正压在它所调整的那条边上，拖动算术因此
 * 对指针和键盘是同一份代码。
 */
function edgeOf(element: HTMLElement): number {
  const box = element.getBoundingClientRect()
  return box.left + box.width / 2
}
