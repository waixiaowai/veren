/**
 * 加载骨架：读取中显示内容形状的占位块，而不是一行"读取中"。
 *
 * 一行文字在慢网下会让页面像卡住；骨架把"正在来的东西有多大"先画出来，读者的眼睛有地方落。
 * 骨架自身 aria-hidden，容器负责把"读取中"报给读屏（`role="progressbar"` + `aria-label`）。
 * Loading skeletons: while a read is in flight the page shows the shape of the
 * content instead of the line "loading". One line of text makes a slow page look
 * stuck; a placeholder tells the reader how much is coming and gives the eye
 * somewhere to land. The skeleton is aria-hidden; the container announces the
 * loading state to screen readers (`role="progressbar"` plus `aria-label`).
 * @module @veren/postiz-ui/client/skeleton
 */

/** Props of {@link SkeletonRows}. {@link SkeletonRows} 的 props。 */
export interface SkeletonRowsProps {
  /** How many rows to draw. 画几行。 */
  readonly rows: number
  /** Whether each row carries a second, shorter line. 每行是否带一条更短的次行。 */
  readonly withMeta?: boolean
}

/**
 * Render the row skeletons.
 * @param props - the row count and whether the rows carry a meta line.
 * @returns the skeleton block.
 */
export function SkeletonRows({ rows, withMeta = true }: SkeletonRowsProps) {
  return (
    <div className="pz-skeleton" aria-hidden="true">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="pz-skeleton-row">
          <span className="pz-skeleton-line pz-skeleton-line-wide" />
          {withMeta ? <span className="pz-skeleton-line pz-skeleton-line-narrow" /> : null}
        </div>
      ))}
    </div>
  )
}

/** Props of {@link SkeletonCards}. {@link SkeletonCards} 的 props。 */
export interface SkeletonCardsProps {
  /** How many cards to draw. 画几张卡。 */
  readonly cards: number
}

/**
 * Render the card-grid skeletons (media and metrics).
 * @param props - the card count.
 * @returns the skeleton grid.
 */
export function SkeletonCards({ cards }: SkeletonCardsProps) {
  return (
    <div className="pz-skeleton pz-skeleton-grid" aria-hidden="true">
      {Array.from({ length: cards }, (_, index) => (
        <div key={index} className="pz-skeleton-card">
          <span className="pz-skeleton-line pz-skeleton-line-wide" />
          <span className="pz-skeleton-line pz-skeleton-line-narrow" />
          <span className="pz-skeleton-line pz-skeleton-line-block" />
        </div>
      ))}
    </div>
  )
}
