/**
 * Quests: publish funded work, claim it, deliver it, cancel it.
 *
 * Publishing is deliberately three steps rather than one: reserve the money,
 * record the quest, then expose it. If exposure fails, the reservation is
 * released, so a caller can never observe an open quest whose reward is not
 * actually frozen. Claiming checks the required licenses before it writes, and
 * the claimant's identity is the person, never a self-reported name.
 *
 * 任务：发布有资金的工作、接取、交付、取消。
 *
 * 发布刻意分三步而不是一步：冻结资金、记录任务、公开任务。若公开失败则释放冻结，因此调用方
 * 永远不会看到一个奖励并未真正冻结的公开任务。接取在写入前检查所需授权，接取者身份是人，
 * 绝不是自报的名字。
 *
 * @module @veren/economy/quests
 */

import {
  asControllerId, asPersonId, assertAmount, canCancelQuest, canDeliver, EconomyError, economyError,
  type EconomyErrorKind, type Party, type QuestFacts, type QuestStatus,
} from '@veren/economy-domain'
import type { EconomyDeliveryEntity, EconomyQuestEntity } from '@veren/economy-store'
import { accountOf } from './ledger.ts'
import { holdIn, releaseHoldIn } from './holds.ts'
import { economicIds } from './ids.ts'
import { guardSpend } from './patron.ts'
import { repositoriesOf, type EconomyRuntime } from './runtime.ts'

/** One publish request. 一次发布请求。 */
export interface QuestInput {
  readonly publisher: Party
  readonly title: string
  readonly body?: string | undefined
  readonly requirements: readonly string[]
  readonly acceptance: readonly string[]
  readonly requiredAssets?: readonly string[] | undefined
  readonly reward: number
  readonly expiresAt?: number | undefined
  /** The caller's idempotency key; one key is one quest. 调用方幂等键；一个键一条任务。 */
  readonly idempotencyKey: string
}

/**
 * Validate the fields a published quest may not omit.
 * @param input - the publish request.
 */
function validateQuest(input: QuestInput): void {
  if (input.title.trim() === '') throw economyError('stateConflict', 'a quest needs a title', { field: 'title' })
  assertAmount(input.reward, 'reward')
  if (input.acceptance.length === 0 || input.acceptance.some(item => item.trim() === '')) {
    throw economyError('stateConflict', 'a quest needs observable acceptance criteria', { field: 'acceptance' })
  }
}

/**
 * Read one quest or refuse with `ECON_NOT_FOUND`.
 * @param runtime - the runtime.
 * @param questId - the quest.
 * @returns the row.
 */
export async function requireQuest(runtime: EconomyRuntime, questId: string): Promise<EconomyQuestEntity> {
  const row = await runtime.repos.quests.findOneBy({ id: questId })
  if (row === undefined) throw economyError('notFound', `no quest ${questId}`, { questId: economicIds.quest(questId) })
  return row
}

/**
 * Publish one funded quest, or return the quest the key already published.
 * @param runtime - the runtime.
 * @param input - the publish request.
 * @returns the quest row.
 */
export async function publishQuest(runtime: EconomyRuntime, input: QuestInput): Promise<EconomyQuestEntity> {
  const existing = await runtime.repos.quests.findOneBy({ idempotency_key: input.idempotencyKey })
  if (existing !== undefined) return existing
  validateQuest(input)
  await guardSpend(runtime, input.publisher.personId, input.reward, `quest:${input.idempotencyKey}`)
  const questId = runtime.newId('quest')
  const accountId = await accountOf(runtime, {
    ownerKind: 'person', ownerId: input.publisher.personId, controllerId: input.publisher.controllerId,
  })
  const holdKey = `quest:${input.idempotencyKey}`
  try {
    await runtime.transaction(async manager => {
      const hold = await holdIn(manager, runtime, {
        accountId, amount: input.reward, purpose: 'quest', referenceId: questId, businessKey: holdKey,
      })
      await repositoriesOf(manager).quests.save(toQuestRow(runtime, questId, input, hold.id, 'funded'))
    })
    return await exposeQuest(runtime, questId)
  } catch (error: unknown) {
    await compensatePublish(runtime, questId, holdKey)
    if (error instanceof EconomyError && isPreCommitRefusal(error.kind)) throw error
    throw economyError('questPublishFailed', `quest ${questId} could not be published: ${String(error)}`, {
      questId: economicIds.quest(questId),
    })
  }
}

/**
 * Whether the failure means "nothing was reserved", which the caller must see as
 * itself rather than as a generic publish failure.
 * @param kind - the error kind.
 * @returns true for a refusal that happened before any reservation.
 */
function isPreCommitRefusal(kind: EconomyErrorKind): boolean {
  return kind === 'insufficientFunds' || kind === 'amountInvalid'
    || kind === 'allowanceExceeded' || kind === 'userApprovalRequired'
}

/**
 * Build the stored quest row from a publish request.
 * @param runtime - the runtime.
 * @param questId - the generated id.
 * @param input - the request.
 * @param holdId - the reservation id.
 * @param status - the initial state.
 * @returns the row.
 */
function toQuestRow(
  runtime: EconomyRuntime, questId: string, input: QuestInput, holdId: string, status: 'funded' | 'open',
): EconomyQuestEntity {
  const now = runtime.now()
  return {
    id: questId, publisher_id: input.publisher.personId, publisher_controller: input.publisher.controllerId,
    title: input.title.trim(), body: input.body ?? '', requirements: input.requirements,
    acceptance: input.acceptance, required_assets: input.requiredAssets ?? [], reward: input.reward,
    hold_id: holdId, status, task_id: null, claimant_id: null, claimant_controller: null,
    expires_at: input.expiresAt ?? null, idempotency_key: input.idempotencyKey, revision: 1,
    create_time: now, update_time: now,
  }
}

/**
 * Move a funded quest to open, which is its one exposure point.
 * @param runtime - the runtime.
 * @param questId - the quest.
 * @returns the open row.
 */
async function exposeQuest(runtime: EconomyRuntime, questId: string): Promise<EconomyQuestEntity> {
  return await runtime.transaction(async manager => {
    const repos = repositoriesOf(manager)
    const row = await repos.quests.findOneBy({ id: questId })
    if (row === undefined) throw economyError('notFound', `no quest ${questId}`, { questId: economicIds.quest(questId) })
    if (row.status === 'open') return row
    if (row.status !== 'funded') {
      throw economyError('stateConflict', `quest ${questId} is ${row.status}`, { questId: economicIds.quest(questId) })
    }
    const next: EconomyQuestEntity = { ...row, status: 'open', revision: row.revision + 1, update_time: runtime.now() }
    await repos.quests.save(next)
    return next
  })
}

/**
 * Undo a failed publish: release the reservation and mark the quest refunded.
 * @param runtime - the runtime.
 * @param questId - the quest that failed to expose.
 * @param holdKey - the reservation business key.
 */
async function compensatePublish(runtime: EconomyRuntime, questId: string, holdKey: string): Promise<void> {
  await runtime.transaction(async manager => {
    const repos = repositoriesOf(manager)
    const hold = await repos.holds.findOneBy({ business_key: holdKey })
    const quest = await repos.quests.findOneBy({ id: questId })
    if (hold !== undefined && hold.status === 'held') {
      await releaseHoldIn(manager, runtime, { holdId: hold.id, businessKey: `${holdKey}:release` })
    }
    if (quest !== undefined && quest.status !== 'refunded' && quest.status !== 'settled') {
      await repos.quests.save({ ...quest, status: 'refunded', revision: quest.revision + 1, update_time: runtime.now() })
    }
  })
}

/**
 * Recover quests left funded by a crash: expose them when their money is held,
 * otherwise mark them refunded. Running it twice changes nothing.
 * @param runtime - the runtime.
 * @returns how many quests it repaired.
 */
export async function recoverQuests(runtime: EconomyRuntime): Promise<number> {
  const rows = await runtime.repos.quests.findBy({ status: 'funded' })
  let repaired = 0
  for (const row of rows) {
    const hold = await runtime.repos.holds.findOneBy({ id: row.hold_id })
    if (hold !== undefined && hold.status === 'held') await exposeQuest(runtime, row.id)
    else await runtime.repos.quests.save({ ...row, status: 'refunded', update_time: runtime.now() })
    repaired += 1
  }
  return repaired
}

/**
 * Claim one open quest for one person, after checking its required licenses.
 * @param runtime - the runtime.
 * @param input - the quest and the claimant.
 * @returns the claimed row.
 */
export async function claimQuest(runtime: EconomyRuntime, input: {
  readonly questId: string
  readonly claimant: Party
}): Promise<EconomyQuestEntity> {
  return await runtime.transaction(async manager => {
    const repos = repositoriesOf(manager)
    const row = await repos.quests.findOneBy({ id: input.questId })
    if (row === undefined) throw economyError('notFound', `no quest ${input.questId}`, { questId: economicIds.quest(input.questId) })
    if (row.status !== 'open') {
      throw economyError('stateConflict', `quest ${row.id} is ${row.status}`, { questId: economicIds.quest(row.id) })
    }
    if (row.expires_at !== null && row.expires_at <= runtime.now()) {
      await releaseHoldIn(manager, runtime, { holdId: row.hold_id, businessKey: `quest:${row.id}:expire` })
      await repos.quests.save({ ...row, status: 'refunded', revision: row.revision + 1, update_time: runtime.now() })
      throw economyError('stateConflict', `quest ${row.id} expired`, { questId: economicIds.quest(row.id) })
    }
    await assertHoldsAssets(repos, input.claimant.personId, row.required_assets)
    const next: EconomyQuestEntity = {
      ...row, status: 'claimed', claimant_id: input.claimant.personId,
      claimant_controller: input.claimant.controllerId, revision: row.revision + 1, update_time: runtime.now(),
    }
    await repos.quests.save(next)
    return next
  })
}

/**
 * Refuse a claim when the claimant lacks a required license or tool.
 * @param repos - the transaction repositories.
 * @param claimantId - the claimant.
 * @param requiredAssets - the versions the quest requires.
 */
async function assertHoldsAssets(
  repos: ReturnType<typeof repositoriesOf>, claimantId: string, requiredAssets: readonly string[],
): Promise<void> {
  for (const versionId of requiredAssets) {
    const licenses = await repos.licenses.findBy({ owner_id: claimantId, version_id: versionId })
    if (!licenses.some(license => license.status === 'active')) {
      throw economyError('dependencyMissing', `the claimant does not hold ${versionId}`, { field: 'requiredAssets' })
    }
  }
}

/**
 * Submit the delivery of one claimed quest.
 * @param runtime - the runtime.
 * @param input - the quest, the actor and the evidence.
 * @returns the stored delivery.
 */
export async function submitDelivery(runtime: EconomyRuntime, input: {
  readonly questId: string
  readonly actor: Party
  readonly summary: string
  readonly artifacts?: readonly string[] | undefined
  readonly evidence?: readonly string[] | undefined
}): Promise<EconomyDeliveryEntity> {
  return await runtime.transaction(async manager => {
    const repos = repositoriesOf(manager)
    const row = await repos.quests.findOneBy({ id: input.questId })
    if (row === undefined) throw economyError('notFound', `no quest ${input.questId}`, { questId: economicIds.quest(input.questId) })
    if (!canDeliver(toFacts(row), input.actor)) {
      throw economyError('notClaimant', 'only the current claimant may deliver', { questId: economicIds.quest(row.id) })
    }
    if (input.summary.trim() === '') throw economyError('stateConflict', 'a delivery needs a summary', { field: 'summary' })
    const delivery: EconomyDeliveryEntity = {
      id: runtime.newId('delivery'), quest_id: row.id, claimant_id: input.actor.personId,
      summary: input.summary.trim(), artifacts: input.artifacts ?? [], evidence: input.evidence ?? [],
      create_time: runtime.now(),
    }
    const previous = await repos.deliveries.findOneBy({ quest_id: row.id })
    await repos.deliveries.save(previous === undefined ? delivery : { ...delivery, id: previous.id })
    await repos.quests.save({ ...row, status: 'submitted', revision: row.revision + 1, update_time: runtime.now() })
    return delivery
  })
}

/**
 * Cancel one non-final quest as its publisher and release the reward.
 * @param runtime - the runtime.
 * @param input - the quest and the actor.
 * @returns the refunded row.
 */
export async function cancelQuest(runtime: EconomyRuntime, input: {
  readonly questId: string
  readonly actor: Party
}): Promise<EconomyQuestEntity> {
  return await runtime.transaction(async manager => {
    const repos = repositoriesOf(manager)
    const row = await repos.quests.findOneBy({ id: input.questId })
    if (row === undefined) throw economyError('notFound', `no quest ${input.questId}`, { questId: economicIds.quest(input.questId) })
    if (row.status === 'disputed') {
      throw economyError('stateConflict', 'a disputed quest can only be decided by settlement', { questId: economicIds.quest(row.id) })
    }
    if (!canCancelQuest(toFacts(row), input.actor)) {
      throw economyError('forbidden', 'only the publisher may cancel this quest', { questId: economicIds.quest(row.id) })
    }
    await releaseHoldIn(manager, runtime, { holdId: row.hold_id, businessKey: `quest:${row.id}:cancel` })
    const next: EconomyQuestEntity = { ...row, status: 'refunded', revision: row.revision + 1, update_time: runtime.now() }
    await repos.quests.save(next)
    return next
  })
}

/**
 * Project a stored quest into the facts permission predicates read.
 * @param row - the stored quest.
 * @returns the facts.
 */
function toFacts(row: EconomyQuestEntity): QuestFacts {
  return {
    publisherId: asPersonId(row.publisher_id),
    publisherController: asControllerId(row.publisher_controller),
    claimantId: row.claimant_id === null ? undefined : asPersonId(row.claimant_id),
    claimantController: row.claimant_controller === null ? undefined : asControllerId(row.claimant_controller),
    status: row.status as QuestStatus,
  }
}
