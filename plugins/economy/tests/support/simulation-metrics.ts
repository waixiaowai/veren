/**
 * The long simulation's measured result and the read model that produces it.
 *
 * Metrics are computed from committed rows only, so a metric can never disagree
 * with the state a user would see: the same accounts, quests and usage rows.
 *
 * 长周期仿真的测量结果与产出它的读取模型。
 *
 * 指标只从已提交的行计算，因此指标不可能与用户看到的状态不一致：同一批账户、任务与用量行。
 *
 * @module @veren/economy/tests/support/simulation-metrics
 */

import type { Harness } from './harness.ts'
import type { Party } from '@veren/economy-domain'

/** The measured result of one long run. 一次长跑的测量结果。 */
export interface LongMetrics {
  readonly issued: number
  readonly spendable: number
  readonly recycle: number
  readonly negativeBuckets: number
  readonly paid: number
  readonly refunded: number
  readonly disputed: number
  readonly settlements: number
  readonly listings: number
  readonly orders: number
  readonly licenses: number
  readonly consumptions: number
  /** Model actions recorded, and how many carried a usage row (reported or marked). 记录的模型动作数与带用量行的数量。 */
  readonly actions: number
  readonly usageRows: number
  /** Paid quests whose worker was an independent controller. 接取者与发布者不同控制主体的已付任务。 */
  readonly externalPaid: number
  /** Accepted price proposals that changed a reward. 改变了奖励的已接受议价提议。 */
  readonly revisedPaid: number
  readonly gini: number
}

/**
 * Compute the Gini coefficient of balances.
 * @param balances - person balances.
 * @returns the coefficient.
 */
export function giniOf(balances: readonly number[]): number {
  if (balances.length === 0) return 0
  const sorted = [...balances].sort((left, right) => left - right)
  const total = sorted.reduce((sum, value) => sum + value, 0)
  if (total === 0) return 0
  let weighted = 0
  for (let index = 0; index < sorted.length; index += 1) weighted += (index + 1) * (sorted[index] as number)
  return (2 * weighted) / (sorted.length * total) - (sorted.length + 1) / sorted.length
}

/**
 * Read every long-run metric from the committed rows.
 * @param harness - the harness.
 * @param roster - the persons.
 * @param issued - the total money granted.
 * @param actions - the model actions recorded.
 * @returns the measured result.
 */
export async function metricsOf(
  harness: Harness, roster: readonly Party[], issued: number, actions: number,
): Promise<LongMetrics> {
  const accounts = await harness.runtime.repos.accounts.find()
  const recycleId = harness.runtime.recycle()
  const personIds = new Set(roster.map(person => person.personId))
  const personAccounts = accounts.filter(account => personIds.has(account.owner_id))
  const spendable = accounts.filter(account => account.id !== recycleId)
    .reduce((sum, account) => sum + account.available + account.held, 0)
  const quests = await harness.runtime.repos.quests.find()
  const paid = quests.filter(quest => quest.status === 'settled')
  return {
    issued, spendable, recycle: accounts.find(account => account.id === recycleId)?.available ?? 0,
    negativeBuckets: accounts.filter(account => account.available < 0 || account.held < 0).length,
    paid: paid.length, refunded: quests.filter(quest => quest.status === 'refunded').length,
    disputed: quests.filter(quest => quest.status === 'disputed').length,
    settlements: (await harness.runtime.repos.settlements.find()).length,
    listings: (await harness.runtime.repos.listings.find()).length,
    orders: (await harness.runtime.repos.orders.find()).length,
    licenses: (await harness.runtime.repos.licenses.find()).length,
    consumptions: (await harness.runtime.repos.consumptions.find()).length,
    actions, usageRows: (await harness.runtime.repos.usage.find()).length,
    externalPaid: paid.filter(quest => quest.claimant_controller !== quest.publisher_controller).length,
    revisedPaid: (await harness.runtime.repos.negotiations.find())
      .filter(negotiation => negotiation.amount !== null && negotiation.status === 'accepted').length,
    gini: giniOf(personAccounts.map(account => account.available)),
  }
}
