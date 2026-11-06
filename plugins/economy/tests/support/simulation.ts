/**
 * The long-horizon simulation: one closed economy over many rounds, measuring the
 * metrics `docs/economy/usability.md §3` asks for instead of only the invariants.
 *
 * It exercises the paths short probes cannot: price revisions before a claim,
 * disputes resolved in a later round, repeated purchases with counted licenses,
 * and the evolution loop (propose → trial → promote → reuse) steering later work.
 *
 * 长周期仿真：一个封闭经济跑很多轮，测量 `docs/economy/usability.md §3` 要的指标，而不只是不变量。
 *
 * 它走短探针走不到的路径：接取前的议价修订、下一轮才解决的争议、带次数授权的重复购买，以及进化循环
 * （提出 → 试验 → 晋升 → 复用）对后续工作的引导。
 *
 * @module @veren/economy/tests/support/simulation
 */

import { boot, party, type Harness } from './harness.ts'
import { metricsOf, type LongMetrics } from './simulation-metrics.ts'
import { usageFromHost, type Party } from '@veren/economy-domain'

/** One run's configuration. 一次运行的配置。 */
export interface LongOptions {
  readonly rounds: number
  readonly persons: number
  readonly seed: number
  /** Rounds after which to snapshot the metrics (steady-state trend). 在这些轮之后取指标快照（看稳态趋势）。 */
  readonly snapshotRounds?: readonly number[]
  /** Calibration knobs; defaults keep the recorded baseline. 校准旋钮；默认值保持已记录的基线。 */
  readonly starterBudget?: number
  readonly marketFeeBps?: number
  readonly craftReviewFee?: number
}

/** A steady-state run: the final metrics plus the requested snapshots. 稳态运行：最终指标与所取快照。 */
export interface LongRunResult {
  readonly final: LongMetrics
  readonly snapshots: ReadonlyArray<{ readonly round: number; readonly metrics: LongMetrics }>
}

/** A deterministic pseudo-random generator. 确定性伪随机生成器。 */
export function seeded(seed: number): () => number {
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

/**
 * Record one model action's usage; an unreported call keeps its marker.
 * @param harness - the harness.
 * @param who - the acting person.
 * @param reported - whether the provider returned usage.
 * @param sessionId - the session the action belongs to.
 */
async function recordAction(harness: Harness, who: Party, reported: boolean, sessionId: string): Promise<void> {
  await harness.economy.patron.recordUsage({
    personId: who.personId, sessionId, reported,
    usage: usageFromHost(reported
      ? { uncachedInputTokens: 120, outputTokens: 60, cacheReadTokens: 30, cacheWriteTokens: 10 }
      : {}),
  })
}

/**
 * Publish one quest and give it a pre-claim price revision when the coin says so.
 * @param harness - the harness.
 * @param publisher - the publisher.
 * @param worker - the future worker, also the proposal's author.
 * @param reward - the starting reward.
 * @param random - the generator.
 * @param key - the unique business-key suffix.
 * @returns the quest, or undefined when the publisher is out of funds.
 */
async function publishAndMaybeRevise(
  harness: Harness, publisher: Party, worker: Party, reward: number, random: () => number, key: string,
): Promise<Awaited<ReturnType<Harness['economy']['quests']['publish']>> | undefined> {
  try {
    const quest = await harness.economy.quests.publish({
      publisher, title: `long ${key}`, requirements: [], acceptance: ['the sample passes'],
      reward, idempotencyKey: `long:${key}`,
    })
    if (random() >= 0.5) return quest
    const proposal = await harness.economy.social.propose({
      actor: worker, referenceKind: 'quest', referenceId: quest.id, revision: quest.revision,
      body: 'raise the reward a little', amount: reward + 5,
    })
    await harness.economy.social.decide({ negotiationId: proposal.id, actor: publisher, accepted: true })
    return await harness.economy.social.apply({ negotiationId: proposal.id, actor: publisher })
  } catch {
    return undefined
  }
}

/**
 * Claim, deliver and decide one quest, leaving a dispute for a later round.
 * @param harness - the harness.
 * @param questId - the quest.
 * @param worker - the claimant.
 * @param reviewer - the independent reviewer.
 * @param random - the generator.
 * @param key - the unique business-key suffix.
 */
async function completeQuest(
  harness: Harness, questId: string, worker: Party, reviewer: Party, random: () => number, key: string,
): Promise<void> {
  try {
    await harness.economy.quests.claim({ questId, claimant: worker })
    await harness.economy.quests.submit({ questId, actor: worker, summary: 'delivered', evidence: ['spec'] })
    const roll = random()
    if (roll < 0.1) {
      await harness.economy.quests.settle({ questId, actor: reviewer, verdict: 'disputed', reason: 'evidence contested' })
      return
    }
    await harness.economy.quests.settle({
      questId, actor: reviewer, verdict: roll < 0.85 ? 'approved' : 'refund',
      reason: roll < 0.85 ? 'meets the criteria' : 'does not meet the criteria',
    })
  } catch {
    // 状态冲突只意味着这条任务这一轮没走完；仿真统计实际发生的结果。
    // A state conflict only means this quest did not finish this round; metrics count what happened.
  }
}

/**
 * Produce one counted-license asset and sell it, then consume two uses.
 * @param harness - the harness.
 * @param author - the author.
 * @param buyer - the buyer.
 * @param random - the generator.
 * @param key - the unique business-key suffix.
 */
async function sellCountedLicense(
  harness: Harness, author: Party, buyer: Party, random: () => number, key: string,
): Promise<void> {
  try {
    const craft = await harness.economy.crafts.create({
      author, kind: 'tool', title: `long tool ${key}`, artifactRef: `artifact://long/${key}`,
      dependencies: [], testEvidence: ['spec'], price: 20 + Math.floor(random() * 30),
      licenseMode: 'uses', licenseUses: 3, idempotencyKey: `long:tool:${key}`,
    })
    await harness.economy.crafts.fund({ craftId: craft.id, actor: author })
    await harness.economy.crafts.advance({ craftId: craft.id, actor: author, to: 'testing' })
    await harness.economy.crafts.advance({ craftId: craft.id, actor: author, to: 'review' })
    await harness.economy.crafts.review({ craftId: craft.id, reviewer: party('reviewer'), verdict: 'approve' })
    const listing = (await harness.economy.market.search({ kind: 'tool' }))[0]
    if (listing === undefined) return
    const quote = await harness.economy.market.quote({ listingId: listing.id, buyerController: buyer.controllerId })
    await harness.economy.market.buy({ quote, buyer, idempotencyKey: `long:order:${key}` })
    const license = (await harness.economy.rights.list({ ownerId: buyer.personId }))[0]
    if (license === undefined) return
    await harness.economy.rights.consume({ licenseId: license.id, executionId: `long:${key}:1` })
    await harness.economy.rights.consume({ licenseId: license.id, executionId: `long:${key}:2` })
  } catch {
    // 同上：这一轮这笔交易没成，不影响其余统计。
    // Same as above: a failed trade this round does not stop the rest of the measurement.
  }
}

/**
 * Run the evolution loop once: propose, trial with three samples, promote.
 * @param harness - the harness.
 * @param author - the author.
 * @param key - the unique business-key suffix.
 */
async function evolveOnce(harness: Harness, author: Party, key: string): Promise<void> {
  try {
    const environment = {
      observedInputs: ['summarise a PR'], environmentFacts: ['repo readable'],
      acceptanceRefs: ['summary file'], budgetClass: 'small', evidenceVersion: 'v1',
    }
    const niche = await harness.economy.evolution.registerNiche(environment)
    const candidate = await harness.economy.evolution.propose({
      authorId: author.personId, nicheKey: niche.niche_key, capabilityKey: 'summarise-pr', assetKind: 'skill',
      title: 'summary', artifactRef: `artifact://long/${key}`, versionLabel: '1', parentIds: [], motive: 'initial',
    })
    await harness.economy.evolution.trial({
      actorId: author.personId, candidateId: candidate.id, budgetVc: 0, budgetTokens: 100, spentVc: 0,
      spentTokens: 80, sampleSize: 3, acceptanceResults: ['passed', 'passed', 'passed'],
      dimensions: { accepted: 3, rejected: 0, tokens: 240, externalCost: 0, humanInterventions: 1 },
      evidenceRefs: [`session:${key}`], idempotencyKey: `long:trial:${key}`,
    })
    await harness.economy.evolution.promote({
      nicheKey: niche.niche_key, candidateId: candidate.id, decisionBy: 'reviewer', evidenceRefs: [`session:${key}`],
    })
  } catch {
    // 晋升是可选结果；失败只说明这一轮没有新默认。
    // Promotion is an optional outcome; a failure only means no new default this round.
  }
}

/**
 * Run one long simulation and read its metrics back.
 * @param options - rounds, person count and seed.
 * @returns the measured result.
 */
export async function runLongSimulation(options: LongOptions): Promise<LongMetrics> {
  return (await runSteadySimulation(options)).final
}

/**
 * Run the rounds, snapshotting the metrics at the requested checkpoints.
 *
 * A steady-state claim needs the trend, not only the last number: the same
 * committed-row reader runs at each checkpoint, so every snapshot is comparable.
 *
 * @param options - rounds, person count, seed and the snapshot rounds.
 * @returns the final metrics plus the snapshots.
 */
export async function runSteadySimulation(options: LongOptions): Promise<LongRunResult> {
  const starterBudget = options.starterBudget ?? 1_000
  const harness = await boot({
    starterBudget, marketFeeBps: options.marketFeeBps ?? 200,
    craftReviewFee: options.craftReviewFee ?? 20, autoSync: false,
  })
  const random = seeded(options.seed)
  const roster = Array.from({ length: options.persons }, (_, index) => party(`long${String(index)}`))
  const publishers = roster.slice(0, Math.floor(roster.length * 0.75))
  const issued = starterBudget * roster.length
  const snapshotRounds = new Set(options.snapshotRounds ?? [])
  const snapshots: Array<{ round: number; metrics: LongMetrics }> = []
  let actions = 0
  try {
    for (const person of roster) await harness.economy.ledger.grantStarter(person)
    for (let round = 0; round < options.rounds; round += 1) {
      actions = await runRound(harness, roster, publishers, random, round, actions)
      const finished = round + 1
      if (snapshotRounds.has(finished)) {
        snapshots.push({ round: finished, metrics: await metricsOf(harness, roster, issued, actions) })
      }
    }
    return { final: await metricsOf(harness, roster, issued, actions), snapshots }
  } finally {
    await harness.dispose()
  }
}

/**
 * Resolve up to two disputes left by earlier rounds with a fresh independent reviewer.
 * @param harness - the harness.
 * @param roster - the persons.
 * @param random - the generator.
 */
async function resolveDisputes(harness: Harness, roster: readonly Party[], random: () => number): Promise<void> {
  const disputed = (await harness.runtime.repos.quests.find()).filter(quest => quest.status === 'disputed').slice(0, 2)
  for (const quest of disputed) {
    const candidates = roster.filter(person =>
      person.personId !== quest.publisher_id && person.personId !== quest.claimant_id)
    try {
      await harness.economy.quests.settle({
        questId: quest.id, actor: pick(random, candidates),
        verdict: random() < 0.6 ? 'approved' : 'refund', reason: 'resolved after review',
      })
    } catch {
      // 同轮新产生的争议可能刚被另一方解决；这里只处理仍待裁决的。
      // A dispute raised this round may already be resolved; only pending ones are handled here.
    }
  }
}

/**
 * Play one round of work, purchases and occasional disputes or evolution.
 * @returns the updated action counter.
 */
async function runRound(
  harness: Harness, roster: readonly Party[], publishers: readonly Party[], random: () => number,
  round: number, actions: number,
): Promise<number> {
  let recorded = 0
  if (round > 0) await resolveDisputes(harness, roster, random)
  for (let index = 0; index < publishers.length; index += 1) {
    const publisher = publishers[index] as Party
    const worker = pick(random, roster.filter(person => person.personId !== publisher.personId))
    const reviewer = pick(random, roster.filter(person => person.personId !== publisher.personId && person.personId !== worker.personId))
    const key = `${String(round)}-${String(index)}`
    const quest = await publishAndMaybeRevise(harness, publisher, worker, 20 + Math.floor(random() * 40), random, key)
    if (quest === undefined) continue
    await recordAction(harness, publisher, random() < 0.9, `session:${key}`)
    recorded += 1
    await completeQuest(harness, quest.id, worker, reviewer, random, key)
    await recordAction(harness, reviewer, random() < 0.9, `session:${key}:review`)
    recorded += 1
  }
  if (round % 3 === 0) await sellCountedLicense(harness, publishers[0] as Party, pick(random, roster), random, String(round))
  if (round % 5 === 0) await evolveOnce(harness, publishers[0] as Party, String(round))
  return actions + recorded
}
