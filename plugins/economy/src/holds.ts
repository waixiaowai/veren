/**
 * Escrow movements: reserve money, pay it out, return it, or transfer it.
 *
 * A hold is the only way a service may promise money it has not spent yet, which
 * is why "funded before published" is structural rather than a convention. The
 * two terminal movements are mutually exclusive by the hold's own status: once
 * settled or released, the same hold refuses the other outcome.
 *
 * 托管变动：冻结、支付、退回或转账。
 *
 * 冻结是服务承诺尚未花掉的资金的唯一方式，这正是「先托管再公开」成为结构而不是约定的原因。
 * 两种终局变动由冻结自身状态互斥：一旦结算或释放，同一个冻结会拒绝另一种结局。
 *
 * @module @veren/economy/holds
 */

import type { EntityManager } from '@veren/orm'
import { economyError, type AccountId } from '@veren/economy-domain'
import type { EconomyHoldEntity } from '@veren/economy-store'
import { postIn } from './ledger.ts'
import { economicIds } from './ids.ts'
import { repositoriesOf, requireAccount, type EconomyRuntime } from './runtime.ts'
import type { Receipt } from './types.ts'

/** One reservation request. 一次冻结请求。 */
export interface HoldInput {
  readonly accountId: AccountId
  readonly amount: number
  readonly purpose: 'quest' | 'craft' | 'order'
  readonly referenceId: string
  /** The caller's idempotency key, shared by the hold and its funding transaction. 调用方幂等键，冻结与其出资交易共用。 */
  readonly businessKey: string
}

/**
 * Reserve money inside an existing transaction and record the hold row.
 * @param manager - the transaction manager.
 * @param runtime - the runtime.
 * @param input - what to reserve.
 * @returns the hold row.
 */
export async function holdIn(manager: EntityManager, runtime: EconomyRuntime, input: HoldInput): Promise<EconomyHoldEntity> {
  const repos = repositoriesOf(manager)
  const existing = await repos.holds.findOneBy({ business_key: input.businessKey })
  if (existing !== undefined) return existing
  const receipt = await postIn(manager, runtime, {
    businessKey: input.businessKey, kind: 'hold', referenceId: input.referenceId,
    legs: [
      { accountId: input.accountId, bucket: 'available', direction: 'debit', amount: input.amount },
      { accountId: input.accountId, bucket: 'held', direction: 'credit', amount: input.amount },
    ],
  })
  const now = runtime.now()
  const hold: EconomyHoldEntity = {
    id: runtime.newId('hold'), account_id: input.accountId, amount: input.amount, purpose: input.purpose,
    reference_id: input.referenceId, status: 'held', business_key: input.businessKey,
    transaction_id: receipt.transactionId, settle_transaction_id: null, create_time: now, update_time: now,
  }
  await repos.holds.save(hold)
  return hold
}

/**
 * Reserve money in its own transaction.
 * @param runtime - the runtime.
 * @param input - what to reserve.
 * @returns the hold row.
 */
export async function hold(runtime: EconomyRuntime, input: HoldInput): Promise<EconomyHoldEntity> {
  return await runtime.transaction(async manager => holdIn(manager, runtime, input))
}

/**
 * Load one hold or refuse with `ECON_NOT_FOUND`.
 * @param runtime - the runtime.
 * @param holdId - the hold id.
 * @returns the hold row.
 */
export async function requireHold(runtime: EconomyRuntime, holdId: string): Promise<EconomyHoldEntity> {
  const row = await runtime.repos.holds.findOneBy({ id: holdId })
  if (row === undefined) throw economyError('notFound', `no hold ${holdId}`, { holdId: economicIds.hold(holdId) })
  return row
}

/** One credit a settlement pays to an account. 结算支付给某个账户的一笔款项。 */
export interface Credit {
  readonly accountId: AccountId
  readonly amount: number
}

/**
 * Pay one hold out to its recipients inside an existing transaction.
 * @param manager - the transaction manager.
 * @param runtime - the runtime.
 * @param input - the hold, the credits and the terminal business key.
 * @returns the receipt.
 */
export async function settleHoldIn(manager: EntityManager, runtime: EconomyRuntime, input: {
  readonly holdId: string
  readonly credits: readonly Credit[]
  readonly businessKey: string
}): Promise<Receipt> {
  const repos = repositoriesOf(manager)
  const hold = await repos.holds.findOneBy({ id: input.holdId })
  if (hold === undefined) throw economyError('notFound', `no hold ${input.holdId}`, { holdId: economicIds.hold(input.holdId) })
  if (hold.status !== 'held') {
    const settled = await repos.transactions.findOneBy({ business_key: input.businessKey })
    if (settled !== undefined) return await receiptOfTransaction(repos, settled.id, settled.business_key)
    throw economyError('holdConflict', `hold ${hold.id} is ${hold.status}`, { holdId: economicIds.hold(hold.id) })
  }
  const paid = input.credits.reduce((sum, credit) => sum + credit.amount, 0)
  if (paid !== hold.amount) throw economyError('holdConflict', 'the credits do not add up to the hold', { holdId: economicIds.hold(hold.id) })
  const receipt = await postIn(manager, runtime, {
    businessKey: input.businessKey, kind: 'settle', referenceId: hold.reference_id,
    legs: [
      { accountId: economicIds.account(hold.account_id), bucket: 'held', direction: 'debit', amount: hold.amount },
      ...input.credits.map(credit => ({ accountId: credit.accountId, bucket: 'available' as const, direction: 'credit' as const, amount: credit.amount })),
    ],
  })
  await repos.holds.save({ ...hold, status: 'settled', settle_transaction_id: receipt.transactionId, update_time: runtime.now() })
  return receipt
}

/**
 * Return one hold to its owner's available bucket inside an existing transaction.
 * @param manager - the transaction manager.
 * @param runtime - the runtime.
 * @param input - the hold and the terminal business key.
 * @returns the receipt.
 */
export async function releaseHoldIn(manager: EntityManager, runtime: EconomyRuntime, input: {
  readonly holdId: string
  readonly businessKey: string
}): Promise<Receipt> {
  const repos = repositoriesOf(manager)
  const hold = await repos.holds.findOneBy({ id: input.holdId })
  if (hold === undefined) throw economyError('notFound', `no hold ${input.holdId}`, { holdId: economicIds.hold(input.holdId) })
  if (hold.status !== 'held') {
    const released = await repos.transactions.findOneBy({ business_key: input.businessKey })
    if (released !== undefined) return await receiptOfTransaction(repos, released.id, released.business_key)
    throw economyError('holdConflict', `hold ${hold.id} is ${hold.status}`, { holdId: economicIds.hold(hold.id) })
  }
  const accountId = economicIds.account(hold.account_id)
  const receipt = await postIn(manager, runtime, {
    businessKey: input.businessKey, kind: 'release', referenceId: hold.reference_id,
    legs: [
      { accountId, bucket: 'held', direction: 'debit', amount: hold.amount },
      { accountId, bucket: 'available', direction: 'credit', amount: hold.amount },
    ],
  })
  await repos.holds.save({ ...hold, status: 'released', settle_transaction_id: receipt.transactionId, update_time: runtime.now() })
  return receipt
}

/**
 * Transfer money between two accounts inside an existing transaction, optionally
 * withholding a platform fee.
 * @param manager - the transaction manager.
 * @param runtime - the runtime.
 * @param input - payer, payee, price, fee, business key and reference.
 * @returns the receipt.
 */
export async function payIn(manager: EntityManager, runtime: EconomyRuntime, input: {
  readonly from: AccountId
  readonly to: AccountId
  readonly amount: number
  readonly fee: number
  readonly businessKey: string
  readonly kind: string
  readonly referenceId: string
}): Promise<Receipt> {
  const total = input.amount + input.fee
  const repos = repositoriesOf(manager)
  await requireAccount(repos, input.from)
  await requireAccount(repos, input.to)
  await requireAccount(repos, runtime.recycle())
  const legs = [
    { accountId: input.from, bucket: 'available' as const, direction: 'debit' as const, amount: total },
    { accountId: input.to, bucket: 'available' as const, direction: 'credit' as const, amount: input.amount },
  ]
  if (input.fee > 0) legs.push({ accountId: runtime.recycle(), bucket: 'available', direction: 'credit', amount: input.fee })
  return await postIn(manager, runtime, {
    businessKey: input.businessKey, kind: input.kind, referenceId: input.referenceId, legs,
  })
}

/**
 * Transfer money between two accounts in its own transaction.
 * @param runtime - the runtime.
 * @param input - payer, payee, price, fee, business key and reference.
 * @returns the receipt.
 */
export async function pay(runtime: EconomyRuntime, input: Parameters<typeof payIn>[2]): Promise<Receipt> {
  return await runtime.transaction(async manager => payIn(manager, runtime, input))
}

/**
 * Rebuild a receipt from a transaction id.
 * @param repos - the repository set.
 * @param transactionId - the transaction.
 * @param businessKey - the key to echo.
 * @returns the receipt.
 */
async function receiptOfTransaction(
  repos: ReturnType<typeof repositoriesOf>, transactionId: string, businessKey: string,
): Promise<Receipt> {
  const entries = await repos.entries.findBy({ transaction_id: transactionId })
  const balances = []
  for (const accountId of [...new Set(entries.map(entry => entry.account_id))]) {
    const account = await requireAccount(repos, economicIds.account(accountId))
    balances.push({ accountId: economicIds.account(account.id), available: account.available, held: account.held })
  }
  return { transactionId: economicIds.transaction(transactionId), businessKey, balances }
}
