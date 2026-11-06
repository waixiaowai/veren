/**
 * The sidebar icon: a calendar card with a publishing arrow, drawn with
 * `currentColor` so it follows the active theme and the sidebar's own tint.
 *
 * 侧栏图标：带发布箭头的日历卡片，用 `currentColor` 绘制，因此跟随当前主题与侧栏自身的色调。
 *
 * @module @veren/postiz-ui/client/icon
 */

/**
 * Render the sidebar entry's icon.
 * @returns the 16px icon.
 */
export function ContentScheduleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="2" y="3.5" width="12" height="10" rx="2" stroke="currentColor" strokeWidth="1.2" />
      <path d="M2 6.5h12" stroke="currentColor" strokeWidth="1.2" />
      <path d="M5 2v3M11 2v3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M5.5 10.5h3.5M8 9l1.6 1.5L8 12" stroke="currentColor" strokeWidth="1.2"
        strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
