/**
 * The display primitives: avatar, status chip, tag, stat and skeleton.
 *
 * These are the atoms that make a content list look like a community rather than a
 * table of strings: a face, a type mark, a subject, a count. Each takes a token and
 * a semantic tone — no component picks its own colour or size.
 *
 * 展示型基础件：头像、状态标记、标签、计数与骨架。
 *
 * 这些正是让内容列表看起来像社区而不是一串字符串的原子：一张脸、一个类型标记、一个主题、一个计数。每个只接收令牌与语义
 * 色调——组件不自己挑颜色或尺寸。
 *
 * @module @veren/forum-ui/client/display
 */

import type { ReactNode } from 'react'
import { Icon, type IconName } from './icons.tsx'

/** How many avatar tints exist; the hash picks one so a member keeps their face. 头像底色的档数；哈希取一档，成员的脸就稳定了。 */
const AVATAR_VARIANTS = 5

/**
 * A member avatar: initials on a stable tint, not a broken image.
 *
 * The API carries no avatar URL, and ui.md §7 still requires a fallback rather than a
 * blank circle. Initials are that fallback made visible; the tint is derived from the
 * name so the same member is recognisable across rows without storing anything.
 * 成员头像：在稳定底色上的首字母，而不是坏图。
 *
 * 接口没有头像地址，ui.md §7 仍要求回退而不是空圆。首字母就是把回退显示出来；底色由名字推导，于是同一位成员在各行里都
 * 可辨认，而且不需要存储任何东西。
 * @param props - the display name and the token size.
 * @returns the avatar.
 */
export function Avatar(props: { readonly name: string; readonly size?: 'sm' | 'md' | 'lg' }) {
  const variant = avatarVariantOf(props.name)
  return (
    <span className={`forum-avatar is-${props.size ?? 'md'} is-v${String(variant)}`} aria-hidden="true">
      {initialOf(props.name)}
    </span>
  )
}

/**
 * A small status chip: pinned, recommended, question, solved, bounty, unread.
 *
 * Status must never be colour-only (ui.md §5), so every chip carries a word; the icon
 * only accelerates recognition for the reader who scans shapes first.
 * 小状态标记：置顶、推荐、问答、已解决、悬赏、未读。
 *
 * 状态不得只靠颜色（ui.md §5），因此每个标记都带字；图标只是加速那些先扫形状的读者。
 * @param props - the tone, the optional icon and the word.
 * @returns the chip.
 */
export function Chip(props: {
  readonly tone?: 'neutral' | 'primary' | 'success' | 'warning' | 'info' | 'danger'
  readonly icon?: IconName
  readonly children: ReactNode
}) {
  return (
    <span className={`forum-chip is-${props.tone ?? 'neutral'}`}>
      {props.icon === undefined ? null : <Icon name={props.icon} size={12} />}
      {props.children}
    </span>
  )
}

/**
 * A subject tag, prefixed with a hash so it reads as a subject rather than an action.
 * 主题标签，带井号前缀，读起来是主题而不是动作。
 * @param props - the tag text.
 * @returns the tag.
 */
export function Tag(props: { readonly children: ReactNode }) {
  return <span className="forum-tag"><Icon name="hash" size={11} />{props.children}</span>
}

/**
 * One count with its icon, e.g. replies, views or likes.
 * 一个带图标的计数，例如回复、浏览或点赞。
 * @param props - the glyph, the value and the accessible label.
 * @returns the stat.
 */
export function Stat(props: { readonly icon: IconName; readonly value: number; readonly label: string }) {
  return (
    <span className="forum-stat" title={`${props.label}: ${String(props.value)}`}>
      <Icon name={props.icon} size={14} />
      <span className="forum-stat-value">{props.value}</span>
      <span className="sr-only">{props.label} {props.value}</span>
    </span>
  )
}

/**
 * A skeleton block: the loading state's shape, not its spinner.
 *
 * ui.md §4 and pages.md §5 both require the layout not to jump when data arrives, so
 * the skeleton is sized by the same classes as the real rows.
 * 骨架块：加载态的形状，而不是它的转圈。
 *
 * ui.md §4 与 pages.md §5 都要求数据到达时不跳布局，因此骨架与真实行用同一套类名定尺寸。
 * @param props - the shape variant and an optional width.
 * @returns the skeleton block.
 */
export function Skeleton(props: { readonly variant?: 'line' | 'title' | 'avatar' | 'card' }) {
  return <span className={`forum-skeleton is-${props.variant ?? 'line'}`} aria-hidden="true" />
}

/**
 * The deterministic avatar tint for one name.
 * 一个名字对应的确定性头像底色档。
 * @param name - the display name.
 * @returns a zero-based variant index.
 */
export function avatarVariantOf(name: string): number {
  let hash = 0
  for (const character of name) hash = (hash * 31 + character.codePointAt(0)!) % 997
  return hash % AVATAR_VARIANTS
}

/**
 * The first character of a name, or a dot for an empty one.
 * @param name - the display name.
 * @returns the placeholder character.
 */
function initialOf(name: string): string {
  const trimmed = name.trim()
  return trimmed === '' ? '·' : trimmed.slice(0, 1).toUpperCase()
}
