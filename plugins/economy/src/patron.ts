/**
 * The patron side: the user's budget, the approvals it demands, and model usage.
 *
 * A person may spend its own account freely; the moment a user attaches an
 * allowance, that allowance is the ceiling and the only way past it is the
 * user's explicit approval. Nothing here can raise a limit: an approval is a
 * user decision recorded with a timestamp, and a person has no method that
 * writes one on its own behalf.
 *
 * 用户侧：用户预算、它要求的批准，以及模型用量。
 *
 * 人可以自由支配自己的账户；一旦用户挂上额度，该额度就是上限，唯一越过方式是用户的显式批准。
 * 这里没有任何东西能提高上限：批准是带时间戳记录的用户决定，人没有替自己写批准的途径。
 *
 * @module @veren/economy/patron
 */

import type { EntityManager } from '@veren/orm'
import {
  allowanceDecision, economyError, sumUsage, usageFromHost, usageTotal,
  type AccountId, type BudgetPeriod, type ModelUsage, type UsageSample,
} from '@veren/economy-domain'
import type { EconomyAllowanceEntity, EconomyApprovalEntity, EconomyUsageEntity } from '@veren/economy-store'
import { pay } from './holds.ts'
import { economicIds } from './ids.ts'
import { repositoriesOf, type EconomyRuntime } from './runtime.ts'
import { accountOf } from './ledger.ts'

/** One allowance request. 一次额度设置请求。 */
export interface AllowanceInput {
  readonly userId: string
  readonly userControllerId: string
  readonly personId: string
  readonly personControllerId: string
  readonly vcLimit: number
  readonly modelTokenLimit: number
  readonly requiresApprovalAbove: number
  readonly period: BudgetPeriod
  readonly expiresAt?: number | undefined
}

/**
 * Create or replace one user's budget for one person.
 * @param runtime - the runtime.
 * @param input - the budget.
 * @returns the stored allowance.
 */
export async function setAllowance(runtime: EconomyRuntime, input: AllowanceInput): Promise<EconomyAllowanceEntity> {
  const now = runtime.now()
  const row: EconomyAllowanceEntity = {
    id: runtime.newId('allow'), user_id: input.userId, person_id: input.personId, vc_limit: input.vcLimit,
    model_token_limit: input.modelTokenLimit, requires_approval_above: input.requiresApprovalAbove,
    period: input.period, expires_at: input.expiresAt ?? null, create_time: now, update_time: now,
  }
  const existing = await runtime.repos.allowances.findOneBy({ user_id: input.userId, person_id: input.personId })
  if (existing !== undefined) {
    await runtime.repos.allowances.save({ ...row, id: existing.id, create_time: existing.create_time })
    return { ...row, id: existing.id, create_time: existing.create_time }
  }
  await runtime.repos.allowances.save(row)
  void input.userControllerId
  void input.personControllerId
  return row
}

/**
 * Move money from a user's account into a person's account.
 * @param runtime - the runtime.
 * @param input - the parties, amount and idempotency key.
 * @returns the payment receipt.
 */
export async function fundPerson(runtime: EconomyRuntime, input: {
  readonly userId: string
  readonly userControllerId: string
  readonly personId: string
  readonly personControllerId: string
  readonly amount: number
  readonly idempotencyKey: string
}) {
  const from = await accountOf(runtime, { ownerKind: 'person', ownerId: input.userId, controllerId: input.userControllerId })
  const to = await accountOf(runtime, { ownerKind: 'person', ownerId: input.personId, controllerId: input.personControllerId })
  return await pay(runtime, {
    from, to, amount: input.amount, fee: 0, businessKey: `fund:${input.idempotencyKey}`,
    kind: 'fund', referenceId: input.personId,
  })
}

/**
 * Read one person's active allowance, if any user granted one.
 * @param runtime - the runtime.
 * @param personId - the person.
 * @returns the allowance row, or `undefined` for a self-funded person.
 */
export async function allowanceOf(runtime: EconomyRuntime, personId: string): Promise<EconomyAllowanceEntity | undefined> {
  const rows = await runtime.repos.allowances.findBy({ person_id: personId })
  const now = runtime.now()
  return rows.find(row => row.expires_at === null || row.expires_at > now)
}

/**
 * Guard one VC spend against the person's allowance before any money moves.
 *
 * A person without an allowance is self-funded and passes. With one, the amount
 * is refused above the limit and parked as a pending approval above the approval
 * threshold — the money is never charged while waiting.
 * @param runtime - the runtime.
 * @param personId - the spender.
 * @param amount - the total charge.
 * @param actionKey - the stable key of the action, unique per approval.
 */
export async function guardSpend(runtime: EconomyRuntime, personId: string, amount: number, actionKey: string): Promise<void> {
  const allowance = await allowanceOf(runtime, personId)
  if (allowance === undefined) return
  const decision = allowanceDecision(
    { vcLimit: allowance.vc_limit, requiresApprovalAbove: allowance.requires_approval_above }, amount,
  )
  if (decision === 'deny') {
    throw economyError('allowanceExceeded', `the amount ${String(amount)} exceeds the allowance ${String(allowance.vc_limit)}`, { field: 'amount' })
  }
  if (decision === 'approve') {
    const existing = await runtime.repos.approvals.findOneBy({ action_key: actionKey })
    if (existing?.status === 'approved') return
    if (existing?.status === 'rejected') {
      throw economyError('forbidden', 'the user rejected this charge', { field: 'amount' })
    }
    await requestApproval(runtime, allowance, personId, amount, actionKey)
    throw economyError('userApprovalRequired', 'the user must approve this charge', { field: 'amount' })
  }
}

/**
 * Record one pending approval, idempotent by action key.
 * @param runtime - the runtime.
 * @param allowance - the allowance that demands it.
 * @param personId - the spender.
 * @param amount - the amount awaiting approval.
 * @param actionKey - the action's stable key.
 */
async function requestApproval(
  runtime: EconomyRuntime, allowance: EconomyAllowanceEntity, personId: string, amount: number, actionKey: string,
): Promise<void> {
  const existing = await runtime.repos.approvals.findOneBy({ action_key: actionKey })
  if (existing !== undefined) return
  await runtime.repos.approvals.save({
    id: runtime.newId('approval'), allowance_id: allowance.id, person_id: personId, action_key: actionKey,
    kind: 'spend', amount, status: 'pending', create_time: runtime.now(), decided_at: null,
  })
}

/**
 * Decide one pending approval. Only the granting user's caller should reach this.
 * @param runtime - the runtime.
 * @param input - which approval and the decision.
 * @returns the updated approval.
 */
export async function decideApproval(runtime: EconomyRuntime, input: {
  readonly userId: string
  readonly actionKey: string
  readonly approved: boolean
}): Promise<EconomyApprovalEntity> {
  const approval = await runtime.repos.approvals.findOneBy({ action_key: input.actionKey })
  if (approval === undefined) throw economyError('notFound', `no approval ${input.actionKey}`, {})
  const allowance = await runtime.repos.allowances.findOneBy({ id: allowance_idOf(approval) })
  if (allowance === undefined || allowance.user_id !== input.userId) {
    throw economyError('forbidden', 'only the granting user may decide this approval', { field: 'userId' })
  }
  const next: EconomyApprovalEntity = {
    ...approval, status: input.approved ? 'approved' : 'rejected', decided_at: runtime.now(),
  }
  await runtime.repos.approvals.save(next)
  return next
}

/**
 * Read the allowance id of one approval.
 * @param approval - the approval row.
 * @returns its allowance id.
 */
function allowance_idOf(approval: EconomyApprovalEntity): string {
  return approval.allowance_id
}

/**
 * Record one model-usage aggregate.
 * @param runtime - the runtime.
 * @param input - who, which session, the buckets and whether they were reported.
 * @returns the stored row.
 */
export async function recordUsage(runtime: EconomyRuntime, input: {
  readonly personId: string
  readonly sessionId: string
  readonly questId?: string | undefined
  readonly reported: boolean
  readonly usage: ModelUsage
}): Promise<EconomyUsageEntity> {
  const row: EconomyUsageEntity = {
    id: runtime.newId('usage'), owner_id: input.personId, session_id: input.sessionId,
    quest_id: input.questId ?? null, uncached_input_tokens: input.usage.uncachedInputTokens,
    output_tokens: input.usage.outputTokens, cache_read_tokens: input.usage.cacheReadTokens,
    cache_write_tokens: input.usage.cacheWriteTokens, reported: input.reported, create_time: runtime.now(),
  }
  await runtime.repos.usage.save(row)
  return row
}

/**
 * Aggregate one person's usage since an instant, keeping unreported calls visible.
 * @param runtime - the runtime.
 * @param personId - the person.
 * @param since - the period start.
 * @returns the usage sample.
 */
export async function usageOf(runtime: EconomyRuntime, personId: string, since: number): Promise<UsageSample> {
  const rows = await runtime.repos.usage.findBy({ owner_id: personId })
  const samples = rows.filter(row => row.create_time >= since).map(row => ({
    reported: row.reported,
    usage: usageFromHost({
      uncachedInputTokens: row.uncached_input_tokens, outputTokens: row.output_tokens,
      cacheReadTokens: row.cache_read_tokens, cacheWriteTokens: row.cache_write_tokens,
    }),
  }))
  return sumUsage(samples)
}

/**
 * The total tokens one person consumed since an instant.
 * @param runtime - the runtime.
 * @param personId - the person.
 * @param since - the period start.
 * @returns the token total.
 */
export async function tokensOf(runtime: EconomyRuntime, personId: string, since: number): Promise<number> {
  return usageTotal((await usageOf(runtime, personId, since)).usage)
}

/** One person's allowance together with its account, as a page reads it. 页面读取的人额度与账户。 */
export interface BudgetView {
  readonly personId: string
  readonly account: AccountId
  readonly allowance: {
    readonly vcLimit: number
    readonly modelTokenLimit: number
    readonly requiresApprovalAbove: number
    readonly period: string
    readonly expiresAt: number | null
  } | null
  readonly usage: UsageSample
}

/**
 * Read one person's budget: its account, its allowance and its usage.
 * @param runtime - the runtime.
 * @param personId - the person.
 * @param controllerId - the controller behind it.
 * @param since - the usage period start.
 * @returns the budget view.
 */
export async function budgetOf(
  runtime: EconomyRuntime, personId: string, controllerId: string, since: number,
): Promise<BudgetView> {
  const account = await accountOf(runtime, { ownerKind: 'person', ownerId: personId, controllerId })
  const allowance = await allowanceOf(runtime, personId)
  return {
    personId,
    account,
    allowance: allowance === null || allowance === undefined ? null : {
      vcLimit: allowance.vc_limit, modelTokenLimit: allowance.model_token_limit,
      requiresApprovalAbove: allowance.requires_approval_above, period: allowance.period,
      expiresAt: allowance.expires_at,
    },
    usage: await usageOf(runtime, personId, since),
  }
}

/**
 * Read one account row inside an existing transaction.
 * @param manager - the transaction manager.
 * @param accountId - the account.
 * @returns the row, or `undefined`.
 */
export async function accountIn(manager: EntityManager, accountId: AccountId) {
  return await repositoriesOf(manager).accounts.findOneBy({ id: accountId })
}

/** The branded allowance id of one row. 一行的品牌化额度 id。 */
export function allowanceIdOf(row: EconomyAllowanceEntity) {
  return economicIds.allowance(row.id)
}
