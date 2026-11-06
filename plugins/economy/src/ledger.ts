/**
 * The ledger: the only code allowed to move VC.
 *
 * Two ideas hold the money together. First, one movement is one transaction row
 * with a unique business key, so a retry finds the first result instead of
 * writing a second effect. Second, its legs must balance, so money moves between
 * buckets and accounts rather than being created — issuance is the one explicit
 * exception and carries its own kind, which keeps it auditable.
 *
 * 账本：唯一被允许移动 VC 的代码。
 *
 * 两个想法支撑资金。第一，一次变动是一行带唯一业务键的交易，因此重试会找到首次结果而不是写入
 * 第二个副作用。第二，它的分录必须平衡，因此资金是在桶与账户之间移动而不是被创造——发行是唯一
 * 显式例外，并带自己的种类，因此可审计。
 *
 * @module @veren/economy/ledger
 */

import type { EntityManager } from '@veren/orm'
import { assertBalances, economyError, type AccountId, type Balances } from '@veren/economy-domain'
import type { EconomyAccountEntity } from '@veren/economy-store'
import { economicIds } from './ids.ts'
import { repositoriesOf, requireAccount, type EconomyRepos, type EconomyRuntime } from './runtime.ts'
import type { Leg, Receipt } from './types.ts'

/** One posting to write. 待写入的一次记账。 */
export interface PostInput {
  /** The caller's idempotency key; unique across the ledger. 调用方幂等键；账本内唯一。 */
  readonly businessKey: string
  /** What the movement is for. 变动目的。 */
  readonly kind: string
  /** The business record the movement belongs to. 变动所属业务记录。 */
  readonly referenceId: string
  /** The legs that must balance. 必须平衡的分录。 */
  readonly legs: readonly Leg[]
  /** Set only for issuance, the one movement allowed to create money. 仅发行使用：唯一允许创造资金的变动。 */
  readonly allowUnbalanced?: boolean
}

/**
 * Create an account for one owner when it does not exist yet.
 * @param repos - the repository set.
 * @param runtime - the runtime whose clock stamps the row.
 * @param input - who owns the account.
 * @returns the existing or created account.
 */
export async function ensureAccountIn(repos: EconomyRepos, runtime: EconomyRuntime, input: {
  readonly ownerKind: 'person' | 'user' | 'system'
  readonly ownerId: string
  readonly controllerId: string
}): Promise<EconomyAccountEntity> {
  const existing = await repos.accounts.findOneBy({ owner_kind: input.ownerKind, owner_id: input.ownerId })
  if (existing !== undefined) return existing
  const now = runtime.now()
  const row: EconomyAccountEntity = {
    id: runtime.newId('acct'), owner_kind: input.ownerKind, owner_id: input.ownerId,
    controller_id: input.controllerId, available: 0, held: 0, create_time: now, update_time: now,
  }
  await repos.accounts.save(row)
  return row
}

/**
 * Resolve one account id by owner, creating the account when absent.
 * @param runtime - the runtime.
 * @param input - the owner.
 * @returns the account id.
 */
export async function accountOf(runtime: EconomyRuntime, input: Parameters<typeof ensureAccountIn>[2]): Promise<AccountId> {
  return await runtime.transaction(async manager => {
    const account = await ensureAccountIn(repositoriesOf(manager), runtime, input)
    return economicIds.account(account.id)
  })
}

/**
 * Read one account's two buckets.
 * @param runtime - the runtime.
 * @param accountId - the account.
 * @returns its balances.
 */
export async function balancesOf(runtime: EconomyRuntime, accountId: AccountId): Promise<Balances> {
  const row = await requireAccount(runtime.repos, accountId)
  return { available: row.available, held: row.held }
}

/**
 * Build the receipt of one transaction from its entries and current balances.
 * @param repos - the repository set.
 * @param transactionId - the transaction id.
 * @param businessKey - the business key to echo.
 * @returns the receipt.
 */
async function receiptOf(repos: EconomyRepos, transactionId: string, businessKey: string): Promise<Receipt> {
  const entries = await repos.entries.findBy({ transaction_id: transactionId })
  const balances = []
  for (const accountId of [...new Set(entries.map(entry => entry.account_id))]) {
    const account = await requireAccount(repos, economicIds.account(accountId))
    balances.push({ accountId: economicIds.account(account.id), available: account.available, held: account.held })
  }
  return { transactionId: economicIds.transaction(transactionId), businessKey, balances }
}

/**
 * Assert one posting's legs are legal before any row is written.
 * @param legs - the legs.
 * @param allowUnbalanced - whether issuance may create money.
 */
function assertPosting(legs: readonly Leg[], allowUnbalanced: boolean): void {
  if (legs.length === 0) throw new Error('economy: a transaction needs at least one leg')
  for (const leg of legs) {
    if (!Number.isSafeInteger(leg.amount) || leg.amount <= 0) {
      throw economyError('amountInvalid', 'a leg needs a positive safe integer amount', { field: 'leg.amount' })
    }
  }
  if (allowUnbalanced) return
  const debit = legs.filter(leg => leg.direction === 'debit').reduce((sum, leg) => sum + leg.amount, 0)
  const credit = legs.filter(leg => leg.direction === 'credit').reduce((sum, leg) => sum + leg.amount, 0)
  if (debit !== credit) {
    throw new Error(`economy: unbalanced transaction (debit ${String(debit)} != credit ${String(credit)})`)
  }
}

/**
 * Project one leg onto a balance pair.
 * @param balances - the current pair.
 * @param leg - the leg.
 * @returns the next pair.
 */
function moveBucket(balances: Balances, leg: Leg): Balances {
  const { available, held } = balances
  if (leg.bucket === 'available') {
    return leg.direction === 'debit'
      ? { available: available - leg.amount, held }
      : { available: available + leg.amount, held }
  }
  return leg.direction === 'debit'
    ? { available, held: held - leg.amount }
    : { available, held: held + leg.amount }
}

/**
 * Apply every leg, saving each touched account once.
 * @param repos - the repository set.
 * @param runtime - the runtime.
 * @param legs - the legs.
 */
async function applyLegs(repos: EconomyRepos, runtime: EconomyRuntime, legs: readonly Leg[]): Promise<void> {
  const rows = new Map<string, EconomyAccountEntity>()
  for (const leg of legs) {
    if (!rows.has(leg.accountId)) rows.set(leg.accountId, await requireAccount(repos, leg.accountId))
  }
  const next = new Map<string, Balances>()
  for (const leg of legs) {
    const row = rows.get(leg.accountId) as EconomyAccountEntity
    next.set(leg.accountId, moveBucket(next.get(leg.accountId) ?? { available: row.available, held: row.held }, leg))
  }
  const now = runtime.now()
  for (const [accountId, balances] of next) {
    if (balances.available < 0 || balances.held < 0) {
      throw economyError('insufficientFunds', 'a bucket would go negative', { field: balances.available < 0 ? 'available' : 'held' })
    }
    assertBalances(balances)
    await repos.accounts.save({ ...(rows.get(accountId) as EconomyAccountEntity), ...balances, update_time: now })
  }
}

/**
 * Write one posting inside an existing transaction.
 * @param manager - the transaction manager.
 * @param runtime - the runtime.
 * @param input - the posting.
 * @returns the receipt, or the first result when the business key already exists.
 */
export async function postIn(manager: EntityManager, runtime: EconomyRuntime, input: PostInput): Promise<Receipt> {
  const repos = repositoriesOf(manager)
  const existing = await repos.transactions.findOneBy({ business_key: input.businessKey })
  if (existing !== undefined) return await receiptOf(repos, existing.id, existing.business_key)
  assertPosting(input.legs, input.allowUnbalanced === true)
  const now = runtime.now()
  const transactionId = runtime.newId('txn')
  await repos.transactions.save({
    id: transactionId, business_key: input.businessKey, kind: input.kind,
    reference_id: input.referenceId, create_time: now,
  })
  await repos.entries.save(input.legs.map((leg, position) => ({
    id: `${transactionId}_${String(position)}`, transaction_id: transactionId, account_id: leg.accountId,
    direction: leg.direction, bucket: leg.bucket, amount: leg.amount, create_time: now,
  })))
  await applyLegs(repos, runtime, input.legs)
  return await receiptOf(repos, transactionId, input.businessKey)
}

/**
 * Write one posting in its own transaction, recovering a concurrent duplicate by
 * reading the winner instead of failing the caller.
 * @param runtime - the runtime.
 * @param input - the posting.
 * @returns the receipt.
 */
export async function post(runtime: EconomyRuntime, input: PostInput): Promise<Receipt> {
  try {
    return await runtime.transaction(async manager => postIn(manager, runtime, input))
  } catch (error: unknown) {
    const existing = await runtime.repos.transactions.findOneBy({ business_key: input.businessKey })
    if (existing !== undefined) return await receiptOf(runtime.repos, existing.id, existing.business_key)
    throw error
  }
}

/**
 * Issue new money into one account. The only unbalanced posting in the system.
 * @param runtime - the runtime.
 * @param input - the account, amount, business key and reason.
 * @returns the receipt.
 */
export async function issue(runtime: EconomyRuntime, input: {
  readonly accountId: AccountId
  readonly amount: number
  readonly businessKey: string
  readonly kind: string
  readonly referenceId: string
}): Promise<Receipt> {
  return await post(runtime, {
    businessKey: input.businessKey, kind: input.kind, referenceId: input.referenceId,
    legs: [{ accountId: input.accountId, bucket: 'available', direction: 'credit', amount: input.amount }],
    allowUnbalanced: true,
  })
}

/**
 * The whole supply: every account's two buckets.
 * @param runtime - the runtime.
 * @returns the supply that must never change except by issuance.
 */
export async function supplyOf(runtime: EconomyRuntime): Promise<number> {
  const accounts = await runtime.repos.accounts.find()
  return accounts.reduce((total, account) => total + account.available + account.held, 0)
}
