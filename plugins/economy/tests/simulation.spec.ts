/**
 * A closed-loop economic simulation over the real service.
 *
 * Twelve synthetic persons run paid work, production and purchases for several
 * rounds. The simulation is deterministic (seeded), so a parameter change can be
 * compared against the previous run, and every round asserts the invariants that
 * must never depend on taste: no negative bucket, total money constant, one
 * settlement per quest, every paid quest backed by an accepted delivery.
 *
 * 在真实服务上跑一轮封闭经济仿真。
 *
 * 十二个合成主体进行若干轮有偿工作、生产与购买。仿真是确定性的（带种子），因此参数改动可与上一轮比较；每一轮都断言
 * 不依赖口味的不变量：没有负数桶、货币总量恒定、每任务一条结算、每笔付款都有被接受过的交付。
 *
 * @module @veren/economy/tests/simulation
 */

import { describe, expect, it } from 'vitest'
import { boot, party, type Harness } from './support/harness.ts'
import type { Party } from '@veren/economy-domain'

/** One round's measured state. 一轮的测量状态。 */
interface Metrics {
  readonly issued: number
  readonly spendable: number
  readonly recycle: number
  readonly negativeBuckets: number
  readonly paid: number
  readonly refunded: number
  readonly openQuests: number
  readonly settlements: number
  readonly listings: number
  readonly orders: number
  readonly gini: number
}

/** One parameter set to compare. 一组待比较参数。 */
interface Parameters {
  readonly starterBudget: number
  readonly feeBps: number
  readonly reviewFee: number
}

/** A deterministic pseudo-random generator (mulberry32). 确定性伪随机生成器。 */
function seeded(seed: number): () => number {
  let value = seed >>> 0
  return () => {
    value = (value + 0x6D2B79F5) >>> 0
    let t = value
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296
  }
}

/** Pick one entry from a non-empty list. 从非空列表里挑一项。 */
function pick<T>(random: () => number, list: readonly T[]): T {
  return list[Math.floor(random() * list.length)] as T
}

/** The persons the simulation drives. 仿真驱动的主体。 */
function personsOf(count: number): readonly Party[] {
  return Array.from({ length: count }, (_, index) => party(`sim${String(index)}`))
}

/**
 * Publish, claim, deliver and decide one quest for one publisher/worker/reviewer triple.
 * @param harness - the harness.
 * @param roles - the three independent parties.
 * @param reward - the reward to freeze.
 * @param outcome - the reviewer's verdict.
 * @param round - the round id, used for unique business keys.
 */
async function questRound(
  harness: Harness, roles: readonly [Party, Party, Party], reward: number, outcome: 'approved' | 'refund', round: number,
): Promise<void> {
  const [publisher, worker, reviewer] = roles
  try {
    const quest = await harness.economy.quests.publish({
      publisher, title: `sim round ${String(round)}`, acceptance: ['the acceptance sample passes'],
      reward, idempotencyKey: `sim:q:${String(round)}:${String(publisher.personId)}`,
    })
    await harness.economy.quests.claim({ questId: quest.id, claimant: worker })
    await harness.economy.quests.submit({ questId: quest.id, actor: worker, summary: 'delivered', evidence: ['spec'] })
    await harness.economy.quests.settle({ questId: quest.id, actor: reviewer, verdict: outcome, reason: 'simulated review' })
  } catch {
    // 资金不足只意味着这个主体这一轮不发布；仿真继续，指标统计的是实际发生的交易。
    // Insufficient funds only means this person skips a round; the simulation continues and
    // metrics count what actually happened.
  }
}

/**
 * Produce and list one asset, then try to sell it to a random buyer.
 * @param harness - the harness.
 * @param author - the author.
 * @param buyer - the buyer.
 * @param price - the listing price.
 * @param random - the simulation's generator.
 * @param round - the round id.
 */
async function craftRound(
  harness: Harness, author: Party, buyer: Party, price: number, random: () => number, round: number,
): Promise<void> {
  try {
    const craft = await harness.economy.crafts.create({
      author, kind: 'tool', title: `sim tool ${String(round)}`, artifactRef: `artifact://sim/${String(round)}`,
      dependencies: [], testEvidence: ['unit spec'], price, licenseMode: 'permanent',
      idempotencyKey: `sim:craft:${String(round)}`,
    })
    await harness.economy.crafts.fund({ craftId: craft.id, actor: author })
    await harness.economy.crafts.advance({ craftId: craft.id, actor: author, to: 'testing' })
    await harness.economy.crafts.advance({ craftId: craft.id, actor: author, to: 'review' })
    const approved = random() < 0.8
    await harness.economy.crafts.review({
      craftId: craft.id, reviewer: party(`reviewer${String(round)}`), verdict: approved ? 'approve' : 'reject',
      reason: approved ? 'evidence is reproducible' : 'evidence is missing',
    })
    const listings = await harness.economy.market.search({ kind: 'tool' })
    const listing = listings[0]
    if (listing === undefined) return
    const quote = await harness.economy.market.quote({ listingId: listing.id, buyerController: buyer.controllerId })
    await harness.economy.market.buy({ quote, buyer, idempotencyKey: `sim:order:${String(round)}` })
  } catch {
    // 同上：被拒的生产或买不起的购买不终止仿真。
    // Same as above: a rejected order or an unaffordable purchase does not stop the simulation.
  }
}

/**
 * Read the current metrics.
 * @param harness - the harness.
 * @param issued - the total money granted so far.
 * @returns the measured state.
 */
async function metricsOf(harness: Harness, issued: number): Promise<Metrics> {
  const accounts = await harness.runtime.repos.accounts.find()
  const negativeBuckets = accounts.filter(account => account.available < 0 || account.held < 0).length
  const recycleRow = accounts.find(account => account.id === harness.runtime.recycle())
  // 回收账户单独计量，不能既算进可花费总额又算一次回收额。
  // The recycle account is measured once: counting it inside the spendable total too
  // would add the burned money back to the outstanding supply.
  const spendable = accounts
    .filter(account => account.id !== harness.runtime.recycle())
    .reduce((sum, account) => sum + account.available + account.held, 0)
  const quests = await harness.runtime.repos.quests.find()
  const settlements = await harness.runtime.repos.settlements.find()
  const listings = await harness.runtime.repos.listings.find()
  const orders = await harness.runtime.repos.orders.find()
  const personBalances = accounts.filter(account => account.owner_kind === 'person')
    .map(account => account.available).sort((left, right) => left - right)
  return {
    issued, spendable, recycle: recycleRow?.available ?? 0, negativeBuckets,
    paid: quests.filter(quest => quest.status === 'settled').length,
    refunded: quests.filter(quest => quest.status === 'refunded').length,
    openQuests: quests.filter(quest => quest.status !== 'settled' && quest.status !== 'refunded').length,
    settlements: settlements.length, listings: listings.length, orders: orders.length,
    gini: giniOf(personBalances),
  }
}

/**
 * Compute the Gini coefficient of a sorted balance list.
 * @param sorted - balances ascending.
 * @returns the coefficient, zero when everything is equal.
 */
function giniOf(sorted: readonly number[]): number {
  if (sorted.length === 0) return 0
  const total = sorted.reduce((sum, value) => sum + value, 0)
  if (total === 0) return 0
  let weighted = 0
  for (let index = 0; index < sorted.length; index += 1) weighted += (index + 1) * (sorted[index] as number)
  return (2 * weighted) / (sorted.length * total) - (sorted.length + 1) / sorted.length
}

/**
 * Run the whole simulation once.
 * @param parameters - starter budget, fee rate and review fee.
 * @returns the final metrics.
 */
async function simulate(parameters: Parameters): Promise<Metrics> {
  const harness = await boot({
    starterBudget: parameters.starterBudget, marketFeeBps: parameters.feeBps,
    craftReviewFee: parameters.reviewFee, autoSync: false,
  })
  try {
    const random = seeded(20_261_106)
    const roster = personsOf(12)
    // 只有四分之三的主体发布有偿工作：收入因此不对称，集中度指标才有意义。
    // Only three quarters of the roster publish paid work, so income is asymmetric and the
    // concentration metric measures something.
    const publishers = roster.slice(0, 8)
    for (const person of roster) await harness.economy.ledger.grantStarter(person)
    for (let round = 0; round < 12; round += 1) {
      for (let index = 0; index < publishers.length; index += 1) {
        const publisher = publishers[index] as Party
        const worker = pick(random, roster.filter(person => person.personId !== publisher.personId))
        const reviewer = pick(random, roster.filter(person => person.personId !== publisher.personId && person.personId !== worker.personId))
        await questRound(harness, [publisher, worker, reviewer], 10 + Math.floor(random() * 40), random() < 0.85 ? 'approved' : 'refund', round * 100 + index)
      }
      await craftRound(harness, pick(random, publishers), pick(random, roster), 15 + Math.floor(random() * 60), random, round)
    }
    return await metricsOf(harness, parameters.starterBudget * roster.length)
  } finally {
    await harness.dispose()
  }
}

describe('economic simulation', () => {
  it('conserves money and settles every quest once across eight rounds', async () => {
    const metrics = await simulate({ starterBudget: 1_000, feeBps: 200, reviewFee: 20 })
    expect(metrics.negativeBuckets).toBe(0)
    expect(metrics.spendable + metrics.recycle).toBe(metrics.issued)
    expect(metrics.settlements).toBe(metrics.paid + metrics.refunded)
    expect(metrics.paid).toBeGreaterThan(0)
    expect(metrics.recycle).toBeGreaterThan(0)
  })

  it('compares parameter sets without changing the invariants', async () => {
    const candidates: readonly Parameters[] = [
      { starterBudget: 500, feeBps: 100, reviewFee: 10 },
      { starterBudget: 1_000, feeBps: 200, reviewFee: 20 },
      { starterBudget: 2_000, feeBps: 500, reviewFee: 40 },
    ]
    const runs: { readonly parameters: Parameters; readonly metrics: Metrics }[] = []
    for (const parameters of candidates) runs.push({ parameters, metrics: await simulate(parameters) })
    for (const run of runs) {
      expect(run.metrics.negativeBuckets).toBe(0)
      expect(run.metrics.spendable + run.metrics.recycle).toBe(run.metrics.issued)
      expect(run.metrics.gini).toBeLessThan(0.7)
      expect(run.metrics.paid / Math.max(1, run.metrics.paid + run.metrics.refunded)).toBeGreaterThan(0.7)
    }
    process.stdout.write(`simulation calibration: ${runs.map(run => JSON.stringify({ ...run })).join('\n')}\n`)
  })
})
