/**
 * The two affordances a resizable workspace edge carries: a drag divider that
 * reports widths, and a button that folds the pane away entirely.
 *
 * Both are absolutely positioned by the workspace, so the pointer target and the
 * visual seam stay the same place while a pane opens and closes.
 *
 * 可调节的工作区边缘带两个控件：上报宽度的拖动分隔条，以及把窗格整个收起的按钮。
 *
 * 两者都由工作区绝对定位，窗格开关时指针热区与视觉接缝因此始终是同一处。
 *
 * @module @veren/im-ui/client/pane-controls
 */

import type { CSSProperties } from 'react'
import { chevronPath, type FoldDirection } from './pane-chevron.ts'
import { usePaneDrag } from './pane-drag.ts'

/** Props of {@link PaneDivider}. / {@link PaneDivider} 的参数。 */
export interface PaneDividerProps {
  /** Accessible name of the separator, e.g. "拖动调整会话列表宽度". */
  /** 分隔条的无障碍名称，例如「拖动调整会话列表宽度」。 */
  readonly label: string
  readonly width: number
  readonly min: number
  readonly max: number
  /** Where the handle sits on the workspace box. / 把手在工作区盒子上的位置。 */
  readonly placement: CSSProperties
  readonly onWidth: (clientX: number) => void
  readonly onDone: (clientX: number) => void
}

/**
 * The vertical handle between two panes. Pointer-draggable and arrow-keyable;
 * the browser keeps the handle's own 12px target while the visible seam stays
 * one hairline.
 * 两栏之间的竖向把手。可拖动也可用方向键调整；浏览器保留把手 12px 的热区，可见接缝仍是
 * 一根细线。
 */
export function PaneDivider(props: PaneDividerProps): React.JSX.Element {
  const drag = usePaneDrag({ onWidth: props.onWidth, onDone: props.onDone })
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={props.label}
      aria-valuenow={Math.round(props.width)}
      aria-valuemin={props.min}
      aria-valuemax={props.max}
      tabIndex={0}
      style={props.placement}
      className={drag.dragging ? 'im-split im-split-dragging' : 'im-split'}
      onPointerDown={drag.onPointerDown}
      onKeyDown={drag.onKeyDown}
    />
  )
}

/** Props of {@link PaneCollapseButton}. / {@link PaneCollapseButton} 的参数。 */
export interface PaneCollapseButtonProps {
  readonly label: string
  readonly collapsed: boolean
  /** The edge this pane folds toward when it collapses. / 窗格收起时所去的边缘。 */
  readonly fold: FoldDirection
  /** Where the button sits on the workspace box. / 按钮在工作区盒子上的位置。 */
  readonly placement: CSSProperties
  readonly onClick: () => void
}

/**
 * The fold toggle on a pane's inner edge. Its chevron points the way the pane
 * will travel on the next click: toward the pane's own edge while it is open,
 * back toward the workspace while it is folded. The room list and the info rail
 * fold in opposite directions, so the direction comes from the caller rather
 * than from the collapsed flag alone.
 * 窗格内侧边上的折叠开关。箭头指向下一次点击后窗格将去的方向：展开时朝窗格自己的边缘，收起时
 * 朝回工作区。房间列表与信息栏的折叠方向相反，因此方向由调用方给出，而不只看收起标志。
 */
export function PaneCollapseButton(props: PaneCollapseButtonProps): React.JSX.Element {
  return (
    <button
      type="button"
      className="im-rail-toggle"
      aria-label={props.label}
      aria-expanded={!props.collapsed}
      title={props.label}
      style={props.placement}
      onClick={props.onClick}
    >
      <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
        <path
          d={chevronPath(props.fold, props.collapsed)}
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  )
}
