/**
 * The panel's tab bodies. Each tab is presentation only: it receives rows and
 * callbacks, keeps at most a local draft, and never touches ctx.
 *
 * 面板的页签主体。每个页签只做展示：接收数据与回调，最多保留本地草稿，不接触 ctx。
 *
 * @module @veren/game-ui/client/tabs
 */

import { useState } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { CharacterRow, DecisionRow, ListingRow, MetricRow, QuestRow, StoreItem, StudioRow, StudioSnapshot } from './api.ts'
import { studioSnapshot } from './api.ts'

/** The locale face every tab needs. 每个页签需要的本地化面。 */
export type TabLocale = PropsLocale<'game'>['t']

/** One small table header cell. 一个小表头单元。 */
export function Th({ children }: { readonly children: string }): React.JSX.Element {
  return <th>{children}</th>
}

/** The character list table. 角色列表表格。 */
function CharactersTable(props: {
  readonly t: TabLocale; readonly rows: readonly CharacterRow[]; readonly actor: string; readonly onUse: (personId: string) => void
}): React.JSX.Element {
  return (
    <table className="game-table">
      <thead><tr><Th>{props.t('personId')}</Th><Th>{props.t('profession')}</Th><Th>{props.t('energy')}</Th><Th>{props.t('credit')}</Th><Th>VC</Th><Th>{props.t('equipment')}</Th><Th>{props.t('inventory')}</Th><th /></tr></thead>
      <tbody>
        {props.rows.map(row => (
          <tr key={row.personId}>
            <td>{row.personId}{row.personId === props.actor ? ' ✓' : ''}</td><td>{row.profession}</td>
            <td>{row.attributes.energy}</td><td>{row.attributes.credit}</td>
            <td>{row.walletVc}</td><td>{row.ownedEquipmentCount}</td><td>{JSON.stringify(row.inventory)}</td>
            <td><button className="game-button" onClick={() => props.onUse(row.personId)}>{props.t('use')}</button></td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** The characters tab: list, act as, and create. 角色页签：列表、选择与创建。 */
export function CharactersTab(props: {
  readonly t: TabLocale; readonly rows: readonly CharacterRow[]; readonly actor: string
  readonly onCreate: (input: { personId: string; name: string; profession: string }) => void
  readonly onUse: (personId: string) => void
  readonly professions: readonly { readonly id: string; readonly label: string }[]
}): React.JSX.Element {
  const [personId, setPersonId] = useState('')
  const [name, setName] = useState('')
  const [profession, setProfession] = useState(props.professions[0]?.id ?? 'engineer')
  return (
    <div>
      <div className="game-row">
        <input placeholder={props.t('personId')} value={personId} onChange={event => setPersonId(event.target.value)} />
        <input placeholder={props.t('name')} value={name} onChange={event => setName(event.target.value)} />
        <select value={profession} onChange={event => setProfession(event.target.value)}>
          {props.professions.map(entry => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
        </select>
        <button className="game-button" onClick={() => { props.onCreate({ personId, name, profession }); setPersonId(''); setName('') }}>{props.t('create')}</button>
      </div>
      {props.rows.length === 0 ? <p className="game-muted">{props.t('emptyCharacters')}</p> : <CharactersTable t={props.t} rows={props.rows} actor={props.actor} onUse={props.onUse} />}
    </div>
  )
}

/** The quests tab: take with an inline workspace, no browser prompts. 委托页签：内联工作区接取，不走浏览器弹窗。 */
export function QuestsTab(props: {
  readonly t: TabLocale; readonly rows: readonly QuestRow[]; readonly actorProfession: string; readonly actorCredit: number
  readonly onTake: (row: QuestRow, workspace: string) => void
}): React.JSX.Element {
  const [workspace, setWorkspace] = useState('')
  return (
    <div>
      <div className="game-row">
        <input size={46} placeholder={props.t('workspace')} value={workspace} onChange={event => setWorkspace(event.target.value)} />
      </div>
      {props.rows.length === 0 ? <p className="game-muted">{props.t('emptyQuests')}</p> : (
        <table className="game-table">
          <thead><tr><Th>{props.t('titleColumn')}</Th><Th>{props.t('profession')}</Th><Th>{props.t('reward')}</Th><Th>{props.t('status')}</Th><th /></tr></thead>
          <tbody>
            {props.rows.map(row => (
              <tr key={row.id}>
                <td>{row.title}</td><td>{row.profession}</td><td>{row.rewardVc}</td><td>{row.status}</td>
                <td>{row.status === 'open'
                  ? (row.profession !== '' && props.actorProfession !== '' && row.profession !== props.actorProfession
                    ? <span className="game-muted">{props.t('professionMismatch')}</span>
                    : (row.minCredit > props.actorCredit
                      ? <span className="game-muted">{props.t('creditShortage')} ({row.minCredit})</span>
                      : <button className="game-button" onClick={() => props.onTake(row, workspace)}>{props.t('takeRun')}</button>))
                  : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

/** The store tab: buy materials as the current character. 商店页签：以当前角色购买材料。 */
export function StoreTab(props: {
  readonly t: TabLocale; readonly items: readonly StoreItem[]
  readonly onBuy: (key: string, quantity: number) => void
  readonly onBuyEquipment: (key: string, installRef: string) => void
  readonly onShowOwned: () => void
}): React.JSX.Element {
  const [key, setKey] = useState(props.items[0]?.key ?? 'wood')
  const [quantity, setQuantity] = useState('1')
  const [equipment, setEquipment] = useState('')
  const [installRef, setInstallRef] = useState('')
  return (
    <div>
      <div className="game-row">
        <select value={key} onChange={event => setKey(event.target.value)}>
          {props.items.filter(item => item.kind === 'material').map(item => <option key={item.key} value={item.key}>{item.label} ({item.priceVc} VC)</option>)}
        </select>
        <input type="number" min="1" value={quantity} onChange={event => setQuantity(event.target.value)} style={{ width: 80 }} />
        <button className="game-button" onClick={() => props.onBuy(key, Number(quantity) || 1)}>{props.t('buyMaterial')}</button>
      </div>
      <div className="game-row">
        <select value={equipment} onChange={event => setEquipment(event.target.value)}>
          <option value="">{props.t('equipment')}</option>
          {props.items.filter(item => item.kind === 'equipment').map(item => <option key={item.key} value={item.key}>{item.label} ({item.priceVc} VC)</option>)}
        </select>
        <input placeholder={props.t('installRef')} value={installRef} onChange={event => setInstallRef(event.target.value)} />        <button className="game-button" onClick={() => props.onBuyEquipment(equipment, installRef)}>{props.t('buyEquipment')}</button>
        <button className="game-button" onClick={props.onShowOwned}>{props.t('ownedEquipment')}</button>
      </div>
    </div>
  )
}

/** The listing form for the market tab. 市场页签的挂单表单。 */
function ListForm(props: { readonly t: TabLocale; readonly onList: (itemKey: string, quantity: number, priceVc: number) => void }): React.JSX.Element {
  const [itemKey, setItemKey] = useState('wood')
  const [quantity, setQuantity] = useState('1')
  const [price, setPrice] = useState('3')
  return (
    <div className="game-row">
      <input placeholder={props.t('item')} value={itemKey} onChange={event => setItemKey(event.target.value)} />
      <input type="number" min="1" value={quantity} onChange={event => setQuantity(event.target.value)} style={{ width: 70 }} />
      <input type="number" min="1" value={price} onChange={event => setPrice(event.target.value)} style={{ width: 80 }} />
      <button className="game-button" onClick={() => props.onList(itemKey, Number(quantity) || 1, Number(price) || 1)}>List</button>
    </div>
  )
}

/** The market tab: filter by seller and act as the current character. 市场页签：按卖家筛选，以当前角色操作。 */
export function MarketTab(props: {
  readonly t: TabLocale; readonly rows: readonly ListingRow[]; readonly actor: string; readonly feeBps: number
  readonly onBuy: (row: ListingRow) => void; readonly onCancel: (row: ListingRow) => void
  readonly onList: (itemKey: string, quantity: number, priceVc: number) => void
}): React.JSX.Element {
  const [filter, setFilter] = useState('')
  const visible = filter.trim() === '' ? props.rows : props.rows.filter(row => row.seller.includes(filter.trim()))
  return (
    <div>
      <div className="game-row"><input placeholder={props.t('sellerFilter')} value={filter} onChange={event => setFilter(event.target.value)} />
        <span className="game-muted">{props.t('marketFee')} {props.feeBps / 100}%</span></div>
      {visible.length === 0 ? <p className="game-muted">{props.t('emptyMarket')}</p> : (
        <table className="game-table">
          <thead><tr><Th>{props.t('seller')}</Th><Th>{props.t('item')}</Th><Th>{props.t('quantity')}</Th><Th>{props.t('price')}</Th><Th>{props.t('status')}</Th><th /></tr></thead>
          <tbody>
            {visible.map(row => (
              <tr key={row.id}>
                <td>{row.seller}</td><td>{row.itemKey}</td><td>{row.quantity}</td><td>{row.priceVc}</td><td>{row.status}</td>
                <td>{row.status === 'open' ? (
                  <>
                    <button className="game-button" onClick={() => props.onBuy(row)}>{props.t('buy')}</button>
                    {row.seller === props.actor ? <button className="game-button" onClick={() => props.onCancel(row)}>{props.t('cancel')}</button> : null}
                  </>
                ) : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <ListForm t={props.t} onList={props.onList} />
    </div>
  )
}

/** The metrics tab. 指标页签。 */
export function MetricsTab(props: { readonly t: TabLocale; readonly rows: readonly MetricRow[] }): React.JSX.Element {
  if (props.rows.length === 0) return <p className="game-muted">{props.t('emptyMetrics')}</p>
  return (
    <table className="game-table">
      <thead><tr><Th>{props.t('titleColumn')}</Th><Th>{props.t('runs')}</Th><Th>{props.t('successes')}</Th><Th>{props.t('avgDuration')}</Th><Th>{props.t('avgTokens')}</Th></tr></thead>
      <tbody>
        {props.rows.map(row => (
          <tr key={row.goalTitle}>
            <td>{row.goalTitle}</td><td>{row.runs}</td><td>{row.successes}</td>
            <td>{row.averageDurationMs}</td><td>{row.averageTokens}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** The decisions table of one studio. 一个工作室的决议表。 */
export function DecisionsTable(props: { readonly t: TabLocale; readonly rows: readonly DecisionRow[] }): React.JSX.Element {
  if (props.rows.length === 0) return <p className="game-muted">—</p>
  return (
    <table className="game-table">
      <thead><tr><Th>{props.t('decisionTitle')}</Th><Th>{props.t('amount')}</Th><Th>{props.t('recipient')}</Th><Th>{props.t('status')}</Th><Th>{props.t('approver')}</Th></tr></thead>
      <tbody>
        {props.rows.map(row => (
          <tr key={row.id}>
            <td>{row.title}</td><td>{row.amount}</td><td>{row.recipient}</td><td>{row.status}</td><td>{row.approver}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** The studio tab: read shared stock and decisions for one studio id. 工作室页签：按 id 读取共享库存与决议。 */
export function StudioTab(props: { readonly t: TabLocale; readonly studios: readonly StudioRow[] }): React.JSX.Element {
  const [studioId, setStudioId] = useState('')
  const [snapshot, setSnapshot] = useState<StudioSnapshot>({ stock: {}, decisions: [] })
  const [notice, setNotice] = useState('')
  const load = async (): Promise<void> => {
    if (studioId.trim() === '') { setNotice(props.t('studioNeedsId')); return }
    try {
      setSnapshot(await studioSnapshot(studioId.trim()))
      setNotice(props.t('studioLoaded'))
    } catch (error: unknown) {
      setNotice(`${props.t('errorPrefix')} ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return (
    <div>
      <div className="game-row">
        <select value={studioId} onChange={event => setStudioId(event.target.value)}>
          <option value="">{props.t('studioPick')}</option>
          {props.studios.map(studio => <option key={studio.id} value={studio.id}>{studio.name} ({studio.owner})</option>)}
        </select>
        <label className="game-token">{props.t('studioId')} <input value={studioId} onChange={event => setStudioId(event.target.value)} /></label>
        <button className="game-button" onClick={() => { void load() }}>{props.t('load')}</button>
        <span className="game-muted">{notice}</span>
      </div>
      <h3 className="game-subhead">{props.t('stock')}</h3>
      <p className="game-muted">{JSON.stringify(snapshot.stock)}</p>
      <h3 className="game-subhead">{props.t('decisions')}</h3>
      <DecisionsTable t={props.t} rows={snapshot.decisions} />
    </div>
  )
}
