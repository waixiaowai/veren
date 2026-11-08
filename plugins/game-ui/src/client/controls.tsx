/**
 * The small shared pieces every tab body uses: the localized copy signature, one
 * action runner, table headers, sections, fields and the honest error line.
 *
 * 每个页签主体共用的小件：本地化文案签名、一个动作执行器、表头、区块、字段与如实的错误行。
 *
 * @module @veren/game-ui/client/controls
 */

import type { GameKey } from './locales.ts'

/** The copy one panel reads; a dictionary lookup that cannot miss a key, with `{name}` parameters. 面板读取的文案；不会漏键且支持 `{name}` 参数的词典查询。 */
export type PanelCopy = (key: GameKey, params?: Readonly<Record<string, string | number>>) => string

/** Run one write and report its outcome, refreshing the panel afterwards; resolves to the server data, or null on refusal. 执行一次写入并报告结果，随后刷新面板；成功返回服务端数据，被拒绝返回 null。 */
export type RunAction = (action: () => Promise<unknown>, done: GameKey) => Promise<unknown | null>

/** One status line: a success or the server's own refusal. 一行状态：成功或服务端自己的拒绝。 */
export interface ActionNotice {
  readonly ok: boolean
  readonly text: string
}

/** The stable code one thrown value carries, when it carries one. 抛出的值携带的稳定错误码（如有）。 */
function codeOf(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string') return error.code
  return 'GAME_CLIENT'
}

/**
 * Describe one refusal. A gateway error carries the server's stable code, which is
 * shown verbatim so a failure is never mistaken for a success.
 *
 * 描述一次拒绝。网关错误携带服务端稳定错误码，原样显示，使失败绝不会被误认为成功。
 * @param t - the panel copy.
 * @param error - the thrown value.
 * @returns the status line.
 */
export function refusalOf(t: PanelCopy, error: unknown): ActionNotice {
  const message = error instanceof Error ? error.message : String(error)
  return { ok: false, text: `${t('errorPrefix')}: ${codeOf(error)} — ${message}` }
}

/** One table header cell. 一个表头单元。 */
export function Th({ children }: { readonly children: string }): React.JSX.Element {
  return <th>{children}</th>
}

/** One titled block of a tab body. 页签主体里一个有标题的区块。 */
export function Section(props: { readonly title: string; readonly children: React.ReactNode }): React.JSX.Element {
  return (
    <section className="game-section">
      <h3 className="game-subhead">{props.title}</h3>
      {props.children}
    </section>
  )
}

/** One empty line a tab owns. 页签自己负责的一条空态行。 */
export function EmptyLine(props: { readonly text: string }): React.JSX.Element {
  return <p className="game-muted">{props.text}</p>
}

/** One labelled inline field. 一个带标签的内联字段。 */
export function Field(props: {
  readonly label: string
  readonly children: React.ReactNode
}): React.JSX.Element {
  return (
    <label className="game-field">
      <span className="game-field-label">{props.label}</span>
      {props.children}
    </label>
  )
}
