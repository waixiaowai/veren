/**
 * The quest screens: the list with its publish form, and the detail with the
 * evidence, settlement and the actions the state allows.
 *
 * 任务屏幕：带发布表单的列表，以及带证据、结算与状态允许动作的详情。
 *
 * @module @veren/economy-ui/client/screens-quests
 */

import { useState } from 'react'
import { Button, Input } from '@deepseek-ai/dsh-client-ui-primitives'
import type { EconomyActions } from './source.ts'
import type { LicenseRow, QuestRow } from './types.ts'
import { Empty, Row, type ScreenProps, type Translate } from './screens-shared.tsx'

/** The quest list plus the publish form. 任务列表加发布表单。 */
export function QuestsScreen(props: ScreenProps): React.JSX.Element {
  return (
    <div className="economy-stack">
      <QuestRows rows={props.snapshot.quests ?? []} t={props.t} onOpen={props.actions.openQuest} />
      <PublishForm actions={props.actions} t={props.t} />
    </div>
  )
}

/** The actions one quest's state allows. 一条任务状态允许的动作。 */
function DetailActions(props: {
  readonly quest: QuestRow
  readonly actions: EconomyActions
  readonly t: Translate
  readonly summary: string
  readonly onSummary: (summary: string) => void
}): React.JSX.Element {
  const { quest, actions, t } = props
  if (quest.status === 'open') {
    return <Button variant="primary" onClick={() => { void actions.claimQuest(quest.id) }}>{t('claim')}</Button>
  }
  if (quest.status === 'claimed') {
    return (
      <div className="economy-inline">
        <Input value={props.summary} onChange={event => { props.onSummary(event.target.value) }} aria-label={t('deliverySummary')} />
        <Button variant="primary" onClick={() => { void actions.deliverQuest(quest.id, props.summary) }}>{t('deliver')}</Button>
      </div>
    )
  }
  if (quest.status === 'submitted') {
    return (
      <div className="economy-inline">
        <Button variant="primary" onClick={() => { void actions.settleQuest(quest.id, 'approved', 'meets the criteria') }}>{t('approved')}</Button>
        <Button variant="outline" onClick={() => { void actions.settleQuest(quest.id, 'refund', 'does not meet the criteria') }}>{t('refund')}</Button>
        <Button variant="outline" onClick={() => { void actions.settleQuest(quest.id, 'disputed', 'evidence is contested') }}>{t('disputed')}</Button>
      </div>
    )
  }
  if (quest.status === 'settled' || quest.status === 'refunded') return <span />
  return <Button variant="outline" onClick={() => { void actions.cancelQuest(quest.id) }}>{t('cancel')}</Button>
}

/** The quest detail: evidence, settlement and the actions the state allows. 任务详情：证据、结算与状态允许的动作。 */
export function QuestDetailScreen(props: ScreenProps): React.JSX.Element {
  const detail = props.snapshot.detail
  if (detail === undefined) return <Empty>{props.t('unavailable')}</Empty>
  const quest = detail.quest
  const [summary, setSummary] = useState('')
  return (
    <div className="economy-stack">
      <h2 className="economy-heading">{quest.title}</h2>
      <p className="economy-field">{props.t('reward')}：{String(quest.reward)} VC</p>
      <p className="economy-field">{props.t('status')}：{quest.status}</p>
      <p className="economy-field">{props.t('acceptance')}：{quest.acceptance.join('；')}</p>
      {detail.delivery !== undefined && <p className="economy-field">{props.t('summary')}：{detail.delivery.summary}</p>}
      {detail.settlement !== undefined && <p className="economy-field">{props.t('status')}：{detail.settlement.status}</p>}
      <DetailActions quest={quest} actions={props.actions} t={props.t} summary={summary} onSummary={setSummary} />
    </div>
  )
}

/** The quest rows. 任务行。 */
export function QuestRows(props: {
  readonly rows: readonly QuestRow[]
  readonly t: Translate
  readonly onOpen: (id: string) => Promise<void>
}): React.JSX.Element {
  if (props.rows.length === 0) return <Empty>{props.t('emptyQuests')}</Empty>
  return (
    <ul className="economy-list">
      {props.rows.map(row => (
        <Row key={row.id}>
          <span className="economy-title">{row.title}</span>
          <span className="economy-field">{String(row.reward)} VC · {row.status}</span>
          <Button variant="outline" onClick={() => { void props.onOpen(row.id) }}>{props.t('status')}</Button>
        </Row>
      ))}
    </ul>
  )
}

/** The license rows. 授权行。 */
export function LicenseRows(props: { readonly rows: readonly LicenseRow[]; readonly t: Translate }): React.JSX.Element {
  if (props.rows.length === 0) return <Empty>{props.t('emptyInventory')}</Empty>
  return (
    <ul className="economy-list">
      {props.rows.map(row => (
        <Row key={row.id}>
          <span className="economy-title">{row.version_id}</span>
          <span className="economy-field">{row.status} · {props.t('remaining')}：{row.remaining_uses === null ? '∞' : String(row.remaining_uses)}</span>
        </Row>
      ))}
    </ul>
  )
}

/** The publish form. 发布表单。 */
function PublishForm(props: { readonly actions: EconomyActions; readonly t: Translate }): React.JSX.Element {
  const [title, setTitle] = useState('')
  const [reward, setReward] = useState('10')
  const [acceptance, setAcceptance] = useState('')
  return (
    <form className="economy-form" onSubmit={event => {
      event.preventDefault()
      void props.actions.publishQuest({
        title, reward: Number(reward), acceptance: acceptance.split('\n').map(line => line.trim()).filter(Boolean),
      })
    }}>
      <label className="economy-field">{props.t('publishTitle')}
        <Input value={title} onChange={event => { setTitle(event.target.value) }} />
      </label>
      <label className="economy-field">{props.t('publishReward')}
        <Input value={reward} onChange={event => { setReward(event.target.value) }} />
      </label>
      <label className="economy-field">{props.t('publishAcceptance')}
        <textarea className="economy-textarea" value={acceptance} onChange={event => { setAcceptance(event.target.value) }} />
      </label>
      <Button variant="primary" type="submit">{props.t('publish')}</Button>
    </form>
  )
}
