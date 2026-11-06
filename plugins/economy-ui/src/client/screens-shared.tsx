/**
 * Shared screen vocabulary: the props every tab receives and the row shell.
 *
 * 屏幕共用词汇：每个页签接收的 props 与行外壳。
 *
 * @module @veren/economy-ui/client/screens-shared
 */

import type { EconomyKey } from './locales.ts'
import type { EconomyActions } from './source.ts'
import type { PanelSnapshot } from './types.ts'

/** The translate seat every screen receives. 每个屏幕接收的翻译座位。 */
export type Translate = (key: EconomyKey) => string

/** The data one screen receives. 一个屏幕接收的数据。 */
export interface ScreenProps {
  readonly snapshot: PanelSnapshot
  readonly actions: EconomyActions
  readonly t: Translate
}

/** A one-line list row. 一行列表。 */
export function Row(props: { readonly children: React.ReactNode }): React.JSX.Element {
  return <li className="economy-row">{props.children}</li>
}

/** The empty notice a screen owns. 由屏幕自己负责的空态提示。 */
export function Empty(props: { readonly children: React.ReactNode }): React.JSX.Element {
  return <p className="page-empty">{props.children}</p>
}
