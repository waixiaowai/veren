/**
 * Pure balance arithmetic and the ledger invariants that must never bend.
 *
 * Docs `modules/ledger.md` states them as rules: integer amounts, balances never
 * negative, every transaction balanced, supply conserved. This module turns each
 * rule into one function so the storage layer can only apply *checked* changes.
 * Nothing here touches a database; a rule that fails is a typed error.
 *
 * 纯余额算术与永不弯曲的账本不变量。
 *
 * 文档 `modules/ledger.md` 把它们写成规则：整数金额、余额永不为负、每笔交易平衡、
 * 供应守恒。本模块把每条规则变成一个函数，因此存储层只能应用**已校验**的变动。
 * 这里不碰数据库；失败的规则是类型化错误。
 *
 * @module @veren/economy-domain/ledger
 */

import { addAmounts, assertAmount, assertBalance } from './amount.ts'
import { economyError } from './errors.ts'

/** One account's two buckets. 一个账户的两个桶。 */
export interface Balances {
  /** Money that may be committed right now. 当前可以承诺的资金。 */
  readonly available: number
  /** Money frozen for a business reference. 为某个业务引用冻结的资金。 */
  readonly held: number
}

/** A zero balance, the shape a new account starts from. 零余额，新账户的起始形状。 */
export const ZERO_BALANCES: Balances = { available: 0, held: 0 }

/** The four ways money moves on one account. 一个账户上资金变动的四种方式。 */
export const LEDGER_OPERATIONS = ['deposit', 'withdraw', 'hold', 'release', 'settleHold'] as const

/** One ledger operation. 一种账本操作。 */
export type LedgerOperation = (typeof LEDGER_OPERATIONS)[number]

/**
 * Validate one balance pair.
 * @param balances - the candidate balances.
 * @returns the same pair, for chaining.
 * @throws EconomyError when either bucket is negative or fractional.
 */
export function assertBalances(balances: Balances): Balances {
  assertBalance(balances.available, 'available')
  assertBalance(balances.held, 'held')
  return balances
}

/**
 * Reserve money from the available bucket into the held bucket.
 * @param balances - the current pair.
 * @param amount - the amount to reserve.
 * @returns the next pair.
 * @throws EconomyError `ECON_INSUFFICIENT_FUNDS` when available is short.
 */
export function afterHold(balances: Balances, amount: number): Balances {
  assertBalances(balances)
  assertAmount(amount, 'hold.amount')
  if (balances.available < amount) {
    throw economyError('insufficientFunds', `available ${String(balances.available)} is below the required ${String(amount)}`, {
      field: 'available',
    })
  }
  return { available: balances.available - amount, held: balances.held + amount }
}

/**
 * Return frozen money to the available bucket.
 * @param balances - the current pair.
 * @param amount - the amount to release.
 * @returns the next pair.
 * @throws EconomyError `ECON_HOLD_CONFLICT` when held is short.
 */
export function afterRelease(balances: Balances, amount: number): Balances {
  assertBalances(balances)
  assertAmount(amount, 'release.amount')
  if (balances.held < amount) {
    throw economyError('holdConflict', `held ${String(balances.held)} is below the released ${String(amount)}`, {
      field: 'held',
    })
  }
  return { available: balances.available + amount, held: balances.held - amount }
}

/**
 * Move frozen money out of the account because the business paid it away.
 * @param balances - the current pair.
 * @param amount - the amount paid from the hold.
 * @returns the next pair.
 * @throws EconomyError `ECON_HOLD_CONFLICT` when held is short.
 */
export function afterSettleHold(balances: Balances, amount: number): Balances {
  assertBalances(balances)
  assertAmount(amount, 'settle.amount')
  if (balances.held < amount) {
    throw economyError('holdConflict', `held ${String(balances.held)} is below the settled ${String(amount)}`, {
      field: 'held',
    })
  }
  return { available: balances.available, held: balances.held - amount }
}

/**
 * Credit money into the available bucket.
 * @param balances - the current pair.
 * @param amount - the amount received.
 * @returns the next pair.
 */
export function afterDeposit(balances: Balances, amount: number): Balances {
  assertBalances(balances)
  assertAmount(amount, 'deposit.amount')
  return { available: addAmounts(balances.available, amount), held: balances.held }
}

/**
 * Debit money straight out of the available bucket.
 * @param balances - the current pair.
 * @param amount - the amount spent.
 * @returns the next pair.
 * @throws EconomyError `ECON_INSUFFICIENT_FUNDS` when available is short.
 */
export function afterWithdraw(balances: Balances, amount: number): Balances {
  assertBalances(balances)
  assertAmount(amount, 'withdraw.amount')
  if (balances.available < amount) {
    throw economyError('insufficientFunds', `available ${String(balances.available)} is below the spent ${String(amount)}`, {
      field: 'available',
    })
  }
  return { available: balances.available - amount, held: balances.held }
}

/**
 * Apply one operation to one pair. The single dispatch point keeps call sites
 * from inventing a sixth way money moves.
 * @param balances - the current pair.
 * @param operation - which movement.
 * @param amount - the amount.
 * @returns the next pair.
 */
export function applyOperation(balances: Balances, operation: LedgerOperation, amount: number): Balances {
  switch (operation) {
    case 'deposit':
      return afterDeposit(balances, amount)
    case 'withdraw':
      return afterWithdraw(balances, amount)
    case 'hold':
      return afterHold(balances, amount)
    case 'release':
      return afterRelease(balances, amount)
    case 'settleHold':
      return afterSettleHold(balances, amount)
  }
}

/** One side of a transaction, as the balance check reads it. 交易的一条分录，按余额检查读取。 */
export interface EntryLeg {
  /** `debit` takes money from the account, `credit` gives it. `debit` 从账户取走，`credit` 给入。 */
  readonly direction: 'debit' | 'credit'
  /** The leg's amount. 分录金额。 */
  readonly amount: number
}

/**
 * Whether one transaction's legs balance: debits equal credits.
 * @param legs - the transaction's legs.
 * @returns true when the money is conserved inside the transaction.
 */
export function transactionBalanced(legs: readonly EntryLeg[]): boolean {
  let debit = 0
  let credit = 0
  for (const leg of legs) {
    assertAmount(leg.amount, 'entry.amount')
    if (leg.direction === 'debit') debit = addAmounts(debit, leg.amount)
    else credit = addAmounts(credit, leg.amount)
  }
  return debit === credit
}

/**
 * The total supply held by a set of accounts: every bucket counts.
 * @param accounts - every account balance, system accounts included.
 * @returns the supply that must stay constant across transfers.
 */
export function totalSupply(accounts: readonly Balances[]): number {
  let total = 0
  for (const account of accounts) {
    assertBalances(account)
    total = addAmounts(total, account.available, account.held)
  }
  return total
}
