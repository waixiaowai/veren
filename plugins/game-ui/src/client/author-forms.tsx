/**
 * The author workbench forms: claim authorship of an installed package, put a draft
 * on sale with its price and trial policy, and publish one immutable version with the
 * declarations the publish rules compare (tools, permissions, compatibility) plus
 * the issues, changes, evidence, cost change and upgrade advice a buyer reads.
 *
 * 作者工作台表单：声明一个已安装包的作者身份、以价格与试用政策把草稿上架，以及发布一个不可变版本，携带发布规则
 * 要比对的声明（工具、权限、兼容性）与买方会读的问题、变更、证据、成本变化和升级建议。
 *
 * @module @veren/game-ui/client/author-forms
 */

import { useState } from 'react'
import { Field, Section, type PanelCopy } from './controls.tsx'
import type { OfferChoice, PublishOfferRequest, VersionRequest } from './plugin-types.ts'

/** Split a comma-separated field into trimmed non-empty entries. 把逗号分隔的字段拆成去空白、去空项的数组。 */
function listOf(text: string): readonly string[] {
  return text.split(',').map(entry => entry.trim()).filter(entry => entry !== '')
}

/** Claim authorship of one installed package with evidence; an operator verifies it later. 带证据声明一个已安装包的作者身份；稍后由 operator 认证。 */
export function ClaimForm(props: {
  readonly t: PanelCopy
  readonly submit: (offerName: string, evidence: string) => Promise<unknown | null>
  readonly done: () => Promise<void>
}): React.JSX.Element {
  const [name, setName] = useState('@veren/ship-kit')
  const [evidence, setEvidence] = useState('')
  const claim = async (): Promise<void> => {
    const accepted = await props.submit(name.trim(), evidence.trim())
    if (accepted !== null) await props.done()
  }
  return (
    <Section title={props.t('authorClaim')}>
      <div className="game-row">
        <Field label={props.t('pluginName')}><input value={name} onChange={event => setName(event.target.value)} /></Field>
        <Field label={props.t('evidence')}><input value={evidence} onChange={event => setEvidence(event.target.value)} /></Field>
        <button className="game-button" onClick={() => { void claim() }}>{props.t('claim')}</button>
      </div>
    </Section>
  )
}

/** The fields of one offer publication, so the form body stays about submission. 一次商品上架的字段，使表单主体只管提交。 */
function PublishInputs(props: {
  readonly t: PanelCopy
  readonly drafts: readonly OfferChoice[]
  readonly value: {
    readonly offerName: string
    readonly version: string
    readonly price: string
    readonly trialTokens: string
    readonly trialMinutes: string
    readonly upgradeNotes: string
  }
  readonly set: (key: 'offerName' | 'version' | 'price' | 'trialTokens' | 'trialMinutes' | 'upgradeNotes') => (next: string) => void
}): React.JSX.Element {
  return (
    <>
      <div className="game-row">
        <Field label={props.t('pluginTitle')}>
          <select value={props.value.offerName} onChange={event => props.set('offerName')(event.target.value)}>
            {props.drafts.map(offer => <option key={offer.name} value={offer.name}>{offer.title}</option>)}
          </select>
        </Field>
        <Field label={props.t('versionToSell')}><input value={props.value.version} onChange={event => props.set('version')(event.target.value)} /></Field>
        <Field label={props.t('price')}><input type="number" min="1" value={props.value.price} onChange={event => props.set('price')(event.target.value)} /></Field>
        <Field label={props.t('trialTokens')}><input type="number" min="1" value={props.value.trialTokens} onChange={event => props.set('trialTokens')(event.target.value)} /></Field>
        <Field label={props.t('trialMinutes')}><input type="number" min="1" value={props.value.trialMinutes} onChange={event => props.set('trialMinutes')(event.target.value)} /></Field>
      </div>
      <div className="game-row">
        <Field label={props.t('upgradeNotes')}><input value={props.value.upgradeNotes} onChange={event => props.set('upgradeNotes')(event.target.value)} /></Field>
      </div>
    </>
  )
}

/** Put one draft on sale with its policy; every rule failure is the server's 422. 用一个草稿的政策把它上架；每条规则失败都是服务端的 422。 */
export function PublishForm(props: {
  readonly t: PanelCopy
  readonly drafts: readonly OfferChoice[]
  readonly submit: (input: PublishOfferRequest) => Promise<unknown | null>
  readonly done: () => Promise<void>
}): React.JSX.Element {
  const [value, setValue] = useState({ offerName: props.drafts[0]?.name ?? '', version: '', price: '10', trialTokens: '1000', trialMinutes: '10', upgradeNotes: '' })
  const set = (key: keyof typeof value) => (next: string): void => setValue(previous => ({ ...previous, [key]: next }))
  const publish = async (): Promise<void> => {
    const accepted = await props.submit({
      offerName: value.offerName, version: value.version.trim(), priceVc: Math.max(1, Number(value.price) || 1),
      trialTokens: Math.max(1, Number(value.trialTokens) || 1), trialMinutes: Math.max(1, Number(value.trialMinutes) || 1),
      upgradeNotes: value.upgradeNotes,
    })
    if (accepted !== null) await props.done()
  }
  return (
    <Section title={props.t('publishDraft')}>
      <PublishInputs t={props.t} drafts={props.drafts} value={value} set={set} />
      <div className="game-row">
        <button className="game-button" onClick={() => { void publish() }}>{props.t('publish')}</button>
      </div>
    </Section>
  )
}

/** The editable declarations of one new version. 一个新版本的可编辑声明。 */
interface VersionDraft {
  readonly version: string
  readonly tools: string
  readonly network: string
  readonly externalWrites: boolean
  readonly compatibility: string
  readonly knownIssues: string
  readonly changes: string
  readonly issues: string
  readonly evidence: string
  readonly tokenCost: string
  readonly upgradeAdvice: string
}

/** The blank declaration one version form starts from. 版本表单起始的空白声明。 */
const EMPTY_VERSION: VersionDraft = {
  version: '', tools: '', network: '', externalWrites: false, compatibility: '>=0.2.1-rc.2 <0.3.0',
  knownIssues: '', changes: '', issues: '', evidence: '', tokenCost: '', upgradeAdvice: '',
}

/** The fields of one new version, so the form body stays about submission. 新版本的字段，使表单主体只管提交。 */
function VersionInputs(props: {
  readonly t: PanelCopy
  readonly offers: readonly OfferChoice[]
  readonly offerName: string
  readonly draft: VersionDraft
  readonly setOffer: (name: string) => void
  readonly set: (key: keyof VersionDraft) => (value: string) => void
  readonly setFlag: (key: 'externalWrites') => (value: boolean) => void
}): React.JSX.Element {
  return (
    <>
      <div className="game-row">
        <Field label={props.t('pluginTitle')}>
          <select value={props.offerName} onChange={event => props.setOffer(event.target.value)}>
            {props.offers.map(offer => <option key={offer.name} value={offer.name}>{offer.title}</option>)}
          </select>
        </Field>
        <Field label={props.t('version')}><input value={props.draft.version} onChange={event => props.set('version')(event.target.value)} /></Field>
        <Field label={props.t('tools')}><input value={props.draft.tools} onChange={event => props.set('tools')(event.target.value)} /></Field>
        <Field label={props.t('network')}><input value={props.draft.network} onChange={event => props.set('network')(event.target.value)} /></Field>
        <Field label={props.t('compatibility')}><input value={props.draft.compatibility} onChange={event => props.set('compatibility')(event.target.value)} /></Field>
        <Field label={props.t('tokenCost')}><input type="number" min="0" value={props.draft.tokenCost} onChange={event => props.set('tokenCost')(event.target.value)} /></Field>
      </div>
      <div className="game-row">
        <Field label={props.t('knownIssues')}><input value={props.draft.knownIssues} onChange={event => props.set('knownIssues')(event.target.value)} /></Field>
        <Field label={props.t('changes')}><input value={props.draft.changes} onChange={event => props.set('changes')(event.target.value)} /></Field>
        <Field label={props.t('issues')}><input value={props.draft.issues} onChange={event => props.set('issues')(event.target.value)} /></Field>
        <Field label={props.t('testEvidence')}><input value={props.draft.evidence} onChange={event => props.set('evidence')(event.target.value)} /></Field>
        <Field label={props.t('upgradeAdvice')}><input value={props.draft.upgradeAdvice} onChange={event => props.set('upgradeAdvice')(event.target.value)} /></Field>
        <label className="game-field">
          <input type="checkbox" checked={props.draft.externalWrites} onChange={event => props.setFlag('externalWrites')(event.target.checked)} />
          <span className="game-field-label">{props.t('externalWrites')}</span>
        </label>
      </div>
    </>
  )
}

/** Publish one immutable version with its declarations and evidence. 发布一个带声明与证据的不可变版本。 */
export function VersionForm(props: {
  readonly t: PanelCopy
  readonly offers: readonly OfferChoice[]
  readonly submit: (input: VersionRequest) => Promise<unknown | null>
  readonly done: () => Promise<void>
}): React.JSX.Element {
  const [offerName, setOfferName] = useState(props.offers[0]?.name ?? '')
  const [draft, setDraft] = useState<VersionDraft>(EMPTY_VERSION)
  const set = (key: keyof VersionDraft) => (value: string): void => setDraft(previous => ({ ...previous, [key]: value }))
  const setFlag = (key: 'externalWrites') => (value: boolean): void => setDraft(previous => ({ ...previous, [key]: value }))
  const publish = async (): Promise<void> => {
    const accepted = await props.submit({
      offerName, version: draft.version.trim(), tools: listOf(draft.tools),
      permissions: {
        writesOutsideWorkspace: false, externalWrites: draft.externalWrites, credentials: [], network: listOf(draft.network),
      },
      compatibility: draft.compatibility.trim(), knownIssues: listOf(draft.knownIssues), changes: draft.changes.trim(),
      issues: listOf(draft.issues), testEvidence: listOf(draft.evidence),
      ...(draft.tokenCost.trim() === '' ? {} : { tokenCost: Math.max(0, Number(draft.tokenCost) || 0) }),
      upgradeAdvice: draft.upgradeAdvice.trim(),
    })
    if (accepted !== null) await props.done()
  }
  return (
    <Section title={props.t('publishVersion')}>
      <VersionInputs t={props.t} offers={props.offers} offerName={offerName} draft={draft}
        setOffer={setOfferName} set={set} setFlag={setFlag} />
      <div className="game-row">
        <button className="game-button" onClick={() => { void publish() }}>{props.t('publishVersionAction')}</button>
      </div>
    </Section>
  )
}
