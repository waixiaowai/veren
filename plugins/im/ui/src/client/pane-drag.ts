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
export function usePaneDrag(options: PaneDragOptions): PaneDragHandlers {
  const [dragging, setDragging] = useState(false)
  const latest = useRef(options)
  latest.current = options
  const active = useRef(false)

  const stop = useCallback((clientX: number, commit: boolean): void => {
    if (!active.current) return
    active.current = false
    setDragging(false)
    if (commit) latest.current.onDone?.(clientX)
  }, [])

  useEffect(() => {
    const move = (event: PointerEvent): void => {
      if (active.current) latest.current.onWidth(event.clientX)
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
  }, [stop])

  const onPointerDown = useCallback((event: React.PointerEvent<HTMLElement>): void => {
    if (event.button !== 0) return
    event.preventDefault()
    active.current = true
    setDragging(true)
    latest.current.onWidth(event.clientX)
  }, [])

  const onKeyDown = useCallback((event: React.KeyboardEvent<HTMLElement>): void => {
    const step = latest.current.step ?? 16
    const from = edgeOf(event.currentTarget)
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      resize(from - step)
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      resize(from + step)
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      latest.current.onWidth(from)
      latest.current.onDone?.(from)
    }

    function resize(clientX: number): void {
      latest.current.onWidth(clientX)
      latest.current.onDone?.(clientX)
    }
  }, [])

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
