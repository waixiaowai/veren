/**
 * Integer VC arithmetic: the only place that decides what a legal amount is.
 *
 * The design forbids floats, zero, negatives and values beyond the safe integer
 * range (docs `rules.md` §2). Fees round up so a fractional basis point never
 * silently becomes free; every operation that shows money shows this exact
 * result, so a display and a ledger row cannot disagree about rounding.
 *
 * 整数 VC 算术：唯一决定「什么是合法金额」的地方。
 *
 * 设计禁止浮点、零、负数与超出安全整数范围的值（文档 `rules.md` §2）。手续费向上取整，
 * 因此一个非整数基点永远不会悄悄变成免费；每个展示金额的操作都展示这个确切结果，
 * 所以展示与账本行不可能对取整意见不一致。
 *
 * @module @veren/economy-domain/amount
 */

import { economyError } from './errors.ts'

/** Basis points in one whole unit (100% = 10,000 bps). 一个整单位的基点（100% = 10,000 bps）。 */
export const BPS_DENOMINATOR = 10_000

/**
 * Whether a value is a legal VC amount: a positive safe integer.
 * @param value - the candidate.
 * @returns true when it may be written to the ledger.
 */
export function isAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

/**
 * Assert a positive safe integer amount.
 * @param value - the candidate.
 * @param field - the machine-readable field name for the failure.
 * @returns the same amount, for chaining.
 * @throws EconomyError `ECON_AMOUNT_INVALID` when the value is not a legal amount.
 */
export function assertAmount(value: number, field = 'amount'): number {
  if (!isAmount(value)) {
    throw economyError('amountInvalid', `amount must be a positive safe integer, received ${String(value)}`, { field })
  }
  return value
}

/**
 * Assert a balance, which may be zero but never negative or fractional.
 * @param value - the candidate.
 * @param field - the machine-readable field name for the failure.
 * @returns the same value, for chaining.
 * @throws EconomyError `ECON_AMOUNT_INVALID` when the value is not a non-negative safe integer.
 */
export function assertBalance(value: number, field = 'balance'): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw economyError('amountInvalid', `balance must be a non-negative safe integer, received ${String(value)}`, { field })
  }
  return value
}

/**
 * Assert a fee rate in basis points.
 * @param bps - the candidate rate.
 * @returns the same rate, for chaining.
 * @throws EconomyError `ECON_AMOUNT_INVALID` when the rate is outside 0..10,000.
 */
export function assertFeeBps(bps: number): number {
  if (!Number.isSafeInteger(bps) || bps < 0 || bps > BPS_DENOMINATOR) {
    throw economyError('amountInvalid', `fee rate must be an integer in 0..${BPS_DENOMINATOR}, received ${String(bps)}`, { field: 'feeBps' })
  }
  return bps
}

/**
 * The fee for one price, rounded up to the next whole VC.
 * @param price - the author's price, a legal amount.
 * @param feeBps - the platform rate in basis points.
 * @returns the fee, or zero when the rate is zero.
 */
export function feeOf(price: number, feeBps: number): number {
  assertAmount(price, 'price')
  assertFeeBps(feeBps)
  if (feeBps === 0) return 0
  return Math.ceil((price * feeBps) / BPS_DENOMINATOR)
}

/** One purchase charge split into its parts. 一笔购买费用拆成各部分。 */
export interface Charge {
  /** The amount transferred to the author. 转给作者的金额。 */
  readonly price: number
  /** The amount moved to the system recycle account. 进入系统回收账户的金额。 */
  readonly fee: number
  /** What the buyer pays. 买方支付的总价。 */
  readonly total: number
}

/**
 * Split one purchase into author income and platform fee.
 * @param price - the author's price.
 * @param feeBps - the platform rate in basis points.
 * @returns the exact charge every party sees.
 */
export function chargeOf(price: number, feeBps: number): Charge {
  const fee = feeOf(price, feeBps)
  return { price, fee, total: price + fee }
}

/**
 * Add legal amounts, refusing overflow instead of wrapping.
 * @param values - the amounts to add.
 * @returns their sum.
 */
export function addAmounts(...values: readonly number[]): number {
  let total = 0
  for (const value of values) {
    assertBalance(total, 'total')
    total += value
  }
  if (!Number.isSafeInteger(total)) {
    throw economyError('amountInvalid', 'amount sum exceeds the safe integer range', { field: 'total' })
  }
  return total
}
