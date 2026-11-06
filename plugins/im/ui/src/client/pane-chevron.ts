/**
 * The fold chevron's geometry: which way it points for a given pane and state.
 *
 * A pane's toggle must read as "click me and I travel that way". An expanded
 * pane folds toward its own edge (the room list leftwards, the info rail
 * rightwards); a folded pane expands back the other way. The state alone cannot
 * say that — the left pane and the right rail fold in opposite directions, so
 * the pane's fold direction is part of the answer.
 *
 * 折叠箭头的几何：给定窗格与状态时箭头朝哪边。
 *
 * 窗格上的开关必须读作「点我，我就往那边去」。展开的窗格朝自己的边缘收起（房间列表向左、信息栏
 * 向右），收起的窗格则向反方向展开。只凭状态说不出这件事——左栏与右栏的折叠方向相反，所以
 * 窗格的折叠方向也是答案的一部分。
 *
 * @module @veren/im-ui/client/pane-chevron
 */

/** Which edge a pane folds toward when it collapses. / 窗格收起时所去的边缘。 */
export type FoldDirection = 'left' | 'right'

/** SVG path data of the left-pointing chevron. / 朝左箭头的 SVG 路径。 */
const CHEVRON_LEFT = 'M10 4L6 8l4 4'

/** SVG path data of the right-pointing chevron. / 朝右箭头的 SVG 路径。 */
const CHEVRON_RIGHT = 'M6 4l4 4-4 4'

/**
 * The chevron path one fold toggle shows.
 * @param fold - the edge the pane collapses toward. 窗格收起时所去的边缘。
 * @param collapsed - whether the pane is currently folded away. 窗格当前是否已收起。
 * @returns SVG path data for a chevron pointing the way the next click travels.
 *          指向下一次点击所去方向的箭头 SVG 路径。
 */
export function chevronPath(fold: FoldDirection, collapsed: boolean): string {
  // 展开时朝折叠方向指；收起时朝回来的方向指。Expanded points to the fold
  // edge; collapsed points back to where the pane will reappear.
  const pointsLeft = fold === 'left' ? !collapsed : collapsed
  return pointsLeft ? CHEVRON_LEFT : CHEVRON_RIGHT
}
