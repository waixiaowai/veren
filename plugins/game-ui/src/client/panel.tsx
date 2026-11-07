/**
 * The game panel: characters, quests, store, market, metrics and studio, read
 * from the same JSON routes the standalone console page uses.
 *
 * The panel keeps only view state (active tab, token draft, current character);
 * every write uses the current character from the header and shows the server's
 * answer. It never opens a browser prompt.
 *
 * 游戏面板：角色、委托、商店、市场、指标与工作室，读同一组 JSON 路由。
 * 面板只保留视图状态（当前页签、令牌草稿、当前角色）；每次写入使用头部选择的角色并显示服务端回答，
 * 不再打开浏览器 prompt。
 *
 * @module @veren/game-ui/client/panel
 */

import { useCallback, useEffect, useState } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import {
  api, catalog, characters, checkWorkspace, marketPolicy, ownedEquipment, readToken, saveToken, studios,
  type Catalog, type CharacterRow, type ListingRow, type MetricRow, type QuestRow, type StudioRow,
} from './api.ts'
import {
  CharactersTab, MarketTab, MetricsTab, QuestsTab, StoreTab, StudioTab,
} from './tabs.tsx'

/** The panel's props: framework runtime plus locale copy. 面板 props：框架运行时加本地化文案。 */
export type GamePanelProps = PropsRuntime<'main'> & PropsLocale<'game'>

/** The six tabs the panel owns. 面板拥有的六个页签。 */
type Tab = 'characters' | 'quests' | 'store' | 'market' | 'metrics' | 'studio'

/** Everything the tabs render. 页签渲染的全部数据。 */
interface GameData {
  readonly quests: readonly QuestRow[]
  readonly market: readonly ListingRow[]
  readonly metrics: readonly MetricRow[]
  readonly characters: readonly CharacterRow[]
  readonly catalog: Catalog
  readonly studios: readonly StudioRow[]
  readonly feeBps: number
}

/** Remembered current character key. 当前角色存储键。 */
const ACTOR_KEY = 'game.actor'

/** Read the remembered character id. 读取记住的角色 id。 */
function readActor(): string {
  try { return globalThis.localStorage?.getItem(ACTOR_KEY) ?? '' } catch { return '' }
}

/** Remember the current character. 记住当前角色。 */
export function rememberActor(actor: string): void {
  try { globalThis.localStorage?.setItem(ACTOR_KEY, actor) } catch { /* cannot remember */ }
}

/** Load all tab data for one current character. 为一个当前角色加载全部页签数据。 */
async function loadData(actor: string): Promise<GameData> {
  const owner = actor === '' ? '' : '?owner=' + encodeURIComponent(actor)
  const person = actor === '' ? '' : '?personId=' + encodeURIComponent(actor)
  const [questRows, marketRows, metricsRows, characterRows, catalogValue, studioRows, policy] = await Promise.all([
    api<readonly QuestRow[]>('/game/character/api/quests' + person),
    api<readonly ListingRow[]>('/game/character/api/market/listings'),
    api<readonly MetricRow[]>('/game/character/api/metrics/summary' + owner),
    characters(), catalog(), studios(), marketPolicy(),
  ])
  return {
    quests: questRows, market: marketRows, metrics: metricsRows, characters: characterRows,
    catalog: catalogValue, studios: studioRows, feeBps: policy.feeBps,
  }
}

/** Load data once and expose a refresh callback. 加载一次数据并提供刷新回调。 */
function useGameData(actor: string): {
  readonly data: GameData; readonly busy: boolean; readonly refresh: () => Promise<void>
} {
  const empty: GameData = {
    quests: [], market: [], metrics: [], characters: [], catalog: { professions: [], store: [] }, studios: [], feeBps: 0,
  }
  const [data, setData] = useState<GameData>(empty)
  const [busy, setBusy] = useState(false)
  const refresh = useCallback(async () => {
    setBusy(true)
    try { setData(await loadData(actor)) } finally { setBusy(false) }
  }, [actor])
  useEffect(() => { void refresh().catch(() => undefined) }, [refresh])
  return { data, busy, refresh }
}

/** Report one action's outcome in the status line. 在状态行报告一次操作的结果。 */
function useNotice(t: GamePanelProps['t']): {
  readonly notice: string; readonly failed: boolean
  readonly run: (action: () => Promise<string>) => Promise<void>
} {
  const [notice, setNotice] = useState('')
  const [failed, setFailed] = useState(false)
  const run = useCallback(async (action: () => Promise<string>) => {
    try { setNotice(await action()); setFailed(false) }
    catch (error: unknown) { setNotice(`${t('errorPrefix')} ${error instanceof Error ? error.message : String(error)}`); setFailed(true) }
  }, [t])
  return { notice, failed, run }
}

/** Take one quest and dispatch its real goal. 接取一份委托并派发真实目标。 */
async function takeQuest(t: GamePanelProps['t'], actor: string, row: QuestRow, workspace: string): Promise<string> {
  if (actor === '') throw new Error(t('noActor'))
  if (workspace === '') throw new Error(t('workspaceNeeded'))
  const check = await checkWorkspace(workspace)
  if (!check.ok) throw new Error(`${t('workspace')} ${check.reason ?? ''}`)
  await api('/game/character/api/quests/' + encodeURIComponent(row.id) + '/take', 'POST', { personId: actor })
  await api('/game/api/goals', 'POST', {
    title: row.title, description: t('promptDescription'), acceptance: row.acceptance,
    workspace, createdBy: actor, metadata: { questId: row.id },
  })
  return t('runDispatched')
}

/** Buy one material from the store. 从商店购买一种材料。 */
async function buyMaterial(actor: string, key: string, quantity: number): Promise<string> {
  const result = await api<{ readonly available: number }>('/game/character/api/characters/' + encodeURIComponent(actor) + '/buy', 'POST', {
    key, quantity, requestId: `ui-${String(Date.now())}`,
  })
  return `-${String(quantity)} ${key} · ${String(result.available)} VC`
}

/** Buy or cancel one market listing as the current character. 以当前角色买卖或取消市场挂单。 */
async function marketAction(path: string, body: Readonly<Record<string, unknown>>): Promise<string> {
  await api('/game/character/api/market/listings/' + encodeURIComponent(String(body['id'])) + path, 'POST', body)
  return path === '/buy' ? 'bought' : 'cancelled'
}

/** Create one character and return its id. 创建一个角色并返回其 id。 */
async function createCharacter(input: { personId: string; name: string; profession: string }): Promise<string> {
  await api('/game/character/api/characters', 'POST', input)
  return input.personId
}

/** Header: title, current character and write token. 头部：标题、当前角色与写令牌。 */
function PanelHeader(props: {
  readonly t: GamePanelProps['t']; readonly actor: string; readonly token: string
  readonly actorOptions: readonly string[]
  readonly onActor: (actor: string) => void; readonly onToken: (token: string) => void
}): React.JSX.Element {
  return (
    <header className="game-head">
      <div><h2>{props.t('title')}</h2><p className="game-muted">{props.t('subtitle')}</p></div>
      <div className="game-row">
        <label className="game-token">{props.t('actor')}
          <input list="game-actors" placeholder={props.t('actorHint')} value={props.actor} onChange={event => props.onActor(event.target.value)} />
          <datalist id="game-actors">
            {props.actorOptions.map(option => <option key={option} value={option} />)}
          </datalist>
        </label>
        <label className="game-token">{props.t('token')}<input value={props.token} onChange={event => props.onToken(event.target.value)} /></label>
      </div>
    </header>
  )
}

/** The tab strip. 页签条。 */
function PanelTabs(props: {
  readonly t: GamePanelProps['t']; readonly tab: Tab; readonly onTab: (tab: Tab) => void; readonly onRefresh: () => void
}): React.JSX.Element {
  const entries: readonly (readonly [Tab, 'tabCharacters' | 'tabQuests' | 'tabStore' | 'tabMarket' | 'tabMetrics' | 'tabStudio'])[] = [
    ['characters', 'tabCharacters'], ['quests', 'tabQuests'], ['store', 'tabStore'],
    ['market', 'tabMarket'], ['metrics', 'tabMetrics'], ['studio', 'tabStudio'],
  ]
  return (
    <div className="game-tabs" role="tablist">
      {entries.map(([tab, key]) => (
        <button key={tab} role="tab" aria-selected={props.tab === tab} onClick={() => props.onTab(tab)}>{props.t(key)}</button>
      ))}
      <button className="game-button" onClick={props.onRefresh}>{props.t('refresh')}</button>
      <button className="game-link" onClick={() => globalThis.open('/game/character/api/ui', '_blank')}>{props.t('openConsole')}</button>
    </div>
  )
}

/** List one character's owned equipment as one status line. 把角色已拥有装备整理成一行状态。 */
async function ownedLine(actor: string): Promise<string> {
  const rows = await ownedEquipment(actor)
  return rows.length === 0 ? 'no equipment' : rows.map(row => `${row.label} [${row.slot}]${row.equipped ? ' ✓' : ''}`).join(' · ')
}

/** Buy one store equipment item with a real install reference. 用真实安装引用购买一件装备。 */
async function buyEquipment(actor: string, key: string, installRef: string): Promise<string> {
  if (key === '') throw new Error('equipment')
  if (installRef.trim() === '') throw new Error('installRef')
  await api('/game/character/api/characters/' + encodeURIComponent(actor) + '/buy-equipment', 'POST', {
    key, installRef, requestId: `ui-eq-${String(Date.now())}`,
  })
  return 'equipment bought'
}

/** Render the tab body. 渲染页签主体。 */
function TabBody(props: {
  readonly t: GamePanelProps['t']; readonly tab: Tab; readonly actor: string; readonly actorProfession: string; readonly actorCredit: number
  readonly data: GameData; readonly onTake: (row: QuestRow, workspace: string) => void
  readonly onBuyMaterial: (key: string, quantity: number) => void; readonly onBuy: (row: ListingRow) => void
  readonly onCancel: (row: ListingRow) => void; readonly onList: (itemKey: string, quantity: number, priceVc: number) => void
  readonly onCreate: (input: { personId: string; name: string; profession: string }) => void
  readonly onUse: (personId: string) => void
  readonly onBuyEquipment: (key: string, installRef: string) => void
  readonly onShowOwned: () => void
}): React.JSX.Element {
  switch (props.tab) {
    case 'characters': return <CharactersTab t={props.t} rows={props.data.characters} actor={props.actor} onCreate={props.onCreate} onUse={props.onUse} professions={props.data.catalog.professions} />
    case 'quests': return <QuestsTab t={props.t} rows={props.data.quests} actorProfession={props.actorProfession} actorCredit={props.actorCredit} onTake={props.onTake} />
    case 'store': return <StoreTab t={props.t} items={props.data.catalog.store} onBuy={props.onBuyMaterial} onBuyEquipment={props.onBuyEquipment} onShowOwned={props.onShowOwned} />
    case 'market': return <MarketTab t={props.t} rows={props.data.market} actor={props.actor} feeBps={props.data.feeBps} onBuy={props.onBuy} onCancel={props.onCancel} onList={props.onList} />
    case 'metrics': return <MetricsTab t={props.t} rows={props.data.metrics} />
    case 'studio': return <StudioTab t={props.t} studios={props.data.studios} />
  }
}

/**
 * The panel itself.
 * @param props - framework runtime and locale copy.
 */
export function GamePanel(props: GamePanelProps): React.JSX.Element {
  const [tab, setTab] = useState<Tab>('characters')
  const [token, setToken] = useState(readToken)
  const [actor, setActor] = useState(readActor)
  const { data, busy, refresh } = useGameData(actor)
  const { notice, failed, run } = useNotice(props.t)
  const actorProfession = data.characters.find(row => row.personId === actor)?.profession ?? ''
  const actorCredit = data.characters.find(row => row.personId === actor)?.attributes.credit ?? 0
  const act = (action: () => Promise<string>): void => { void run(action).then(() => refresh().catch(() => undefined)) }
  const use = (personId: string): void => { setActor(personId); rememberActor(personId); act(async () => `→ ${personId}`) }
  return (
    <div className="game-panel">
      <PanelHeader t={props.t} actor={actor} token={token} actorOptions={data.characters.map(row => row.personId)} onActor={value => { setActor(value); rememberActor(value) }} onToken={value => { setToken(value); saveToken(value) }} />
      <PanelTabs t={props.t} tab={tab} onTab={setTab} onRefresh={() => { void refresh().catch(() => undefined) }} />
      <div className="game-status" role="status" style={failed ? { color: 'var(--game-danger, #d64545)' } : undefined}>
        {busy ? props.t('loading') : notice}
      </div>
      <TabBody
        t={props.t} tab={tab} actor={actor} actorProfession={actorProfession} actorCredit={actorCredit} data={data}
        onTake={(row, workspace) => act(async () => await takeQuest(props.t, actor, row, workspace))}
        onBuyMaterial={(key, quantity) => act(async () => await buyMaterial(actor, key, quantity))}
        onBuyEquipment={(key, installRef) => act(async () => await buyEquipment(actor, key, installRef))}
        onShowOwned={() => act(async () => await ownedLine(actor))}
        onBuy={row => act(async () => await marketAction('/buy', { id: row.id, buyer: actor, requestId: `ui-${String(Date.now())}` }))}
        onCancel={row => act(async () => await marketAction('/cancel', { id: row.id, seller: actor }))}
        onList={(itemKey, quantity, priceVc) => act(async () => await api<string>('/game/character/api/market/listings', 'POST', { seller: actor, itemKey, quantity, priceVc }) as string)}
        onCreate={input => act(async () => await createCharacter(input))}
        onUse={use}
      />
    </div>
  )
}
