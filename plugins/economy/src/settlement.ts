/**
 * Settlement: the one place a quest's money reaches its final state.
 *
 * A settlement is decided from evidence, never from who is asking: the reviewer
 * must not be a party or a controller sibling, and the reason must be recorded.
 * The quest's unique settlement row means a duplicate notification, a retry and a
 * restart all find the first final result instead of paying twice.
 *
 * 结算：任务资金到达终局的唯一位置。
 *
 * 结算依据证据而不是谁在请求：审核者不得是任务一方或同一控制主体下的兄弟，且原因必须记录。
 * 任务唯一的结算行意味着重复通知、重试与重启都会找到首次终局结果，而不是付两次。
 *
 * @module @veren/economy/settlement
 */

import type { EntityManager } from '@veren/orm'
import {
  asControllerId, asPersonId, economyError, isConflictedReviewer,
  type Party, type QuestFacts, type QuestStatus,
} from '@veren/economy-domain'
import type { EconomyQuestEntity, EconomySettlementEntity } from '@veren/economy-store'
import { ensureAccountIn } from './ledger.ts'
import { releaseHoldIn, settleHoldIn } from './holds.ts'
import { economicIds } from './ids.ts'
import { requireQuest } from './quests.ts'
import { repositoriesOf, type EconomyRuntime } from './runtime.ts'

/** The verdicts a settlement may carry. 结算可携带的裁决。 */
export type Verdict = 'approved' | 'rejected' | 'refund' | 'disputed'

/** What a caller sees of one settlement. 调用方看到的一次结算。 */
export interface SettlementView {
  readonly questId: string
  readonly status: 'disputed' | 'paid' | 'refunded'
  readonly verdict: Verdict
  readonly transactionId: string | null
  readonly reason: string
}

/** One settlement request. 一次结算请求。 */
export interface SettlementInput {
  readonly questId: string
  /** The reviewer; must be independent of both parties. 审核者；必须与双方都无关联。 */
  readonly actor: Party
  readonly verdict: Verdict
  readonly reason: string
  readonly evidence?: readonly string[] | undefined
}

/**
 * Read the settlement of one quest if it exists.
 * @param runtime - the runtime.
 * @param questId - the quest.
 * @returns the view, or `undefined`.
 */
export async function readSettlement(runtime: EconomyRuntime, questId: string): Promise<SettlementView | undefined> {
  const row = await runtime.repos.settlements.findOneBy({ quest_id: questId })
  return row === undefined ? undefined : viewOf(row)
}

/**
 * Project one settlement row into the caller's view.
 * @param row - the stored row.
 * @returns the view.
 */
function viewOf(row: EconomySettlementEntity): SettlementView {
  return {
    questId: row.quest_id, status: row.status as SettlementView['status'],
    verdict: row.verdict as Verdict, transactionId: row.transaction_id, reason: row.reason,
  }
}

/**
 * Decide, dispute or refund one quest's settlement.
 * @param runtime - the runtime.
 * @param input - the request.
 * @returns the settlement view, stable across retries.
 */
export async function settleQuest(runtime: EconomyRuntime, input: SettlementInput): Promise<SettlementView> {
  const quest = await requireQuest(runtime, input.questId)
  const prior = await readSettlement(runtime, input.questId)
  if (prior !== undefined && prior.status !== 'disputed') return prior
  if (quest.status === 'settled' || quest.status === 'refunded') return prior ?? await staleFinal(runtime, quest)
  if (input.verdict === 'disputed') return await markDisputed(runtime, quest, input, prior)
  return await decideFinal(runtime, quest, input)
}

/**
 * Refuse a quest that claims a final state without a settlement row.
 * @param runtime - the runtime.
 * @param quest - the quest.
 * @returns never; throws.
 */
async function staleFinal(runtime: EconomyRuntime, quest: EconomyQuestEntity): Promise<never> {
  void runtime
  throw economyError('stateConflict', `quest ${quest.id} is already ${quest.status} without a settlement`, {
    questId: economicIds.quest(quest.id),
  })
}

/**
 * Record a dispute: no money moves and both parties keep waiting.
 * @param runtime - the runtime.
 * @param quest - the quest.
 * @param input - the request.
 * @param prior - the existing settlement, when one exists.
 * @returns the disputed view.
 */
async function markDisputed(
  runtime: EconomyRuntime, quest: EconomyQuestEntity, input: SettlementInput, prior: SettlementView | undefined,
): Promise<SettlementView> {
  if (prior !== undefined) return prior
  const now = runtime.now()
  const row: EconomySettlementEntity = {
    id: runtime.newId('settlement'), quest_id: quest.id, verdict: 'disputed', status: 'disputed',
    actor_id: input.actor.personId, reason: input.reason, evidence: input.evidence ?? [],
    transaction_id: null, create_time: now, update_time: now,
  }
  return await runtime.transaction(async manager => {
    const repos = repositoriesOf(manager)
    await repos.settlements.save(row)
    await repos.quests.save({ ...quest, status: 'disputed', revision: quest.revision + 1, update_time: now })
    return viewOf(row)
  })
}

/**
 * Pay or refund one quest, recovering a concurrent double decision by reading the
 * winner that the unique quest id allows.
 * @param runtime - the runtime.
 * @param quest - the quest.
 * @param input - the request.
 * @returns the final view.
 */
async function decideFinal(
  runtime: EconomyRuntime, quest: EconomyQuestEntity, input: SettlementInput,
): Promise<SettlementView> {
  if (quest.status !== 'submitted' && quest.status !== 'disputed') {
    throw economyError('stateConflict', `quest ${quest.id} is ${quest.status}, not awaiting a verdict`, { questId: economicIds.quest(quest.id) })
  }
  if (quest.claimant_id === null) throw economyError('stateConflict', 'a quest with no claimant cannot be settled', { questId: economicIds.quest(quest.id) })
  if (input.reason.trim() === '') throw economyError('reasonRequired', 'a settlement needs a recorded reason', { field: 'reason' })
  if (isConflictedReviewer(toFacts(quest), input.actor)) {
    throw economyError('conflictOfInterest', 'the reviewer is a party or shares a controller with one', { questId: economicIds.quest(quest.id) })
  }
  try {
    return await runtime.transaction(async manager => {
      const repos = repositoriesOf(manager)
      const current = await requireQuest(runtime, quest.id)
      if (input.verdict === 'approved') return await payOut(manager, runtime, current, input)
      return await refund(manager, runtime, current, input)
    })
  } catch (error: unknown) {
    const after = await readSettlement(runtime, quest.id)
    if (after !== undefined && after.status !== 'disputed') return after
    throw error
  }
}

/**
 * Pay the reward from the hold to the claimant and mark the quest settled.
 * @param manager - the transaction manager.
 * @param runtime - the runtime.
 * @param quest - the quest.
 * @param input - the request.
 * @returns the paid view.
 */
async function payOut(
  manager: EntityManager,
  runtime: EconomyRuntime, quest: EconomyQuestEntity, input: SettlementInput,
): Promise<SettlementView> {
  const repos = repositoriesOf(manager)
  const claimant = await ensureAccountIn(repos, runtime, {
    ownerKind: 'person', ownerId: quest.claimant_id as string,
    controllerId: quest.claimant_controller as string,
  })
  const receipt = await settleHoldIn(manager, runtime, {
    holdId: quest.hold_id, businessKey: `quest:${quest.id}:final`,
    credits: [{ accountId: economicIds.account(claimant.id), amount: quest.reward }],
  })
  const now = runtime.now()
  const settlement: EconomySettlementEntity = {
    id: runtime.newId('settlement'), quest_id: quest.id, verdict: 'approved', status: 'paid',
    actor_id: input.actor.personId, reason: input.reason, evidence: input.evidence ?? [],
    transaction_id: receipt.transactionId, create_time: now, update_time: now,
  }
  await saveSettlement(repos, settlement, quest.id)
  await repos.quests.save({ ...quest, status: 'settled', revision: quest.revision + 1, update_time: now })
  await awardReputation(repos, runtime, quest, 1, 'delivery')
  return viewOf(settlement)
}

/**
 * Return the hold to the publisher and mark the quest refunded.
 * @param manager - the transaction manager.
 * @param runtime - the runtime.
 * @param quest - the quest.
 * @param input - the request.
 * @returns the refunded view.
 */
async function refund(
  manager: EntityManager,
  runtime: EconomyRuntime, quest: EconomyQuestEntity, input: SettlementInput,
): Promise<SettlementView> {
  const repos = repositoriesOf(manager)
  const receipt = await releaseHoldIn(manager, runtime, { holdId: quest.hold_id, businessKey: `quest:${quest.id}:final` })
  const now = runtime.now()
  const settlement: EconomySettlementEntity = {
    id: runtime.newId('settlement'), quest_id: quest.id, verdict: input.verdict, status: 'refunded',
    actor_id: input.actor.personId, reason: input.reason, evidence: input.evidence ?? [],
    transaction_id: receipt.transactionId, create_time: now, update_time: now,
  }
  await saveSettlement(repos, settlement, quest.id)
  await repos.quests.save({ ...quest, status: 'refunded', revision: quest.revision + 1, update_time: now })
  await awardReputation(repos, runtime, quest, -1, 'delivery')
  return viewOf(settlement)
}

/**
 * Insert the settlement, or replace the disputed row it supersedes.
 * @param repos - the transaction repositories.
 * @param row - the settlement to store.
 * @param questId - the quest it belongs to.
 */
async function saveSettlement(
  repos: ReturnType<typeof repositoriesOf>, row: EconomySettlementEntity, questId: string,
): Promise<void> {
  const previous = await repos.settlements.findOneBy({ quest_id: questId })
  await repos.settlements.save(previous === undefined ? row : { ...row, id: previous.id, create_time: previous.create_time })
}

/**
 * Append one reputation event for the claimant.
 * @param repos - the transaction repositories.
 * @param runtime - the runtime.
 * @param quest - the quest.
 * @param delta - signed reputation change.
 * @param dimension - the reputation dimension.
 */
async function awardReputation(
  repos: ReturnType<typeof repositoriesOf>, runtime: EconomyRuntime, quest: EconomyQuestEntity,
  delta: number, dimension: string,
): Promise<void> {
  await repos.reputation.save({
    id: runtime.newId('rep'), person_id: quest.claimant_id as string, dimension, delta,
    reason: delta > 0 ? 'quest-approved' : 'quest-refused', reference_id: quest.id, create_time: runtime.now(),
  })
}

/**
 * Project the stored quest into the facts conflict detection reads.
 * @param quest - the quest.
 * @returns the facts.
 */
function toFacts(quest: EconomyQuestEntity): QuestFacts {
  return {
    publisherId: asPersonId(quest.publisher_id),
    publisherController: asControllerId(quest.publisher_controller),
    claimantId: quest.claimant_id === null ? undefined : asPersonId(quest.claimant_id),
    claimantController: quest.claimant_controller === null ? undefined : asControllerId(quest.claimant_controller),
    status: quest.status as QuestStatus,
  }
}
