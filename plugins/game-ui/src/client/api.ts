/**
 * The thin client over the game JSON routes. Reads are unauthenticated; writes
 * carry the operator's token, and a refused write surfaces the server's message
 * instead of a fabricated success. With no token remembered, the write relies on
 * the DSH shell's own authenticated browser session.
 *
 * 游戏 JSON 路由的薄客户端。读不需要认证；写携带操作者的令牌，被拒绝的写入显示服务端消息，
 * 而不是伪造成功。没有记住令牌时，写操作依赖 DSH 外壳自身已认证的浏览器会话。
 *
 * @module @veren/game-ui/client/api
 */

/** Where the operator token is remembered. 操作者令牌的存储键。 */
const TOKEN_KEY = 'game.token'

/** Read the remembered write token. 读取记住的写令牌。 */
export function readToken(): string {
  try {
    return globalThis.localStorage?.getItem(TOKEN_KEY) ?? ''
  } catch {
    return ''
  }
}

/** Remember the write token. 记住写令牌。 */
export function saveToken(token: string): void {
  try {
    globalThis.localStorage?.setItem(TOKEN_KEY, token)
  } catch {
    // Storage being unavailable only means "cannot remember". 存储不可用只意味着"记不住"。
  }
}

/** One quest as the API returns it. 接口返回的委托。 */
export interface QuestRow {
  readonly id: string
  readonly title: string
  readonly profession: string
  readonly difficulty: number
  readonly rewardVc: number
  readonly minCredit: number
  readonly status: string
  readonly acceptance: readonly string[]
}

/** One market listing. 一条市场挂单。 */
export interface ListingRow {
  readonly id: string
  readonly seller: string
  readonly itemKey: string
  readonly quantity: number
  readonly priceVc: number
  readonly status: string
}

/** One metric summary row. 一行指标汇总。 */
export interface MetricRow {
  readonly goalTitle: string
  readonly runs: number
  readonly successes: number
  readonly averageDurationMs: number
  readonly averageTokens: number
}

/** One studio decision. 一条工作室决议。 */
export interface DecisionRow {
  readonly id: string
  readonly title: string
  readonly amount: number
  readonly recipient: string
  readonly status: string
  readonly approver: string
}

/** A studio snapshot: shared stock and decisions. 工作室快照：共享库存与决议。 */
export interface StudioSnapshot {
  readonly stock: Readonly<Record<string, number>>
  readonly decisions: readonly DecisionRow[]
}

/** One character summary. 一个角色摘要。 */
export interface CharacterRow {
  readonly personId: string
  readonly profession: string
  readonly attributes: { readonly energy: number; readonly credit: number; readonly mood: number }
  readonly inventory: Readonly<Record<string, number>>
  readonly walletVc: number
  readonly ownedEquipmentCount: number
}

/** One store item. 一个商店条目。 */
export interface StoreItem {
  readonly key: string
  readonly label: string
  readonly kind: string
  readonly priceVc: number
}

/** The starter catalog the panel reads. 面板读取的初始目录。 */
export interface Catalog {
  readonly professions: readonly { readonly id: string; readonly label: string }[]
  readonly store: readonly StoreItem[]
}

/** Whether a planned workspace exists and is writable. 计划工作区是否存在且可写。 */
export interface WorkspaceCheck {
  readonly ok: boolean
  readonly reason?: string
}

/** One studio summary. 一个工作室摘要。 */
export interface StudioRow {
  readonly id: string
  readonly name: string
  readonly owner: string
}

/** The market fee policy. 市场手续费策略。 */
export interface MarketPolicy {
  readonly feeBps: number
}

/** One owned equipment item. 一件已拥有装备。 */
export interface EquipmentRow {
  readonly id: string
  readonly slot: string
  readonly label: string
  readonly durability: number
  readonly equipped: boolean
}

/**
 * Call one JSON route and unwrap the `{ ok, data }` envelope.
 * @param path - absolute host path such as `/game/character/api/quests`.
 * @param method - HTTP method.
 * @param body - optional JSON body.
 * @returns the envelope's data.
 */
export async function api<T>(path: string, method: 'GET' | 'POST' = 'GET', body?: unknown): Promise<T> {
  const headers: Record<string, string> = {}
  const token = readToken()
  if (token !== '') headers['x-game-token'] = token
  const init: RequestInit = { method, headers }
  if (body !== undefined) {
    headers['content-type'] = 'application/json'
    init.body = JSON.stringify(body)
  }
  const response = await fetch(path, init)
  const text = await response.text()
  let parsed: { readonly ok?: boolean; readonly data?: unknown; readonly message?: string }
  try {
    parsed = JSON.parse(text) as typeof parsed
  } catch {
    throw new Error(`non-JSON response (${String(response.status)})`)
  }
  if (!response.ok || parsed.ok === false) throw new Error(parsed.message ?? `HTTP ${String(response.status)}`)
  return parsed.data as T
}

/**
 * Read every character.
 * @returns the character summaries.
 */
export async function characters(): Promise<readonly CharacterRow[]> {
  return await api<readonly CharacterRow[]>('/game/character/api/characters')
}

/**
 * Read the starter catalog.
 * @returns professions and store items.
 */
export async function catalog(): Promise<Catalog> {
  return await api<Catalog>('/game/character/api/catalog')
}

/**
 * Check one workspace path before dispatching work.
 * @param path - the absolute workspace path.
 * @returns whether it is an existing writable directory.
 */
export async function checkWorkspace(path: string): Promise<WorkspaceCheck> {
  return await api<WorkspaceCheck>('/game/character/api/workspaces/check', 'POST', { path })
}

/**
 * Read every studio.
 * @returns the studio summaries.
 */
export async function studios(): Promise<readonly StudioRow[]> {
  return await api<readonly StudioRow[]>('/game/character/api/studios')
}

/**
 * Read the market fee policy.
 * @returns the seller fee in basis points.
 */
export async function marketPolicy(): Promise<MarketPolicy> {
  return await api<MarketPolicy>('/game/character/api/market/policy')
}

/**
 * Read one character's owned equipment.
 * @param personId - the character to read.
 * @returns every owned item, equipped or not.
 */
export async function ownedEquipment(personId: string): Promise<readonly EquipmentRow[]> {
  return await api<readonly EquipmentRow[]>('/game/character/api/characters/' + encodeURIComponent(personId) + '/owned-equipment')
}

/**
 * Read one studio's shared stock and decisions.
 * @param studioId - the studio to read.
 * @returns the shared stock map and decision rows.
 */
export async function studioSnapshot(studioId: string): Promise<StudioSnapshot> {
  const [stock, decisions] = await Promise.all([
    api<Readonly<Record<string, number>>>('/game/character/api/studios/' + encodeURIComponent(studioId) + '/stock'),
    api<readonly DecisionRow[]>('/game/character/api/studios/' + encodeURIComponent(studioId) + '/decisions'),
  ])
  return { stock, decisions }
}
