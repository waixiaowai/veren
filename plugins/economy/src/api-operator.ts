/**
 * The founder/operator god view: one read-only screen over the whole economy.
 *
 * It answers "show me everything" without weakening the subject model: the data
 * comes from the committed rows, it can never move money, and every look appends
 * an audit row. A deployment that shares the host can disable it with
 * `operatorView: false`.
 *
 * 创始人/运营者上帝视角：一张只读的全生态视图。
 *
 * 它在不削弱主体模型的前提下回答「把一切都给我看」：数据来自已提交的行，永远不能移动资金，每次查看都追加
 * 审计行。共享宿主的部署可用 `operatorView: false` 关闭。
 *
 * @module @veren/economy/api-operator
 */

import type { EconomyRuntime } from './runtime.ts'

/** One account line in the god view. 上帝视角里的一行账户。 */
export interface GodAccount {
  readonly ownerKind: string
  readonly ownerId: string
  readonly controllerId: string
  readonly available: number
  readonly held: number
}

/** One person's aggregated model usage. 按人聚合的模型用量。 */
export interface GodUsage {
  readonly personId: string
  readonly sessions: number
  readonly uncachedInputTokens: number
  readonly outputTokens: number
  readonly cacheReadTokens: number
  readonly cacheWriteTokens: number
  /** False when at least one sample was unreported: unknown stays unknown. 至少一次样本未报告时为假：未知仍是未知。 */
  readonly reported: boolean
}

/** The whole-economy read model. 全生态读取模型。 */
export interface GodView {
  readonly asOf: number
  readonly supply: number
  readonly recycle: number
  readonly accounts: readonly GodAccount[]
  readonly quests: Readonly<Record<string, number>>
  readonly settlements: {
    readonly paid: number
    readonly refunded: number
    readonly disputed: number
    readonly total: number
  }
  readonly listings: number
  readonly orders: number
  readonly licenses: number
  readonly consumptions: number
  readonly usage: {
    readonly reportedRows: number
    readonly unreportedRows: number
    readonly byPerson: readonly GodUsage[]
  }
  /** How many audited operator reads exist after this one. 本次之后已留痕的运营者读取次数。 */
  readonly auditRows: number
}

/** The operator capability. 运营者能力。 */
export interface OperatorApi {
  /**
   * Read the whole economy and append one audit row.
   * @param input - the operator id to record; defaults to a panel label.
   * @returns the god view.
   */
  godView(input: { readonly operatorId?: string }): Promise<GodView>
}

/**
 * Count rows per key.
 * @param keys - the keys to count.
 * @returns the counts.
 */
function countsOf(keys: readonly string[]): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const key of keys) counts[key] = (counts[key] ?? 0) + 1
  return counts
}

/**
 * Aggregate usage rows per person.
 * @param rows - the usage rows.
 * @returns the aggregated usage view.
 */
function usageView(rows: readonly {
  readonly owner_id: string
  readonly session_id: string
  readonly uncached_input_tokens: number
  readonly output_tokens: number
  readonly cache_read_tokens: number
  readonly cache_write_tokens: number
  readonly reported: boolean
}[]): GodView['usage'] {
  const people = new Map<string, { sessions: Set<string>; uncached: number; output: number; read: number; write: number; reported: boolean }>()
  for (const row of rows) {
    const person = people.get(row.owner_id) ?? { sessions: new Set<string>(), uncached: 0, output: 0, read: 0, write: 0, reported: true }
    person.sessions.add(row.session_id)
    person.uncached += row.uncached_input_tokens
    person.output += row.output_tokens
    person.read += row.cache_read_tokens
    person.write += row.cache_write_tokens
    person.reported = person.reported && row.reported
    people.set(row.owner_id, person)
  }
  return {
    reportedRows: rows.filter(row => row.reported).length,
    unreportedRows: rows.filter(row => !row.reported).length,
    byPerson: [...people.entries()].map(([personId, person]) => ({
      personId, sessions: person.sessions.size, uncachedInputTokens: person.uncached,
      outputTokens: person.output, cacheReadTokens: person.read, cacheWriteTokens: person.write,
      reported: person.reported,
    })),
  }
}

/**
 * Read every committed row into the god view and audit the look.
 * @param runtime - the runtime.
 * @param operatorId - who is looking.
 * @returns the god view.
 */
async function godViewOf(runtime: EconomyRuntime, operatorId: string): Promise<GodView> {
  const accounts = await runtime.repos.accounts.find()
  const recycle = accounts.find(account => account.id === runtime.recycle())?.available ?? 0
  const settlements = await runtime.repos.settlements.find()
  const usageRows = await runtime.repos.usage.find()
  await runtime.repos.operatorReads.save({
    id: runtime.newId('opread'), operator_id: operatorId, target_person_id: '', create_time: runtime.now(),
  })
  return {
    asOf: runtime.now(),
    supply: accounts.reduce((sum, account) => sum + account.available + account.held, 0),
    recycle,
    accounts: accounts.map(account => ({
      ownerKind: account.owner_kind, ownerId: account.owner_id, controllerId: account.controller_id,
      available: account.available, held: account.held,
    })),
    quests: countsOf((await runtime.repos.quests.find()).map(quest => quest.status)),
    settlements: {
      paid: settlements.filter(row => row.status === 'paid').length,
      refunded: settlements.filter(row => row.status === 'refunded').length,
      disputed: settlements.filter(row => row.status === 'disputed').length,
      total: settlements.length,
    },
    listings: (await runtime.repos.listings.find()).length,
    orders: (await runtime.repos.orders.find()).length,
    licenses: (await runtime.repos.licenses.find()).length,
    consumptions: (await runtime.repos.consumptions.find()).length,
    usage: usageView(usageRows),
    auditRows: (await runtime.repos.operatorReads.find()).length,
  }
}

/**
 * Build the operator API over one runtime.
 * @param runtime - the runtime.
 * @returns the API.
 */
export function operatorApi(runtime: EconomyRuntime): OperatorApi {
  return {
    godView: async input => await godViewOf(runtime, input.operatorId ?? 'operator_panel'),
  }
}
