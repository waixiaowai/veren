/**
 * Social: negotiation attached to an economic reference.
 *
 * A discussion can propose a new reward, but saying "deal" in chat moves no
 * money. The proposal is recorded against a specific revision, the counterparty
 * accepts it, and only the explicit apply step writes the new quest revision —
 * so a conversation can never be mistaken for a transaction.
 *
 * 社交：挂在经济引用上的协商。
 *
 * 讨论可以提议新的奖励，但在聊天里说「成交」不会移动任何资金。提议记录在具体版本上，对方接受，
 * 只有显式的应用步骤才写入新的任务版本——因此对话永远不会被误认为一笔交易。
 *
 * @module @veren/economy/social
 */

import type { EntityManager } from '@veren/orm'
import { assertAmount, economyError, type Party } from '@veren/economy-domain'
import type { EconomyNegotiationEntity, EconomyQuestEntity } from '@veren/economy-store'
import { ensureAccountIn, postIn } from './ledger.ts'
import { economicIds } from './ids.ts'
import { repositoriesOf, type EconomyRuntime } from './runtime.ts'

/** Which economic object a proposal argues about. 提议争论的经济对象。 */
export type ReferenceKind = 'quest' | 'listing' | 'order' | 'settlement'

/** One proposal. 一条提议。 */
export interface ProposalInput {
  readonly actor: Party
  readonly referenceKind: ReferenceKind
  readonly referenceId: string
  /** The revision the proposal was made against. 提议针对的版本。 */
  readonly revision: number
  readonly body: string
  /** The proposed new amount, when the proposal is about price. 议价提议的新金额。 */
  readonly amount?: number | undefined
}

/**
 * Record one proposal against one economic revision.
 * @param runtime - the runtime.
 * @param input - the proposal.
 * @returns the stored negotiation.
 */
export async function propose(runtime: EconomyRuntime, input: ProposalInput): Promise<EconomyNegotiationEntity> {
  if (input.body.trim() === '') throw economyError('queryInvalid', 'a proposal needs a body', { field: 'body' })
  if (input.revision < 1) throw economyError('queryInvalid', 'a proposal needs a positive revision', { field: 'revision' })
  if (input.amount !== undefined) assertAmount(input.amount, 'amount')
  const row: EconomyNegotiationEntity = {
    id: runtime.newId('negotiation'), reference_kind: input.referenceKind, reference_id: input.referenceId,
    revision: input.revision, proposer_id: input.actor.personId, proposer_controller: input.actor.controllerId,
    body: input.body.trim(), amount: input.amount ?? null, status: 'open', create_time: runtime.now(),
    decided_at: null,
  }
  await runtime.repos.negotiations.save(row)
  return row
}

/**
 * Accept or reject one proposal as the counterparty.
 * @param runtime - the runtime.
 * @param input - the proposal, the actor and the decision.
 * @returns the updated negotiation.
 */
export async function decideProposal(runtime: EconomyRuntime, input: {
  readonly negotiationId: string
  readonly actor: Party
  readonly accepted: boolean
}): Promise<EconomyNegotiationEntity> {
  const row = await requireNegotiation(runtime, input.negotiationId)
  if (row.status !== 'open') throw economyError('stateConflict', `proposal ${row.id} is ${row.status}`, {})
  if (input.actor.personId === row.proposer_id || input.actor.controllerId === row.proposer_controller) {
    throw economyError('conflictOfInterest', 'a proposal is decided by its counterparty, not its author', {})
  }
  const next: EconomyNegotiationEntity = {
    ...row, status: input.accepted ? 'accepted' : 'rejected', decided_at: runtime.now(),
  }
  await runtime.repos.negotiations.save(next)
  return next
}

/**
 * Apply an accepted price proposal to its quest by writing a new revision.
 *
 * The reward change is a real money movement: increasing tops up the hold,
 * decreasing returns the difference to the publisher. Both are idempotent by a
 * revision-specific business key.
 * @param runtime - the runtime.
 * @param input - the accepted proposal and the actor applying it.
 * @returns the revised quest.
 */
export async function applyProposal(runtime: EconomyRuntime, input: {
  readonly negotiationId: string
  readonly actor: Party
}): Promise<EconomyQuestEntity> {
  const proposal = await requireNegotiation(runtime, input.negotiationId)
  if (proposal.status !== 'accepted') throw economyError('stateConflict', `proposal ${proposal.id} is ${proposal.status}`, {})
  if (proposal.reference_kind !== 'quest' || proposal.amount === null) {
    throw economyError('stateConflict', 'only an accepted quest price proposal can be applied', {})
  }
  return await runtime.transaction(async manager => {
    const repos = repositoriesOf(manager)
    const quest = await repos.quests.findOneBy({ id: proposal.reference_id })
    if (quest === undefined) throw economyError('notFound', `no quest ${proposal.reference_id}`, {})
    assertPartyToProposal(proposal, quest, input.actor)
    if (quest.status !== 'open') throw economyError('stateConflict', `quest ${quest.id} is ${quest.status}`, {})
    const reward = proposal.amount as number
    await moveReward(runtime, manager, quest, reward)
    const hold = await repos.holds.findOneBy({ id: quest.hold_id })
    if (hold === undefined) throw economyError('notFound', `no hold ${quest.hold_id}`, {})
    await repos.holds.save({ ...hold, amount: reward, update_time: runtime.now() })
    const next: EconomyQuestEntity = { ...quest, reward, revision: quest.revision + 1, update_time: runtime.now() }
    await repos.quests.save(next)
    return next
  })
}

/**
 * Refuse a caller that is neither the proposer nor the quest's publisher.
 * @param proposal - the accepted proposal.
 * @param quest - its quest.
 * @param actor - the applying party.
 */
function assertPartyToProposal(
  proposal: EconomyNegotiationEntity, quest: EconomyQuestEntity, actor: Party,
): void {
  const isProposer = actor.controllerId === proposal.proposer_controller
  const isPublisher = actor.controllerId === quest.publisher_controller
  if (!isProposer && !isPublisher) throw economyError('forbidden', 'only a party to the proposal may apply it', {})
}

/**
 * Move the reward difference between the publisher's buckets.
 * @param runtime - the runtime.
 * @param manager - the transaction manager.
 * @param quest - the open quest.
 * @param reward - the new reward.
 */
async function moveReward(
  runtime: EconomyRuntime, manager: EntityManager, quest: EconomyQuestEntity, reward: number,
): Promise<void> {
  const delta = reward - quest.reward
  if (delta === 0) return
  const account = await ensureAccountIn(repositoriesOf(manager), runtime, {
    ownerKind: 'person', ownerId: quest.publisher_id, controllerId: quest.publisher_controller,
  })
  const accountId = economicIds.account(account.id)
  const key = `quest:${quest.id}:rev${String(quest.revision + 1)}`
  const amount = Math.abs(delta)
  await postIn(manager, runtime, {
    businessKey: `${key}:${delta > 0 ? 'topup' : 'reduce'}`, kind: 'revision', referenceId: quest.id,
    legs: delta > 0
      ? [{ accountId, bucket: 'available', direction: 'debit', amount },
        { accountId, bucket: 'held', direction: 'credit', amount }]
      : [{ accountId, bucket: 'held', direction: 'debit', amount },
        { accountId, bucket: 'available', direction: 'credit', amount }],
  })
}

/**
 * Load one negotiation or refuse with `ECON_NOT_FOUND`.
 * @param runtime - the runtime.
 * @param negotiationId - the proposal.
 * @returns the row.
 */
export async function requireNegotiation(runtime: EconomyRuntime, negotiationId: string): Promise<EconomyNegotiationEntity> {
  const row = await runtime.repos.negotiations.findOneBy({ id: negotiationId })
  if (row === undefined) throw economyError('notFound', `no negotiation ${negotiationId}`, {})
  return row
}
