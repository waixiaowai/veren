/**
 * The read-only blocks of one plugin offer: who wrote it, what it costs, and what a
 * chosen version declares. The panel shows the server's facts verbatim — price,
 * trial caps, upgrade notes, tools, skills, permissions, compatibility, change notes,
 * known issues and test evidence.
 *
 * 一个插件商品的只读区块：谁写的、多少钱，以及所选版本声明了什么。面板原样展示服务端事实——价格、试用限额、
 * 升级说明、工具、技能、权限、兼容性、变更说明、已知问题与测试证据。
 *
 * @module @veren/game-ui/client/store-offer-info
 */

import { Section, type PanelCopy } from './controls.tsx'
import type { PluginCard, VersionView } from './plugin-types.ts'

/** One key/value line. 一行键值。 */
export function Fact(props: { readonly label: string; readonly value: string }): React.JSX.Element {
  return <div className="game-fact"><span className="game-field-label">{props.label}</span><span>{props.value}</span></div>
}

/** The offer head: title, summary, author, credit and current version. 商品头部：标题、简介、作者、信用与当前版本。 */
export function OfferHead(props: {
  readonly t: PanelCopy
  readonly offer: PluginCard
  readonly author: string
  readonly title?: string
}): React.JSX.Element {
  const offer = props.offer
  return (
    <Section title={props.title ?? `${offer.title} — ${offer.name}`}>
      <p className="game-muted">{offer.summary}</p>
      <div className="game-row">
        <Fact label={props.t('author')} value={`${props.author} · ${String(offer.authorCredit)} ${props.t('credit')}`} />
        <Fact label={props.t('currentVersion')} value={offer.currentVersion || '—'} />
        <Fact label={props.t('versionCount')} value={String(offer.versionCount)} />
      </div>
    </Section>
  )
}

/** The sale policy: price, trial caps and upgrade notes. 销售政策：价格、试用限额与升级说明。 */
export function PolicyView(props: { readonly t: PanelCopy; readonly offer: PluginCard }): React.JSX.Element {
  return (
    <Section title={props.t('policy')}>
      <div className="game-row">
        <Fact label={props.t('price')} value={`${String(props.offer.priceVc)} ${props.t('vc')}`} />
        <Fact label={props.t('trialTokens')} value={String(props.offer.trialTokens)} />
        <Fact label={props.t('trialMinutes')} value={String(props.offer.trialMinutes)} />
      </div>
      <p className="game-muted">{`${props.t('upgradeNotes')}: ${props.offer.upgradeNotes || '—'}`}</p>
    </Section>
  )
}

/** The declared capabilities of one version: tools, skills, permissions, compatibility, changes, issues, evidence. 一个版本声明的能力：工具、技能、权限、兼容性、变更、问题与证据。 */
export function CapabilityView(props: { readonly t: PanelCopy; readonly version: VersionView }): React.JSX.Element {
  const version = props.version
  const skills = version.skills.map(skill => skill.name ?? skill.id)
  const permissions = version.permissions
  const permissionLine = [
    `${props.t('writesOutsideWorkspace')}: ${String(permissions.writesOutsideWorkspace === true)}`,
    `${props.t('externalWrites')}: ${String(permissions.externalWrites === true)}`,
    `${props.t('credentials')}: ${(permissions.credentials ?? []).join(', ') || '—'}`,
    `${props.t('network')}: ${(permissions.network ?? []).join(', ') || '—'}`,
  ]
  return (
    <Section title={`${props.t('capabilities')} — ${version.version}`}>
      <Fact label={props.t('tools')} value={version.tools.map(tool => tool.name).join(', ') || '—'} />
      <Fact label={props.t('skills')} value={skills.join(', ') || '—'} />
      <Fact label={props.t('permissions')} value={permissionLine.join(' · ')} />
      <Fact label={props.t('compatibility')} value={version.compatibility.dsh ?? '—'} />
      <Fact label={props.t('tokenCost')} value={String(version.tokenCost)} />
      <p className="game-muted">{`${props.t('changes')}: ${version.changes || '—'}`}</p>
      <p className="game-muted">{`${props.t('issues')}: ${version.issues.join(', ') || '—'}`}</p>
      <p className="game-muted">{`${props.t('knownIssues')}: ${version.knownIssues.join(', ') || '—'}`}</p>
      <p className="game-muted">{`${props.t('testEvidence')}: ${version.testEvidence.join(', ') || '—'}`}</p>
      <p className="game-muted">{`${props.t('upgradeAdvice')}: ${version.upgradeAdvice || '—'}`}</p>
    </Section>
  )
}
