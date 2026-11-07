/**
 * 网格级拖放：用**原生监听器**挂在网格节点上，只挂一次（回调走 ref 取最新值）。
 *
 * 合成 onDrop 在"落点是被拖卡片的兄弟卡片里的 badge/按钮"时并不总是触发；原生 drop
 * 一定到。监听器不能在每次渲染时重挂——拖拽过程中状态更新会引起重渲染，重挂的空窗
 * 正好会吞掉 drop（实测 prevented=false = 监听器当时不在）。因此这里 effect 只跑一次，
 * 最新回调从 ref 读。
 * Grid-level drop through **native listeners** on the grid node, attached exactly
 * once (the callbacks come from a ref holding the latest values). A synthetic
 * onDrop does not always fire when the drop lands on a badge or button inside a
 * sibling card, while a native drop always arrives; and the listeners must not be
 * re-attached on every render — a drag updates state, the re-render would leave a
 * window with no listener and swallow the drop (measured: prevented=false means the
 * listener was absent at that instant). So the effect runs once and reads the latest
 * callbacks from a ref.
 * @module @veren/postiz-ui/client/week-drop
 */
import { useEffect, useRef } from 'react'
import type { WeekDragState } from './week-drag-state.ts'

/** 一次投放需要的回调 / the callbacks one drop needs */
interface DropCallbacks {
  readonly move: (rowId: string, day: string) => void
  readonly drag: WeekDragState
}

/** 事件落在哪一列（落点可能是卡片或卡片里的按钮）/ which column an event landed in */
function columnOf(target: EventTarget | null): HTMLElement | undefined {
  if (!(target instanceof HTMLElement)) return undefined
  return target.closest('.pz-week-col') ?? undefined
}

/**
 * 把拖放监听器绑到网格节点（只绑一次）。
 * @param move - 投放后执行的改期（行 id + 目标日）
 * @param drag - 拖拽的瞬时状态（悬停高亮与清态）
 * @returns 需要挂到网格 div 上的 ref
 */
export function useGridDrop(move: (rowId: string, day: string) => void, drag: WeekDragState) {
  const ref = useRef<HTMLDivElement | null>(null)
  const latest = useRef<DropCallbacks>({ move, drag })
  latest.current = { move, drag }
  useEffect(() => {
    const node = ref.current
    if (node === null) return undefined
    const detach = bindDrop(node, latest)
    return detach
  }, [])
  return ref
}

/**
 * 把三个原生监听器绑到节点，返回解绑函数。
 * Binds the three native listeners to the node and answers the detach function.
 * @param node - the grid element
 * @param latest - a ref holding the latest callbacks
 * @returns the detach function
 */
function bindDrop(node: HTMLDivElement, latest: { current: DropCallbacks }): () => void {
  const onDragOver = (event: DragEvent): void => {
    const column = columnOf(event.target)
    if (column === undefined) return
    event.preventDefault()
    if (event.dataTransfer !== null) event.dataTransfer.dropEffect = 'move'
    latest.current.drag.overDaySet(column.dataset.day ?? '')
  }
  const onDragLeave = (): void => { latest.current.drag.overDayClear() }
  const onDrop = (event: DragEvent): void => {
    event.preventDefault()
    const column = columnOf(event.target)
    const dragged = event.dataTransfer?.getData('text/plain') ?? ''
    if (column === undefined || dragged.length === 0) return
    latest.current.move(dragged, column.dataset.day ?? '')
  }
  node.addEventListener('dragover', onDragOver)
  node.addEventListener('dragleave', onDragLeave)
  node.addEventListener('drop', onDrop)
  return () => {
    node.removeEventListener('dragover', onDragOver)
    node.removeEventListener('dragleave', onDragLeave)
    node.removeEventListener('drop', onDrop)
  }
}
