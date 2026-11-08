/**
 * The author workbench: my offers and their sales, every published version, the
 * orders and trials received, the pending feedback queue, the test bench, the
 * publish-a-version and publish-a-draft forms, delisting, and the author claim entry.
 * Nothing here can mark a fix as done without a passing test case — that decision
 * stays the server's.
 *
 * 作者工作台：我的插件及销售、全部已发布版本、收到的订单与试用、待处理反馈队列、测试台、发布版本与上架草稿
 * 表单、下架，以及作者声明入口。这里没有任何操作能在没有通过测试案例的情况下把修复标成完成——该决定归服务端。
 *
 * @module @veren/game-ui/client/tab-author
 */

import { useState } from 'react'
import { EmptyLine, Section, Th, type PanelCopy } from './controls.tsx'
import type { GameKey } from './locales.ts'
import { useLoad } from './use-load.ts'
import { usePluginAction, type PluginActionState } from './plugin-actions.ts'
import { ClaimForm, PublishForm, VersionForm } from './author-forms.tsx'
import { FeedbackQueue, TestCaseForm, TestCaseTable } from './author-testing.tsx'
import type { PluginGateway } from './plugin-gateway.ts'
import type { AuthorOrder, AuthorWorkbench, OfferChoice, TrialView, WorkbenchOffer } from './plugin-types.ts'

/** The props of the author workbench tab. 作者工作台页签的 props。 */
export interface AuthorTabProps {
  readonly t: PanelCopy
  readonly gateway: PluginGateway
  readonly personId: string
}

/** One offer choice derived from a workbench offer. 由工作台商品导出的可选商品。 */
function choiceOf(offer: WorkbenchOffer): OfferChoice {
  return { name: offer.name, title: offer.title, currentVersion: offer.currentVersion }
}

/** My offers with their sales totals. 我的插件及销售合计。 */
function AuthorOffers(props: {
  readonly t: PanelCopy
  readonly offers: readonly WorkbenchOffer[]
  readonly open: (name: string) => void
}): React.JSX.Element {
  if (props.offers.length === 0) return <Section title={props.t('myPlugins')}><EmptyLine text={props.t('noPlugins')} /></Section>
  return (
    <Section title={props.t('myPlugins')}>
      <table className="game-table">
        <thead><tr>
          <Th>{props.t('pluginTitle')}</Th><Th>{props.t('status')}</Th><Th>{props.t('currentVersion')}</Th>
          <Th>{props.t('price')}</Th><Th>{props.t('sales')}</Th><Th>{props.t('revenue')}</Th>
        </tr></thead>
        <tbody>
          {props.offers.map(offer => (
            <tr key={offer.name}>
              <td><button className="game-link" onClick={() => props.open(offer.name)}>{offer.title}</button></td>
              <td>{offer.status}</td><td>{offer.currentVersion || '—'}</td><td>{offer.priceVc}</td>
              <td>{offer.salesCount}</td><td>{offer.revenueVc}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  )
}

/** Every version the author published, newest first as the server returns them. 作者发布的全部版本，按服务端返回顺序。 */
function VersionTable(props: { readonly t: PanelCopy; readonly versions: AuthorWorkbench['versions'] }): React.JSX.Element {
  if (props.versions.length === 0) return <EmptyLine text={props.t('noVersions')} />
  return (
    <table className="game-table">
      <thead><tr><Th>{props.t('version')}</Th><Th>{props.t('tools')}</Th><Th>{props.t('changes')}</Th><Th>{props.t('testEvidence')}</Th></tr></thead>
      <tbody>
        {props.versions.map(version => (
          <tr key={`${version.version}·${version.publishedBy}·${version.changes}`}>
            <td>{version.version}</td><td>{version.tools.map(tool => tool.name).join(', ') || '—'}</td>
            <td>{version.changes || '—'}</td><td>{version.testEvidence.join(', ') || '—'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** The orders and trials one author received. 一位作者收到的订单与试用。 */
function SalesTrials(props: {
  readonly t: PanelCopy
  readonly orders: readonly AuthorOrder[]
  readonly trials: readonly TrialView[]
}): React.JSX.Element {
  return (
    <Section title={props.t('salesAndTrials')}>
      {props.orders.length === 0 ? <EmptyLine text={props.t('noOrders')} /> : (
        <table className="game-table">
          <thead><tr><Th>{props.t('buyer')}</Th><Th>{props.t('pluginTitle')}</Th><Th>{props.t('version')}</Th><Th>{props.t('price')}</Th></tr></thead>
          <tbody>{props.orders.map(order => (
            <tr key={order.id}><td>{order.buyer}</td><td>{order.offerName}</td><td>{order.version}</td><td>{order.priceVc}</td></tr>
          ))}</tbody>
        </table>
      )}
      {props.trials.length === 0 ? <EmptyLine text={props.t('noTrials')} /> : (
        <table className="game-table">
          <thead><tr><Th>{props.t('pluginTitle')}</Th><Th>{props.t('version')}</Th><Th>{props.t('status')}</Th><Th>{props.t('tokens')}</Th></tr></thead>
          <tbody>{props.trials.map(trial => (
            <tr key={trial.id}><td>{trial.offerName}</td><td>{trial.version}</td><td>{trial.status}</td><td>{trial.tokens}</td></tr>
          ))}</tbody>
        </table>
      )}
    </Section>
  )
}

/** The catalogue half: my offers, versions, delist and the two publish forms. 目录半区：我的插件、版本、下架与两个发布表单。 */
function AuthorCatalog(props: {
  readonly t: PanelCopy
  readonly gateway: PluginGateway
  readonly data: AuthorWorkbench
  readonly current: string
  readonly open: (name: string) => void
  readonly run: (action: () => Promise<unknown>, done: GameKey) => void
  readonly action: PluginActionState
  readonly reload: () => Promise<void>
}): React.JSX.Element {
  const delist = (): void => { void props.run(async () => await props.gateway.delist(props.current), 'delisted') }
  return (
    <div>
      <AuthorOffers t={props.t} offers={props.data.offers} open={props.open} />
      <Section title={props.t('versions')}>
        <VersionTable t={props.t} versions={props.data.versions} />
        {props.current === '' ? null : (
          <div className="game-row">
            <button className="game-button" onClick={delist}>{props.t('delist')}</button>
          </div>
        )}
      </Section>
      <PublishForm t={props.t} drafts={props.data.offers.filter(offer => offer.status !== 'public' && offer.status !== 'delisted').map(choiceOf)}
        submit={async input => await props.action.act(async () => await props.gateway.publish(input), 'publishedDraft')} done={props.reload} />
      <VersionForm t={props.t} offers={props.data.offers.map(choiceOf)}
        submit={async input => await props.action.act(async () => await props.gateway.publishVersion(input), 'versionPublished')} done={props.reload} />
    </div>
  )
}

/** The queue half: feedback, test bench, sales/trials and the claim entry. 队列半区：反馈、测试台、销售/试用与声明入口。 */
function AuthorQueues(props: {
  readonly t: PanelCopy
  readonly gateway: PluginGateway
  readonly data: AuthorWorkbench
  readonly hasPassing: (offerName: string, version: string) => boolean
  readonly run: (action: () => Promise<unknown>, done: GameKey) => void
  readonly action: PluginActionState
  readonly reload: () => Promise<void>
}): React.JSX.Element {
  return (
    <div>
      <FeedbackQueue t={props.t} rows={props.data.openFeedback} hasPassing={props.hasPassing}
        ack={id => props.run(async () => await props.gateway.ackFeedback(id), 'acked')}
        resolve={id => props.run(async () => await props.gateway.resolveFeedback(id), 'resolved')}
        close={id => props.run(async () => await props.gateway.closeFeedback(id), 'closed')} />
      <TestCaseTable t={props.t} rows={props.data.testCases} run={id => props.run(async () => await props.gateway.runTestCase(id), 'testRan')} />
      <TestCaseForm t={props.t} offers={props.data.offers.map(choiceOf)} feedback={props.data.openFeedback}
        submit={async input => await props.action.act(async () => await props.gateway.createTestCase(input), 'testCreated')} done={props.reload} />
      <SalesTrials t={props.t} orders={props.data.orders} trials={props.data.trials} />
      <ClaimForm t={props.t}
        submit={async (name, evidence) => await props.action.act(async () => await props.gateway.claim(name, evidence), 'claimSubmitted')}
        done={props.reload} />
    </div>
  )
}

/** The author workbench body. 作者工作台主体。 */
export function AuthorTab(props: AuthorTabProps): React.JSX.Element {
  const bench = useLoad(async () => await props.gateway.workbench(), `bench:${props.personId}`, props.t)
  const action = usePluginAction(props.t)
  const [selected, setSelected] = useState('')
  if (bench.busy && bench.data === undefined) return <p className="game-muted">{props.t('loading')}</p>
  if (bench.failure !== '') return <p className="game-status-failed" role="alert">{bench.failure}</p>
  if (bench.data === undefined) return <EmptyLine text={props.t('noPlugins')} />
  const data = bench.data
  const current = selected !== '' ? selected : data.offers[0]?.name ?? ''
  const reload = bench.reload
  const run = (todo: () => Promise<unknown>, done: GameKey): void => { void action.act(todo, done).then(result => result === null ? undefined : reload()) }
  const hasPassing = (offerName: string, version: string): boolean =>
    data.testCases.some(test => test.offerName === offerName && test.version === version && test.status === 'pass')
  const passingCases = data.testCases.filter(test => test.status === 'pass').length
  return (
    <div>
      <p className="game-muted" role="status">{data.pendingOwner.length === 0 ? props.t('noPendingClaims') : `${props.t('pendingOwner')}: ${data.pendingOwner.join(', ')}`}</p>
      <p className="game-muted">{`${props.t('pendingFeedback')}: ${String(data.openFeedback.length)} · ${props.t('passingTests')}: ${String(passingCases)} · ${props.t('revenue')}: ${String(data.revenueVc)} ${props.t('vc')}`}</p>
      <div className={action.notice?.ok === false ? 'game-status game-status-failed' : 'game-status'} role="status">{action.notice?.text ?? ''}</div>
      <AuthorCatalog t={props.t} gateway={props.gateway} data={data} current={current} open={setSelected} run={run} action={action} reload={reload} />
      <AuthorQueues t={props.t} gateway={props.gateway} data={data} hasPassing={hasPassing} run={run} action={action} reload={reload} />
    </div>
  )
}
