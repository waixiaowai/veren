/**
 * Policy: the published economy parameters, the token budget and the health view.
 *
 * Parameters are versioned rows rather than mutable fields, so an old order can
 * still be settled under the terms it was quoted with. Nothing here writes a
 * balance: policy changes prices and limits, never money. The health view is an
 * aggregate projection over the other modules, not a second ledger.
 *
 * 政策：已发布的经济参数、token 预算与健康视图。
 *
 * 参数是带版本的行而不是可变字段，因此旧订单仍可按其报价时的条款结算。这里没有任何东西写余额：
 * 政策改变价格与限额，绝不改变资金。健康视图是对其他模块的聚合投影，不是第二本账。
 *
 * @module @veren/economy/policy
 */

import { assertFeeBps, assertTokenBudget, economyError, usageFromHost } from '@veren/economy-domain'
import type { EconomyParametersEntity, EconomyQuestEntity } from '@veren/economy-store'
import { tokensOf } from './patron.ts'
import { repositoriesOf, type EconomyRuntime } from './runtime.ts'

/** What one health snapshot reports. 一份健康快照报告的内容。 */
export interface EconomyHealth {
  readonly supply: number
  readonly recycleBalance: number
  readonly quests: Readonly<Record<string, number>>
  readonly ordersGranted: number
  readonly relatedOrders: number
  readonly settledRewards: number
  readonly disputes: number
  readonly modelTokens: number
  readonly unreportedUsageCalls: number
}

/**
 * Read the newest published parameters, creating the first version from the
 * plugin configuration when the table is empty.
 * @param runtime - the runtime.
 * @returns the parameters row.
 */
export async function parametersOf(runtime: EconomyRuntime): Promise<EconomyParametersEntity> {
  const rows = await runtime.repos.parameters.find()
  const newest = rows.reduce<EconomyParametersEntity | undefined>(
    (best, row) => (best === undefined || row.version > best.version ? row : best), undefined,
  )
  if (newest !== undefined) return newest
  const first: EconomyParametersEntity = {
    id: runtime.newId('params'), version: 1, market_fee_bps: runtime.config.marketFeeBps,
    craft_review_fee: runtime.config.craftReviewFee, starter_budget: runtime.config.starterBudget,
    updated_by: 'system', create_time: runtime.now(),
  }
  try {
    await runtime.repos.parameters.save(first)
    return first
  } catch (error: unknown) {
    const raced = await runtime.repos.parameters.findOneBy({ version: 1 })
    if (raced !== undefined) return raced
    throw error
  }
}

/**
 * Publish one new parameter version. Old orders keep the terms they snapshotted.
 * @param runtime - the runtime.
 * @param input - the new values and who published them.
 * @returns the new row.
 */
export async function setParameters(runtime: EconomyRuntime, input: {
  readonly marketFeeBps: number
  readonly craftReviewFee: number
  readonly starterBudget: number
  readonly updatedBy: string
}): Promise<EconomyParametersEntity> {
  assertFeeBps(input.marketFeeBps)
  for (const value of [input.craftReviewFee, input.starterBudget]) {
    if (!Number.isSafeInteger(value) || value < 0) throw economyError('amountInvalid', 'a parameter must be a non-negative integer', { field: 'parameters' })
  }
  if (input.updatedBy.trim() === '') throw economyError('reasonRequired', 'a parameter change needs its operator', { field: 'updatedBy' })
  const current = await parametersOf(runtime)
  const row: EconomyParametersEntity = {
    id: runtime.newId('params'), version: current.version + 1, market_fee_bps: input.marketFeeBps,
    craft_review_fee: input.craftReviewFee, starter_budget: input.starterBudget,
    updated_by: input.updatedBy, create_time: runtime.now(),
  }
  await runtime.repos.parameters.save(row)
  return row
}

/**
 * Assert one model call fits the person's token budget for its period.
 * @param runtime - the runtime.
 * @param input - the person, the period start and the estimate.
 * @returns true when the estimate fits.
 */
export async function guardTokenBudget(runtime: EconomyRuntime, input: {
  readonly personId: string
  readonly since: number
  readonly estimatedTokens: number
  readonly limitTokens: number
}): Promise<boolean> {
  const used = await tokensOf(runtime, input.personId, input.since)
  return assertTokenBudget(used, input.limitTokens, input.estimatedTokens)
}

/**
 * Compute the aggregate health snapshot from the durable tables.
 * @param runtime - the runtime.
 * @returns the snapshot.
 */
export async function healthOf(runtime: EconomyRuntime): Promise<EconomyHealth> {
  const repos = runtime.repos
  const accounts = await repos.accounts.find()
  const quests = await repos.quests.find()
  const orders = await repos.orders.find()
  const listings = await repos.listings.find()
  const settlements = await repos.settlements.find()
  const usage = await repos.usage.find()
  const authorOf = new Map(listings.map(listing => [listing.id, listing.author_controller]))
  return {
    supply: accounts.reduce((total, account) => total + account.available + account.held, 0),
    recycleBalance: accounts.filter(account => account.owner_kind === 'system')
      .reduce((total, account) => total + account.available, 0),
    quests: countByStatus(quests),
    ordersGranted: orders.filter(order => order.status === 'granted').length,
    relatedOrders: orders.filter(order => authorOf.get(order.listing_id) === order.buyer_controller).length,
    settledRewards: settlements.filter(row => row.status === 'paid')
      .reduce((total, row) => total + (quests.find(quest => quest.id === row.quest_id)?.reward ?? 0), 0),
    disputes: settlements.filter(row => row.status === 'disputed').length,
    modelTokens: usage.reduce((total, row) => total + usageFromHost({
      uncachedInputTokens: row.uncached_input_tokens, outputTokens: row.output_tokens,
      cacheReadTokens: row.cache_read_tokens, cacheWriteTokens: row.cache_write_tokens,
    }).uncachedInputTokens + row.output_tokens + row.cache_read_tokens + row.cache_write_tokens, 0),
    unreportedUsageCalls: usage.filter(row => !row.reported).length,
  }
}

/**
 * Count quests by their status.
 * @param quests - the quest rows.
 * @returns one count per status seen.
 */
function countByStatus(quests: readonly EconomyQuestEntity[]): Readonly<Record<string, number>> {
  const counts: Record<string, number> = {}
  for (const quest of quests) counts[quest.status] = (counts[quest.status] ?? 0) + 1
  return counts
}

/**
 * Read the repositories policy needs; exported for tests that assert versions.
 * @param runtime - the runtime.
 * @returns the repository set.
 */
export function paramRepos(runtime: EconomyRuntime) {
  return repositoriesOf(runtime.manager)
}
