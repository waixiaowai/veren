/**
 * The session-bound panel body: it owns the tab, the loaded game facts, the plugin
 * economy gateway and the action notice line, and renders exactly the tab the
 * player selected. With no host session it renders only the "open a conversation
 * first" notice — no tab, no form, no write can be reached.
 *
 * 会话绑定的面板主体：拥有页签、已加载的游戏事实、插件经济网关与动作提示行，只渲染玩家选中的页签。没有宿主
 * 会话时只渲染「请先打开会话」提示——没有页签、没有表单，也触不到任何写入。
 *
 * @module @veren/game-ui/client/body
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { GameApi } from './api.ts'
import { EMPTY_DATA, loadPanel, type PanelData } from './data.ts'
import { refusalOf, type ActionNotice, type PanelCopy, type RunAction } from './controls.tsx'
import type { ActiveWork, QuestRow } from './types.ts'
import type { GameKey } from './locales.ts'
import { createPluginGateway } from './plugin-source.ts'
import type { PluginGateway } from './plugin-gateway.ts'
import { CharacterTab } from './tab-character.tsx'
import { QuestsTab } from './tab-quests.tsx'
import { StoreTab } from './tab-store.tsx'
import { AuthorTab } from './tab-author.tsx'
import { MetricsTab, PlanTab } from './tab-report.tsx'
import { StudioTab } from './tab-studio.tsx'

/** The seven tabs the panel owns. 面板拥有的七个页签。 */
type Tab = 'character' | 'quests' | 'store' | 'author' | 'metrics' | 'studio' | 'plan'

/** The tab strip in reading order. 页签条按阅读顺序。 */
const TABS: readonly { readonly tab: Tab; readonly key: GameKey }[] = [
  { tab: 'character', key: 'tabCharacter' }, { tab: 'quests', key: 'tabQuests' },
  { tab: 'store', key: 'tabStore' }, { tab: 'author', key: 'tabAuthor' },
  { tab: 'metrics', key: 'tabMetrics' }, { tab: 'studio', key: 'tabStudio' }, { tab: 'plan', key: 'tabPlan' },
]

/** The props of the plain panel body: one identity channel and one copy channel. 纯面板主体的 props：一条身份通道与一条文案通道。 */
export interface GamePanelBodyProps {
  /** The host session the framework bound to this panel, or undefined when none is selected. 框架绑定到本面板的宿主会话，未选中时为 undefined。 */
  readonly sessionId: string | undefined
  /** The panel copy. 面板文案。 */
  readonly t: PanelCopy
  /** Test seam: build the plugin-economy gateway; defaults to the real HTTP gateway. 测试接缝：构建插件经济网关；默认用真实 HTTP 网关。 */
  readonly createGateway?: (sessionId: string) => PluginGateway
}

/** The panel title block and its refresh control, when the panel can refresh. 面板标题块与刷新控件（面板可刷新时）。 */
function PanelHead(props: { readonly t: PanelCopy; readonly onRefresh?: () => void }): React.JSX.Element {
  return (
    <header className="game-head">
      <div><h2>{props.t('title')}</h2><p className="game-muted">{props.t('subtitle')}</p></div>
      {props.onRefresh === undefined ? null : <button className="game-button" onClick={props.onRefresh}>{props.t('refresh')}</button>}
    </header>
  )
}

/** Who the browser plays as, plus the character's live headline facts. 浏览器扮演谁，以及角色的实时概要事实。 */
function PlayerLine(props: { readonly t: PanelCopy; readonly data: PanelData }): React.JSX.Element {
  const principal = props.data.session.principal
  const character = props.data.session.character
  return (
    <div className="game-row">
      <span className="game-muted">{`${props.t('playingAs')}: ${principal.personId || '—'}`}</span>
      {character === null ? <span className="game-muted">{props.t('needsCharacter')}</span> : (
        <>
          <span>{character.names}</span>
          <span className="game-muted">{character.profession}</span>
          <span className="game-muted">{`${props.t('energy')} ${String(character.attributes.energy)}`}</span>
          <span className="game-muted">{`${props.t('credit')} ${String(character.attributes.credit)}`}</span>
          <span className="game-muted">{`${props.t('wallet')} ${String(props.data.walletVc)} ${props.t('vc')}`}</span>
        </>
      )}
    </div>
  )
}

/** The tab strip. 页签条。 */
function PanelTabs(props: { readonly t: PanelCopy; readonly tab: Tab; readonly onTab: (tab: Tab) => void }): React.JSX.Element {
  return (
    <div className="game-tabs" role="tablist">
      {TABS.map(entry => (
        <button key={entry.tab} role="tab" aria-selected={props.tab === entry.tab}
          onClick={() => props.onTab(entry.tab)}>{props.t(entry.key)}</button>
      ))}
    </div>
  )
}

/** Load every panel fact once and expose the refresh callback. 加载一次面板全部事实并提供刷新回调。 */
function usePanelData(api: GameApi, t: PanelCopy): {
  readonly data: PanelData; readonly busy: boolean; readonly failure: string; readonly refresh: () => Promise<void>
} {
  const [data, setData] = useState<PanelData>(EMPTY_DATA)
  const [busy, setBusy] = useState(true)
  const [failure, setFailure] = useState('')
  const refresh = useCallback(async () => {
    setBusy(true)
    try {
      setData(await loadPanel(api))
      setFailure('')
    } catch (error: unknown) {
      setFailure(refusalOf(t, error).text)
    } finally {
      setBusy(false)
    }
  }, [api, t])
  useEffect(() => { void refresh() }, [refresh])
  return { data, busy, failure, refresh }
}

/** Read the goal a take-and-run command started, ignoring an unexpected answer. 读取接取并派发命令启动的目标，忽略非预期答复。 */
function startedWorkOf(value: unknown): ActiveWork | null {
  if (typeof value !== 'object' || value === null || !('goal' in value)) return null
  const goal = value.goal
  if (typeof goal !== 'object' || goal === null || !('id' in goal) || !('title' in goal)) return null
  if (typeof goal.id !== 'string' || typeof goal.title !== 'string') return null
  return { goalId: goal.id, title: goal.title }
}

/**
 * Track the works this panel started so each keeps a stop entry while it runs. The
 * runner exposes no goal list, so the ids come from the start answer itself.
 *
 * 跟踪本面板启动的工作，使每份进行中的工作都保留一个停止入口。运行器没有目标列表路由，因此 id 只能来自
 * 启动答复本身。
 */
function useWorkTracking(api: GameApi, run: RunAction): {
  readonly activeWorks: readonly ActiveWork[]
  readonly startWork: (quest: QuestRow, workspace: string) => void
  readonly stopWork: (goalId: string) => void
} {
  const [activeWorks, setActiveWorks] = useState<readonly ActiveWork[]>([])
  const startWork = (quest: QuestRow, workspace: string): void => {
    void run(async () => await api.runQuest(quest.id, workspace), 'runDispatched').then(result => {
      const started = startedWorkOf(result)
      if (started !== null) setActiveWorks(previous => [...previous, started])
    })
  }
  const stopWork = (goalId: string): void => {
    void run(async () => await api.stopGoal(goalId), 'workStopped').then(result => {
      if (result !== null) setActiveWorks(previous => previous.filter(work => work.goalId !== goalId))
    })
  }
  return { activeWorks, startWork, stopWork }
}

/** Everything one session panel needs at runtime: data, gateway, notice and actions. 一个会话面板运行时需要的全部：数据、网关、提示与动作。 */
interface PanelRuntime {
  readonly api: GameApi
  readonly data: PanelData
  readonly busy: boolean
  readonly failure: string
  readonly refresh: () => Promise<void>
  readonly gateway: ReturnType<typeof createPluginGateway>
  readonly notice: ActionNotice | null
  readonly run: RunAction
  readonly work: ReturnType<typeof useWorkTracking>
}

/** Build the runtime of one session panel. 构建一个会话面板的运行时。 */
function usePanelRuntime(sessionId: string, t: PanelCopy, createGateway: (id: string) => PluginGateway): PanelRuntime {
  const api = useMemo(() => new GameApi(sessionId), [sessionId])
  const panel = usePanelData(api, t)
  const gateway = useMemo(() => createGateway(sessionId), [createGateway, sessionId])
  const [notice, setNotice] = useState<ActionNotice | null>(null)
  const run = useCallback<RunAction>(async (action, done) => {
    try {
      const result = await action()
      setNotice({ ok: true, text: t(done) })
      await panel.refresh()
      return result
    } catch (error: unknown) {
      setNotice(refusalOf(t, error))
      return null
    }
  }, [t, panel.refresh])
  return {
    api, data: panel.data, busy: panel.busy, failure: panel.failure, refresh: panel.refresh,
    gateway, notice, run, work: useWorkTracking(api, run),
  }
}

/** Render the tab the player selected. 渲染玩家选中的页签。 */
function TabBody(props: {
  readonly tab: Tab; readonly t: PanelCopy; readonly runtime: PanelRuntime
}): React.JSX.Element {
  const data = props.runtime.data
  switch (props.tab) {
    case 'character': return <CharacterTab t={props.t} data={data} api={props.runtime.api} run={props.runtime.run} />
    case 'quests': return <QuestsTab t={props.t} quests={data.quests} api={props.runtime.api} run={props.runtime.run}
      personId={data.session.principal.personId} activeWorks={props.runtime.work.activeWorks}
      onStartWork={props.runtime.work.startWork} onStopWork={props.runtime.work.stopWork} />
    case 'store': return <StoreTab t={props.t} gateway={props.runtime.gateway} personId={data.session.principal.personId} persons={data.persons} />
    case 'author': return <AuthorTab t={props.t} gateway={props.runtime.gateway} personId={data.session.principal.personId} />
    case 'metrics': return <MetricsTab t={props.t} metrics={data.metrics} />
    case 'studio': return <StudioTab t={props.t} studios={data.studios} persons={data.persons}
      personId={data.session.principal.personId} api={props.runtime.api} run={props.runtime.run} />
    case 'plan': return <PlanTab t={props.t} plan={data.plan} />
  }
}

/** The no-session body: a prompt, and deliberately no write surface. 无会话主体：一条提示，刻意不提供任何写入面。 */
function NoSession(props: { readonly t: PanelCopy }): React.JSX.Element {
  return (
    <div className="game-panel">
      <PanelHead t={props.t} />
      <p className="game-notice" role="alert">{props.t('needsSession')}</p>
    </div>
  )
}

/** The body of one session-bound panel. 一个会话绑定面板的主体。 */
function SessionPanel(props: {
  readonly sessionId: string
  readonly t: PanelCopy
  readonly createGateway: (id: string) => PluginGateway
}): React.JSX.Element {
  const runtime = usePanelRuntime(props.sessionId, props.t, props.createGateway)
  const [tab, setTab] = useState<Tab>('character')
  const status = runtime.busy ? props.t('loading') : runtime.failure !== '' ? runtime.failure : runtime.notice?.text ?? ''
  const failed = runtime.failure !== '' || runtime.notice?.ok === false
  return (
    <div className="game-panel">
      <PanelHead t={props.t} onRefresh={() => { void runtime.refresh() }} />
      <PlayerLine t={props.t} data={runtime.data} />
      <PanelTabs t={props.t} tab={tab} onTab={setTab} />
      <div className={failed ? 'game-status game-status-failed' : 'game-status'} role="status">{status}</div>
      <TabBody tab={tab} t={props.t} runtime={runtime} />
    </div>
  )
}

/** The panel body: the identity gate, then the session-bound panel. 面板主体：身份门，然后是会话绑定面板。 */
export function GamePanelBody(props: GamePanelBodyProps): React.JSX.Element {
  if (props.sessionId === undefined) return <NoSession t={props.t} />
  return <SessionPanel sessionId={props.sessionId} t={props.t} createGateway={props.createGateway ?? createPluginGateway} />
}
