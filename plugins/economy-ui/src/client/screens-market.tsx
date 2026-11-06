/**
 * The market screen and the production workspace: listings to buy, orders to
 * fund and review, and the draft form.
 *
 * 市场屏幕与生产工作区：可购买的目录、可资助与审核的生产单，以及草稿表单。
 *
 * @module @veren/economy-ui/client/screens-market
 */

import { useState } from 'react'
import { Button, Input } from '@deepseek-ai/dsh-client-ui-primitives'
import type { EconomyActions } from './source.ts'
import type { CraftRow } from './types.ts'
import { Empty, Row, type ScreenProps, type Translate } from './screens-shared.tsx'
import { LicenseRows } from './screens-quests.tsx'

/** The market list. 市场列表。 */
export function MarketScreen(props: ScreenProps): React.JSX.Element {
  const rows = props.snapshot.market ?? []
  if (rows.length === 0) return <Empty>{props.t('emptyMarket')}</Empty>
  return (
    <ul className="economy-list">
      {rows.map(row => (
        <Row key={row.id}>
          <span className="economy-title">{row.title}</span>
          <span className="economy-field">{row.kind} · {String(row.price)} VC</span>
          <Button variant="primary" onClick={() => { void props.actions.buyListing(row.id) }}>{props.t('buy')}</Button>
        </Row>
      ))}
    </ul>
  )
}

/** The production workspace: orders, licenses and the draft form. 生产工作区：生产单、授权与草稿表单。 */
export function CraftScreen(props: ScreenProps): React.JSX.Element {
  const rows = props.snapshot.crafts ?? []
  return (
    <div className="economy-stack">
      {rows.length === 0
        ? <Empty>{props.t('emptyCraft')}</Empty>
        : <CraftRows rows={rows} actions={props.actions} t={props.t} />}
      <LicenseRows rows={props.snapshot.licenses ?? []} t={props.t} />
      <CraftForm actions={props.actions} t={props.t} />
    </div>
  )
}

/** The production rows with their state actions. 生产行及其状态动作。 */
function CraftRows(props: {
  readonly rows: readonly CraftRow[]
  readonly actions: EconomyActions
  readonly t: Translate
}): React.JSX.Element {
  return (
    <ul className="economy-list">
      {props.rows.map(row => (
        <Row key={row.id}>
          <span className="economy-title">{row.title}</span>
          <span className="economy-field">{row.kind} · {row.status} · {String(row.price)} VC</span>
          {row.status === 'draft' && <Button variant="primary" onClick={() => { void props.actions.fundCraft(row.id) }}>{props.t('fundCraft')}</Button>}
          {(row.status === 'funded' || row.status === 'testing') && (
            <Button variant="outline" onClick={() => { void props.actions.advanceCraft(row.id) }}>{props.t('advanceCraft')}</Button>
          )}
          {row.status === 'review' && <Button variant="primary" onClick={() => { void props.actions.reviewCraft(row.id) }}>{props.t('reviewCraft')}</Button>}
        </Row>
      ))}
    </ul>
  )
}

/** The production draft form. 生产草稿表单。 */
function CraftForm(props: { readonly actions: EconomyActions; readonly t: Translate }): React.JSX.Element {
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<'tool' | 'skill'>('tool')
  const [price, setPrice] = useState('10')
  const [evidence, setEvidence] = useState('spec passed')
  return (
    <form className="economy-form" onSubmit={event => {
      event.preventDefault()
      void props.actions.createCraft({
        title, kind, price: Number(price), evidence: evidence.split('\n').map(line => line.trim()).filter(Boolean),
      })
    }}>
      <label className="economy-field">{props.t('craftTitle')}
        <Input value={title} onChange={event => { setTitle(event.target.value) }} />
      </label>
      <label className="economy-field">{props.t('craftKind')}
        <select className="economy-select" value={kind} onChange={event => { setKind(event.target.value === 'skill' ? 'skill' : 'tool') }}>
          <option value="tool">tool</option>
          <option value="skill">skill</option>
        </select>
      </label>
      <label className="economy-field">{props.t('craftPrice')}
        <Input value={price} onChange={event => { setPrice(event.target.value) }} />
      </label>
      <label className="economy-field">{props.t('craftEvidence')}
        <textarea className="economy-textarea" value={evidence} onChange={event => { setEvidence(event.target.value) }} />
      </label>
      <Button variant="primary" type="submit">{props.t('createCraft')}</Button>
    </form>
  )
}
