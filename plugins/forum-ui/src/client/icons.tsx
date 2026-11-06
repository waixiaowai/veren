/**
 * The forum's line-icon set: one tiny inline SVG family, sized 16 by default.
 *
 * ui.md §7 asks for linear icons on a 16/20/24 ladder with a consistent stroke and
 * `currentColor`, and forbids emoji as icons. Keeping the whole family here means a
 * component never invents a glyph and every icon follows the theme by inheritance.
 *
 * 论坛的线性图标集：一套极小的内联 SVG，默认 16px。
 *
 * ui.md §7 要求 16/20/24 三档、线宽一致、颜色继承 `currentColor` 的线性图标，并禁止 emoji 充当图标。把整套放在这里意味着
 * 组件不会临时发明字形，而每个图标都靠继承跟随主题。
 *
 * @module @veren/forum-ui/client/icons
 */

import type { ReactNode } from 'react'

/** Every icon the interface can draw. 界面可绘制的每个图标。 */
export type IconName =
  | 'reply' | 'eye' | 'like' | 'clock' | 'tag' | 'fire'
  | 'users' | 'mail' | 'arrow-left' | 'pin' | 'check' | 'chevron-right' | 'hash' | 'sparkles'

/**
 * One icon, drawn with `currentColor` and hidden from assistive technology by default.
 *
 * An icon that carries meaning on its own (an icon-only button) gets its accessible
 * name from the button, not from the path — so decorative paths stay `aria-hidden`.
 * 一个用 `currentColor` 绘制、默认对辅助技术隐藏的图标。
 *
 * 单独承载语义的图标（纯图标按钮）从按钮取可访问名称而不是从路径取，因此路径保持 `aria-hidden`。
 * @param props - which glyph and its pixel size.
 * @returns the inline SVG.
 */
export function Icon(props: { readonly name: IconName; readonly size?: number }) {
  const size = props.size ?? 16
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor"
      strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {PATHS[props.name]}
    </svg>
  )
}

/** The path data, one entry per icon. 路径数据，每个图标一条。 */
const PATHS: Readonly<Record<IconName, ReactNode>> = {
  reply: <><path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z" /></>,
  eye: <><path d="M1.5 8s2.3-4 6.5-4 6.5 4 6.5 4-2.3 4-6.5 4S1.5 8 1.5 8Z" /><circle cx="8" cy="8" r="1.8" /></>,
  like: <><path d="M5.5 14V7l3-4.5c.9 0 1.6.8 1.3 1.7L9 7h3.2c.9 0 1.5.8 1.3 1.6l-1 4.3c-.1.6-.7 1.1-1.3 1.1H5.5Z" /><path d="M5.5 7H2.5v7h3" /></>,
  clock: <><circle cx="8" cy="8" r="6" /><path d="M8 4.5V8l2.5 1.5" /></>,
  tag: <><path d="M2.5 2.5h5l6 6-5 5-6-6v-5Z" /><circle cx="5.2" cy="5.2" r="1" /></>,
  fire: <><path d="M8 14c2.8 0 4.5-1.8 4.5-4.2C12.5 6.5 10.5 5 9.2 2.5c-.3 2-1.6 3.1-2.4 4-.9.9-2.3 2.1-2.3 4C4.5 12.3 5.6 14 8 14Z" /></>,
  users: <><circle cx="6" cy="5" r="2.2" /><path d="M2 13.5c0-2.2 1.8-3.6 4-3.6s4 1.4 4 3.6" /><path d="M11 3.6a2 2 0 0 1 0 3.8M12.5 13.5c0-1.6-.6-2.7-1.6-3.3" /></>,
  mail: <><rect x="1.8" y="3.5" width="12.4" height="9" rx="1.6" /><path d="m2.5 4.5 5.5 4.2 5.5-4.2" /></>,
  'arrow-left': <><path d="M13 8H3M7 4 3 8l4 4" /></>,
  pin: <><path d="M9.5 2.5 13 6l-2 1-1.5 4L6 7.5 3 10.5 5.5 13 8.5 10 5 6.5l4-1 1-3Z" /></>,
  check: <><path d="m3 8.5 3 3 7-7" /></>,
  'chevron-right': <><path d="m6 3.5 4.5 4.5L6 12.5" /></>,
  hash: <><path d="M6 2.5 4.5 13.5M11 2.5 9.5 13.5M2.5 6h11M2 10h11" /></>,
  sparkles: <><path d="M8 2.5 9.2 6l3.5 1.2L9.2 8.4 8 12l-1.2-3.6L3.3 7.2 6.8 6 8 2.5Z" /><path d="M12.5 11.5 13 13l1.5.5L13 14l-.5 1.5L12 14l-1.5-.5L12 13l.5-1.5Z" /></>,
}
