/**
 * One plugin offer's detail: the declared version's capabilities, the license the
 * player holds, the server-quoted trial limits, the buy / upgrade actions, and the
 * feedback form. The server exposes only publicly listable offers here, so a
 * delisted offer's detail is refused with its own code while its license stays in
 * the store list.
 *
 * 一个插件商品的详情：所选版本声明的能力、玩家持有的授权、服务端返回的试用限额、购买/升级动作与反馈表单。
 * 服务端在这里只暴露公开可列的商品，因此已下架商品的详情以自身错误码拒绝，而其授权仍留在商店列表。
 *
 * @module @veren/game-ui/client/store-detail
 */

import { useState } from 'react'
import { EmptyLine, Field, Section, refusalOf, type PanelCopy } from './controls.tsx'
import { useLoad } from './use-load.ts'
import { usePluginAction } from './plugin-actions.ts'
import { CapabilityView, Fact, OfferHead, PolicyView } from './store-offer-info.tsx'
import { FeedbackForm, FeedbackSummary } from './store-feedback.tsx'
import type { PluginGateway } from './plugin-gateway.ts'
import type { LicenseGrant, PluginCard, PluginDetail, TrialStart } from './plugin-types.ts'
import type { PersonRow } from './types.ts'

/** The props of one offer detail. 一个商品详情的 props。 */
export interface StoreDetailProps {
  readonly t: PanelCopy
  readonly gateway: PluginGateway
  readonly offerName: string
  readonly persons: readonly PersonRow[]
  readonly offers: readonly PluginCard[]
  readonly licenses: readonly LicenseGrant[]
  /** Refresh the offer list and the licenses after a successful write. 写入成功后刷新商品列表与授权。 */
  readonly onChanged: () => Promise<void>
}

/** The version selector plus the current / history / licensed relationship. 版本选择器以及当前/历史/已授权版本关系。 */
function VersionPick(props: {
  readonly t: PanelCopy
  readonly versions: readonly string[]
  readonly value: string
  readonly current: string
  readonly licensed: readonly string[]
  readonly onChange: (version: string) => void
}): React.JSX.Element {
  return (
    <Section title={props.t('version')}>
      <Field label={props.t('version')}>
        <select value={props.value} onChange={event => props.onChange(event.target.value)}>
          {props.versions.map(version => <option key={version} value={version}>{version}</option>)}
        </select>
      </Field>
      <div className="game-row">
        <Fact label={props.t('currentVersion')} value={props.current || '—'} />
        <Fact label={props.t('historyVersions')} value={props.versions.join(', ') || '—'} />
        <Fact label={props.t('licensedVersions')} value={props.licensed.join(', ') || '—'} />
      </div>
    </Section>
  )
}

/** The trial / buy / upgrade actions of one offer. 一个商品的试用/购买/升级动作。 */
function OfferActions(props: {
  readonly t: PanelCopy
  readonly licenses: readonly LicenseGrant[]
  readonly canUpgrade: boolean
  readonly isLatest: boolean
  readonly trial: () => void
  readonly buy: () => void
  readonly upgrade: () => void
}): React.JSX.Element {
  const hasLicense = props.licenses.length > 0
  return (
    <Section title={props.t('actions')}>
      <div className="game-row">
        <button className="game-button" onClick={props.trial}>{props.t('startTrial')}</button>
        <button className="game-button" onClick={props.buy}>{props.t('buyVersion')}</button>
        {props.canUpgrade ? <button className="game-button" onClick={props.upgrade}>{props.t('upgradeVersion')}</button> : null}
        {hasLicense && props.isLatest ? <span className="game-muted">{props.t('latestVersion')}</span> : null}
        <span className="game-muted">{hasLicense ? `${props.t('licensedVersion')}: ${props.licenses.map(license => license.version).join(', ')}` : props.t('notLicensed')}</span>
      </div>
    </Section>
  )
}

/** The trial and license actions of the selected version. 所选版本的试用与授权动作。 */
function useOfferActions(props: {
  readonly t: PanelCopy
  readonly gateway: PluginGateway
  readonly offerName: string
  readonly version: string
  readonly onChanged: () => Promise<void>
}): {
  readonly notice: ReturnType<typeof usePluginAction>['notice']
  readonly act: ReturnType<typeof usePluginAction>['act']
  readonly trial: TrialStart | null
  readonly startTrial: () => void
  readonly buy: () => void
  readonly upgradeTo: (version: string) => void
} {
  const { notice, act, setNotice } = usePluginAction(props.t)
  const [trial, setTrial] = useState<TrialStart | null>(null)
  const startTrial = (): void => {
    void act(async () => {
      const started = await props.gateway.trial(props.offerName)
      setTrial(started)
      return started
    }, 'trialStarted')
  }
  const buy = (): void => {
    void (async () => {
      try {
        const result = await props.gateway.buy({ offerName: props.offerName, version: props.version })
        setNotice({ ok: true, text: props.t(result.reused || result.alreadyOwned ? 'alreadyOwned' : 'purchased') })
        await props.onChanged()
      } catch (error: unknown) {
        setNotice(refusalOf(props.t, error))
      }
    })()
  }
  const upgradeTo = (version: string): void => {
    void act(async () => await props.gateway.upgrade({ offerName: props.offerName, version }), 'upgraded')
      .then(result => result === null ? undefined : props.onChanged())
  }
  return { notice, act, trial, startTrial, buy, upgradeTo }
}

/** The license facts and actions of the selected version. 所选版本的授权事实与动作。 */
function useOfferState(props: StoreDetailProps & { readonly version: string; readonly detail: PluginDetail }): {
  readonly licenses: readonly LicenseGrant[]
  readonly isLatest: boolean
  readonly actions: ReturnType<typeof useOfferActions>
} {
  const licenses = props.licenses.filter(license => license.offerName === props.offerName)
  return { licenses, isLatest: licenses.some(license => license.version === props.detail.currentVersion), actions: useOfferActions(props) }
}

/** The loaded detail body: version choice, declaration, actions, feedback. 已加载的详情主体：版本选择、声明、动作与反馈。 */
function OfferBody(props: StoreDetailProps & { readonly detail: PluginDetail; readonly reload: () => Promise<void> }): React.JSX.Element {
  const [draft, setDraft] = useState('')
  const versions = props.detail.versions.map(version => version.version)
  const current = props.detail.currentVersion === '' ? versions[0] ?? '' : props.detail.currentVersion
  const version = draft === '' ? current : draft
  const selected = props.detail.versions.find(candidate => candidate.version === version) ?? props.detail.versions[0]
  const { licenses, isLatest, actions } = useOfferState({ ...props, version })
  return (
    <div>
      <OfferHead t={props.t} offer={props.detail}
        author={props.persons.find(person => person.id === props.detail.authorPerson)?.name ?? props.detail.authorPerson} />
      <VersionPick t={props.t} versions={versions} value={version} current={current}
        licensed={licenses.map(license => license.version)} onChange={setDraft} />
      <PolicyView t={props.t} offer={props.detail} />
      {selected === undefined ? null : <CapabilityView t={props.t} version={selected} />}
      <OfferActions t={props.t} licenses={licenses} canUpgrade={licenses.length > 0 && !isLatest} isLatest={isLatest}
        trial={actions.startTrial} buy={actions.buy} upgrade={() => actions.upgradeTo(current)} />
      <div className={actions.notice?.ok === false ? 'game-status game-status-failed' : 'game-status'} role="status">{actions.notice?.text ?? ''}</div>
      {actions.trial === null ? null : (
        <p className="game-muted">
          {`${props.t('trialLimitLine')}: ${String(actions.trial.limits.tokens)} ${props.t('tokens')} / ${String(actions.trial.limits.minutes)} ${props.t('minutes')} · ${actions.trial.limits.workspace} · ${actions.trial.limits.tools.join(', ') || '—'}`}
        </p>
      )}
      <FeedbackSummary t={props.t} feedbackCount={props.detail.feedbackCount} passingTests={props.detail.passingTests} />
      <FeedbackForm t={props.t} offerName={props.offerName} version={version}
        initialRunId={actions.trial?.trial.runId ?? ''}
        submit={async input => await actions.act(async () => await props.gateway.submitFeedback(input), 'feedbackSubmitted')}
        done={props.reload} />
    </div>
  )
}

/** One offer's detail body. 一个商品的详情主体。 */
export function StoreDetail(props: StoreDetailProps): React.JSX.Element {
  const detail = useLoad(async () => await props.gateway.detail(props.offerName), `detail:${props.offerName}:${props.licenses.length}`, props.t)
  if (detail.busy && detail.data === undefined) return <p className="game-muted">{props.t('loading')}</p>
  if (detail.failure !== '') return <p className="game-status-failed" role="alert">{detail.failure}</p>
  if (detail.data === undefined) return <EmptyLine text={props.t('emptyOffers')} />
  return <OfferBody {...props} detail={detail.data} reload={detail.reload} />
}
