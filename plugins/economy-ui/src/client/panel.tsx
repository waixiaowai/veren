/**
 * The economy panel: subject header, tab list and the state container.
 *
 * The component reads one observable through the framework hook, keeps only the
 * subject draft locally, and renders exactly the screen the snapshot names. The
 * tab strip is a real tablist with arrow/Home/End keys; the state container gives
 * loading a progressbar, failure an alert with a retry, and empty a message the
 * screen owns.
 *
 * 经济面板：主体头部、页签列表与状态容器。
 *
 * 组件经框架钩子读一个可观察对象，本地只留主体草稿，并且只渲染快照点名的屏幕。页签条是真正的
 * tablist，支持方向键与 Home/End；状态容器给加载态一个 progressbar、给失败态一个带重试的
 * alert、给空态一条由屏幕自己负责的消息。
 *
 * @module @veren/economy-ui/client/panel
 */

import { useEffect, useState } from 'react'
import { Button, Input } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsHooks, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { IdentityEntry } from './api.ts'
import type { EconomyKey } from './locales.ts'
import type { EconomyActions, EconomyObservable } from './source.ts'
import type { GodView, PanelSnapshot, Tab } from './types.ts'
import { HomeScreen, PolicyScreen, WalletScreen } from './screens-wallet.tsx'
import { GodScreen } from './screens-god.tsx'
import { QuestDetailScreen, QuestsScreen } from './screens-quests.tsx'
import { CraftScreen, MarketScreen } from './screens-market.tsx'
import type { ScreenProps, Translate } from './screens-shared.tsx'

/** The panel's injected face. 面板的注入面。 */
export interface EconomyInjected {
  /** The one observable the renderer binds as `useEconomy`. 渲染器绑定为 `useEconomy` 的唯一可观察对象。 */
  readonly hooks: { readonly economy: EconomyObservable }
  /** Every action the panel may call. 面板可调用的全部动作。 */
  readonly actions: EconomyActions
  /**
   * Open one economy page session with the acting subject in its URL. Resolves
   * false when this deployment mounts no page-session remote.
   *
   * 在 URL 里带上执行主体打开一个经济页面会话。此部署没有挂载页面会话远端时返回 false。
   */
  readonly openPage: (url: string) => Promise<boolean>
  /**
   * List the person identities that already hold an account. It lets the founder
   * pick the identity to inspect instead of typing opaque ids, and it carries no
   * balances.
   *
   * 列出已有账户的人身份。创始者因此可以从目录里选要查看的身份，而不是手打不透明 id；目录不含余额。
   */
  readonly loadIdentities: () => Promise<readonly IdentityEntry[]>
  /**
   * Read the whole economy through the audited founder view; it needs no acting
   * subject and can never move money.
   *
   * 经审计的创始人视图读取全生态；不需要执行主体，也永远不会移动资金。
   */
  readonly loadGodView: () => Promise<GodView>
}

/**
 * Props of {@link EconomyPanel}: the framework shares plus the bound hook seat.
 *
 * The hook seat is written out because the published `InjectFace` derives it from
 * the `hooks` compartment, and spelling it keeps the component readable at the
 * published type versions the panel ships against.
 *
 * {@link EconomyPanel} 的 props：框架派生共享加上绑定的钩子座位。
 *
 * 钩子座位被写出来，是因为已发布的 `InjectFace` 从 `hooks` 隔间派生它；写出来让组件在面板所针对的
 * 已发布类型版本下仍然可读。
 */
export type EconomyPanelProps = PropsRuntime<'main'>
  & InjectFace<EconomyInjected>
  & PropsLocale<'economy'>
  & PropsHooks<{ readonly economy: EconomyObservable }>

/** One tab entry. 一个页签条目。 */
interface TabEntry {
  readonly tab: Tab
  readonly key: EconomyKey
}

/** The tab strip in reading order. 页签条按阅读顺序。 */
const TABS: readonly TabEntry[] = [
  { tab: 'home', key: 'tabHome' }, { tab: 'quests', key: 'tabQuests' }, { tab: 'market', key: 'tabMarket' },
  { tab: 'craft', key: 'tabCraft' }, { tab: 'wallet', key: 'tabWallet' }, { tab: 'policy', key: 'tabPolicy' },
  { tab: 'god', key: 'tabGod' },
]

/**
 * Move the tab focus by one key press, following the WAI-ARIA tabs pattern.
 * @param event - the keydown event.
 * @param index - the focused tab's index.
 * @param onSelect - the selection callback.
 */
function handleTabKey(event: React.KeyboardEvent<HTMLElement>, index: number, onSelect: (tab: Tab) => void): void {
  const last = TABS.length - 1
  const target = event.key === 'ArrowRight' ? index + 1
    : event.key === 'ArrowLeft' ? index - 1
      : event.key === 'Home' ? 0
        : event.key === 'End' ? last : -1
  if (target < 0) return
  event.preventDefault()
  const wrapped = (target + TABS.length) % TABS.length
  onSelect((TABS[wrapped] as TabEntry).tab)
}

/** Render the screen the snapshot names. 渲染快照点名的屏幕。 */
function screenOf(props: ScreenProps & { readonly loadGodView: () => Promise<GodView> }): React.JSX.Element {
  switch (props.snapshot.tab) {
    case 'home': return <HomeScreen {...props} />
    case 'quests': return props.snapshot.detail === undefined ? <QuestsScreen {...props} /> : <QuestDetailScreen {...props} />
    case 'market': return <MarketScreen {...props} />
    case 'craft': return <CraftScreen {...props} />
    case 'wallet': return <WalletScreen {...props} />
    case 'policy': return <PolicyScreen {...props} />
    case 'god': return <GodScreen loadGodView={props.loadGodView} t={props.t} />
  }
}

/** Load the known-identity directory once per mount. 每次挂载读取一次已知身份目录。 */
function useDirectory(load: EconomyPanelProps['loadIdentities']): readonly IdentityEntry[] {
  const [identities, setIdentities] = useState<readonly IdentityEntry[]>([])
  useEffect(() => {
    let alive = true
    void load().then(found => { if (alive) setIdentities(found) }).catch(() => { if (alive) setIdentities([]) })
    return () => { alive = false }
  }, [load])
  return identities
}

/** The directory picker: choose a known identity to act as. 目录选择器：选一个已知身份来执行。 */
function DirectoryField(props: {
  readonly identities: readonly IdentityEntry[]
  readonly t: Translate
  readonly onPick: (entry: IdentityEntry) => void
}): React.JSX.Element {
  return (
    <label className="economy-field">{props.t('subjectDirectory')}
      <select
        className="economy-select"
        aria-label={props.t('subjectDirectory')}
        value=""
        onChange={event => {
          const picked = props.identities.find(entry => entry.personId === event.target.value)
          if (picked !== undefined) props.onPick(picked)
        }}
      >
        <option value="">{props.identities.length === 0 ? props.t('subjectDirectoryEmpty') : '—'}</option>
        {props.identities.map(entry => (
          <option key={entry.personId} value={entry.personId}>{`${entry.personId} / ${entry.controllerId}`}</option>
        ))}
      </select>
    </label>
  )
}

/** The open-page entrance with its honest unavailability notice. 打开页面入口，带如实的不可用提示。 */
function OpenPageButton(props: {
  readonly subject: PanelSnapshot['subject']
  readonly openPage: EconomyPanelProps['openPage']
  readonly t: Translate
}): React.JSX.Element | null {
  const [notice, setNotice] = useState('')
  const subject = props.subject
  if (subject === undefined) return null
  return (
    <>
      <Button variant="primary" onClick={() => {
        const query = new URLSearchParams({ personId: subject.personId, controllerId: subject.controllerId })
        void props.openPage(`/apps/economy/quests/?${query.toString()}`).then(opened => {
          setNotice(opened ? '' : props.t('openUnavailable'))
        })
      }}>{props.t('openAsPerson')}</Button>
      {notice !== '' && <span className="economy-field" role="status">{notice}</span>}
    </>
  )
}

/** The acting-subject header form: two fields, a directory picker and an apply button. 执行主体头部表单：两个字段、一个目录选择器与一个应用按钮。 */
function SubjectForm(props: {
  readonly subject: PanelSnapshot['subject']
  readonly openPage: EconomyPanelProps['openPage']
  readonly loadIdentities: EconomyPanelProps['loadIdentities']
  readonly actions: EconomyActions
  readonly t: Translate
}): React.JSX.Element {
  const [personId, setPersonId] = useState(props.subject?.personId ?? '')
  const [controllerId, setControllerId] = useState(props.subject?.controllerId ?? '')
  const identities = useDirectory(props.loadIdentities)
  const complete = personId.trim() !== '' && controllerId.trim() !== ''
  const apply = (person: string, controller: string): void => {
    setPersonId(person)
    setControllerId(controller)
    void props.actions.applySubject({ personId: person, controllerId: controller })
  }
  return (
    <form className="economy-subject" onSubmit={event => {
      event.preventDefault()
      if (complete) apply(personId.trim(), controllerId.trim())
    }}>
      <span className="economy-subject-label">{props.t('subject')}</span>
      <label className="economy-field">{props.t('subjectPerson')}
        <Input value={personId} onChange={event => { setPersonId(event.target.value) }} />
      </label>
      <label className="economy-field">{props.t('subjectController')}
        <Input value={controllerId} onChange={event => { setControllerId(event.target.value) }} />
      </label>
      <DirectoryField identities={identities} t={props.t}
        onPick={entry => { apply(entry.personId, entry.controllerId) }} />
      <Button variant="outline" type="submit" disabled={!complete}>{props.t('subjectApply')}</Button>
      {!complete && <span className="page-hint">{props.t('subjectIncomplete')}</span>}
      <OpenPageButton subject={props.subject} openPage={props.openPage} t={props.t} />
    </form>
  )
}

/** The tab strip with its arrow-key behavior. 带方向键行为的页签条。 */
function TabStrip(props: { readonly current: Tab; readonly onSelect: (tab: Tab) => void; readonly t: Translate }): React.JSX.Element {
  return (
    <div className="economy-tabs" role="tablist" aria-label={props.t('title')}>
      {TABS.map(entry => (
        <button
          key={entry.tab}
          type="button"
          role="tab"
          className="economy-tab"
          aria-selected={props.current === entry.tab}
          tabIndex={props.current === entry.tab ? 0 : -1}
          onClick={() => { props.onSelect(entry.tab) }}
          onKeyDown={event => { handleTabKey(event, TABS.indexOf(entry), props.onSelect) }}
        >
          {props.t(entry.key)}
        </button>
      ))}
    </div>
  )
}

/** The notice line: the last action's outcome. 提示行：上一个动作的结果。 */
function NoticeLine(props: { readonly notice: PanelSnapshot['notice']; readonly t: Translate }): React.JSX.Element | null {
  if (props.notice === undefined) return null
  return (
    <p className={props.notice.ok ? 'page-hint' : 'page-error'} role="status">
      {props.notice.ok ? props.t('actionDone') : `${props.t('actionFailed')}：${props.notice.code}`}
    </p>
  )
}

/** The state container: loading, failure with retry, missing subject, or the screen. 状态容器：加载、带重试的失败、缺主体，或屏幕。 */
function StateArea(props: {
  readonly snapshot: PanelSnapshot
  readonly actions: EconomyActions
  readonly loadGodView: () => Promise<GodView>
  readonly t: Translate
}): React.JSX.Element {
  const { snapshot, actions, t } = props
  if (snapshot.tab === 'god') return <GodScreen loadGodView={props.loadGodView} t={t} />
  if (snapshot.status === 'loading') {
    return <div className="economy-loading" role="progressbar" aria-label={t('loading')}>{t('loading')}</div>
  }
  if (snapshot.status === 'error') {
    if (snapshot.errorCode === 'ECON_IDENTITY_REQUIRED') return <p className="page-empty">{t('needsSubject')}</p>
    return (
      <div role="alert" className="page-error">
        {snapshot.errorCode === 'ECON_FORBIDDEN' ? t('forbidden') : t('unavailable')}（{snapshot.errorCode}）
        <Button variant="outline" onClick={() => { void actions.refresh() }}>{t('retry')}</Button>
        <Button variant="primary" onClick={() => { void actions.setTab('god') }}>{t('openGodView')}</Button>
      </div>
    )
  }
  if (snapshot.subject === undefined) return <p className="page-empty">{t('needsSubject')}</p>
  return (
    <div key={`${snapshot.subject.personId}:${snapshot.subject.controllerId}`}>
      {screenOf({ snapshot, actions, t, loadGodView: props.loadGodView })}
    </div>
  )
}

/** The panel body. 面板主体。 */
export function EconomyPanel(props: EconomyPanelProps): React.JSX.Element {
  const snapshot: PanelSnapshot = props.useEconomy(state => state)
  const t = props.t as Translate
  return (
    <div className="page economy-panel">
      <div className="page-header">
        <h1 className="page-title">{t('title')}</h1>
      </div>
      <p className="page-hint">{t('subtitle')}</p>
      <SubjectForm subject={snapshot.subject} openPage={props.openPage} loadIdentities={props.loadIdentities} actions={props.actions} t={t} />
      <p className="page-hint">{t('switchSubjectHint')}</p>
      <TabStrip current={snapshot.tab} onSelect={tab => { void props.actions.setTab(tab) }} t={t} />
      <NoticeLine notice={snapshot.notice} t={t} />
      <StateArea snapshot={snapshot} actions={props.actions} loadGodView={props.loadGodView} t={t} />
    </div>
  )
}
