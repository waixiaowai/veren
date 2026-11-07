/**
 * The founder view: one read-only screen over every account, quest, settlement and
 * usage row, with the audit count that proves the look was recorded.
 *
 * It needs no acting subject — the point of the screen is to see the whole
 * ecosystem at once — and it has no write controls at all.
 *
 * 创始人视图：一屏只读展示全部账户、任务、结算与用量行，并显示已记录的审计次数。它不需要执行主体——
 * 这一屏的意义就是一次看全生态——并且没有任何写控件。
 *
 * @module @veren/economy-ui/client/screens-god
 */

import { useEffect, useState } from 'react'
import type { GodView } from './types.ts'
import type { Translate } from './screens-shared.tsx'

/** Props of the founder screen. 创始人屏幕的 props。 */
export interface GodScreenProps {
  readonly loadGodView: () => Promise<GodView>
  readonly t: Translate
}

/** Render one map of counts as `key ×count` rows. 把计数表渲染成 `键 ×数量` 的行。 */
function CountRows(props: { readonly counts: Readonly<Record<string, number>> }): React.JSX.Element {
  return (
    <ul className="economy-list">
      {Object.entries(props.counts).map(([key, count]) => (
        <li key={key} className="economy-row"><span>{key}</span><span>{String(count)}</span></li>
      ))}
    </ul>
  )
}

/** The three headline totals. 三个 headline 总量。 */
function Totals(props: { readonly view: GodView; readonly t: Translate }): React.JSX.Element {
  return (
    <ul className="economy-list">
      <li className="economy-row"><span>{props.t('godSupply')}</span><span>{String(props.view.supply)}</span></li>
      <li className="economy-row"><span>{props.t('godRecycle')}</span><span>{String(props.view.recycle)}</span></li>
      <li className="economy-row"><span>{props.t('godAudit')}</span><span>{String(props.view.auditRows)}</span></li>
    </ul>
  )
}

/** The account list. 账户列表。 */
function AccountList(props: { readonly accounts: GodView['accounts']; readonly t: Translate }): React.JSX.Element {
  return (
    <>
      <h3>{props.t('godAccounts')}</h3>
      <ul className="economy-list">
        {props.accounts.map(account => (
          <li key={`${account.ownerKind}:${account.ownerId}`} className="economy-row">
            <span>{account.ownerId}（{account.controllerId}）</span>
            <span>{account.available} + {account.held} VC</span>
          </li>
        ))}
      </ul>
    </>
  )
}

/** The usage list. 用量列表。 */
function UsageList(props: { readonly usage: GodView['usage']; readonly t: Translate }): React.JSX.Element {
  return (
    <>
      <h3>{props.t('godUsage')}</h3>
      <p className="page-hint">
        {props.t('godUsageRows')}：reported {props.usage.reportedRows} / unreported {props.usage.unreportedRows}
      </p>
      <ul className="economy-list">
        {props.usage.byPerson.map(person => (
          <li key={person.personId} className="economy-row">
            <span>{person.personId}</span>
            <span>{person.outputTokens} tok · {person.sessions} 会话 · {person.reported ? 'reported' : 'unreported'}</span>
          </li>
        ))}
      </ul>
    </>
  )
}

/** The founder view body. 创始人视图主体。 */
export function GodScreen(props: GodScreenProps): React.JSX.Element {
  const [view, setView] = useState<GodView | undefined>(undefined)
  const [failure, setFailure] = useState('')
  const load = (): void => {
    setFailure('')
    void props.loadGodView().then(setView).catch((error: unknown) => {
      setFailure(error instanceof Error ? error.message : String(error))
    })
  }
  useEffect(load, [props.loadGodView])
  if (failure !== '') return <p className="page-error" role="alert">{props.t('godFailed')}：{failure}</p>
  if (view === undefined) return <div className="economy-loading" role="progressbar">{props.t('godLoading')}</div>
  return (
    <div className="economy-screen">
      <h2 className="economy-screen-title">{props.t('godTitle')}</h2>
      <p className="page-hint">{props.t('godIntro')}</p>
      <Totals view={view} t={props.t} />
      <AccountList accounts={view.accounts} t={props.t} />
      <h3>{props.t('godQuests')}</h3>
      <CountRows counts={view.quests} />
      <p className="page-hint">
        {props.t('godSettlements')}：paid {view.settlements.paid} / refunded {view.settlements.refunded}
        {' / '}disputed {view.settlements.disputed} / total {view.settlements.total}
      </p>
      <p className="page-hint">
        {props.t('godMarket')}：listings {view.listings} / orders {view.orders}
        {' / '}licenses {view.licenses} / consumptions {view.consumptions}
      </p>
      <UsageList usage={view.usage} t={props.t} />
    </div>
  )
}
