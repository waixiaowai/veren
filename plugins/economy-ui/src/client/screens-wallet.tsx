/**
 * The home, wallet and policy screens: money and token facts side by side, the
 * allowance editor, the published parameters and the health snapshot.
 *
 * 首页、钱包与政策屏幕：金额与 token 事实并列、额度编辑器、已发布参数与健康快照。
 *
 * @module @veren/economy-ui/client/screens-wallet
 */

import { useState } from 'react'
import { Button, Input } from '@deepseek-ai/dsh-client-ui-primitives'
import type { EconomyActions } from './source.ts'
import type { BudgetRow, PolicyRow } from './types.ts'
import { Empty, type ScreenProps, type Translate } from './screens-shared.tsx'
import { LicenseRows, QuestRows } from './screens-quests.tsx'

/** The home screen: budget, open quests and licenses. 首页：预算、公开任务与授权。 */
export function HomeScreen(props: ScreenProps): React.JSX.Element {
  const overview = props.snapshot.overview
  if (overview === undefined) return <Empty>{props.t('unavailable')}</Empty>
  return (
    <div className="economy-stack">
      <BudgetSummary budget={overview.budget} t={props.t} />
      <section>
        <h2 className="economy-heading">{props.t('tabQuests')}</h2>
        <QuestRows rows={overview.quests} t={props.t} onOpen={props.actions.openQuest} />
      </section>
      <section>
        <h2 className="economy-heading">{props.t('rights')}</h2>
        <LicenseRows rows={overview.licenses} t={props.t} />
      </section>
    </div>
  )
}

/** The wallet screen: budget, allowance editor and licenses. 钱包：预算、额度编辑与授权。 */
export function WalletScreen(props: ScreenProps): React.JSX.Element {
  const wallet = props.snapshot.wallet
  if (wallet === undefined) return <Empty>{props.t('unavailable')}</Empty>
  return (
    <div className="economy-stack">
      <BudgetSummary budget={wallet} t={props.t} />
      <AllowanceForm actions={props.actions} t={props.t} allowance={wallet.allowance} />
      <LicenseRows rows={props.snapshot.licenses ?? []} t={props.t} />
    </div>
  )
}

/** The policy screen: published parameters, health and the editor. 政策：已发布参数、健康与编辑器。 */
export function PolicyScreen(props: ScreenProps): React.JSX.Element {
  const policy = props.snapshot.policy
  if (policy === undefined) return <Empty>{props.t('unavailable')}</Empty>
  return (
    <div className="economy-stack">
      <PolicySummary policy={policy} t={props.t} />
      <PolicyForm actions={props.actions} t={props.t} policy={policy} />
    </div>
  )
}

/** The budget summary: VC and tokens side by side, never converted. 预算摘要：VC 与 token 并列，绝不换算。 */
export function BudgetSummary(props: { readonly budget: BudgetRow; readonly t: Translate }): React.JSX.Element {
  const usage = props.budget.usage
  const tokens = usage.usage.uncachedInputTokens + usage.usage.outputTokens
    + usage.usage.cacheReadTokens + usage.usage.cacheWriteTokens
  return (
    <section className="economy-card">
      <p className="economy-field">{props.t('vcLimit')}：{props.budget.allowance === null ? '—' : String(props.budget.allowance.vcLimit)} VC</p>
      <p className="economy-field">{props.t('tokenLimit')}：{props.budget.allowance === null ? '—' : String(props.budget.allowance.modelTokenLimit)}</p>
      <p className="economy-field">{props.t('tokensUsed')}：{usage.reported ? String(tokens) : props.t('notReported')}</p>
    </section>
  )
}

/** The allowance form. 额度表单。 */
function AllowanceForm(props: {
  readonly actions: EconomyActions
  readonly t: Translate
  readonly allowance: BudgetRow['allowance']
}): React.JSX.Element {
  const [limit, setLimit] = useState(String(props.allowance?.vcLimit ?? 100))
  const [above, setAbove] = useState(String(props.allowance?.requiresApprovalAbove ?? 30))
  return (
    <form className="economy-form" onSubmit={event => {
      event.preventDefault()
      void props.actions.saveAllowance({ vcLimit: Number(limit), approvalAbove: Number(above) })
    }}>
      <label className="economy-field">{props.t('vcLimit')}
        <Input value={limit} onChange={event => { setLimit(event.target.value) }} />
      </label>
      <label className="economy-field">{props.t('approvalAbove')}
        <Input value={above} onChange={event => { setAbove(event.target.value) }} />
      </label>
      <Button variant="primary" type="submit">{props.t('saveAllowance')}</Button>
    </form>
  )
}

/** The policy summary. 政策摘要。 */
export function PolicySummary(props: { readonly policy: PolicyRow; readonly t: Translate }): React.JSX.Element {
  const { parameters, health } = props.policy
  return (
    <section className="economy-card">
      <p className="economy-field">{props.t('policyFee')}：{String(parameters.market_fee_bps)}</p>
      <p className="economy-field">{props.t('policyCraftFee')}：{String(parameters.craft_review_fee)} VC</p>
      <p className="economy-field">{props.t('supply')}：{String(health.supply)} VC</p>
      <p className="economy-field">{props.t('recycle')}：{String(health.recycleBalance)} VC</p>
      <p className="economy-field">{props.t('tokensUsed')}：{String(health.modelTokens)}</p>
    </section>
  )
}

/** The policy form. 政策表单。 */
function PolicyForm(props: { readonly actions: EconomyActions; readonly t: Translate; readonly policy: PolicyRow }): React.JSX.Element {
  const [fee, setFee] = useState(String(props.policy.parameters.market_fee_bps))
  const [craftFee, setCraftFee] = useState(String(props.policy.parameters.craft_review_fee))
  const [starter, setStarter] = useState(String(props.policy.parameters.starter_budget))
  return (
    <form className="economy-form" onSubmit={event => {
      event.preventDefault()
      void props.actions.savePolicy({
        marketFeeBps: Number(fee), craftReviewFee: Number(craftFee), starterBudget: Number(starter),
      })
    }}>
      <label className="economy-field">{props.t('policyFee')}
        <Input value={fee} onChange={event => { setFee(event.target.value) }} />
      </label>
      <label className="economy-field">{props.t('policyCraftFee')}
        <Input value={craftFee} onChange={event => { setCraftFee(event.target.value) }} />
      </label>
      <label className="economy-field">{props.t('policyStarter')}
        <Input value={starter} onChange={event => { setStarter(event.target.value) }} />
      </label>
      <Button variant="primary" type="submit">{props.t('savePolicy')}</Button>
    </form>
  )
}
