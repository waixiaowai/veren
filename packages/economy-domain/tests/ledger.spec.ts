/**
 * The ledger's invariants are arithmetic, so they are proven here rather than
 * in a storage test: money moves only through the five operations, no bucket
 * goes negative, every transaction balances and a transfer never changes the
 * total supply.
 *
 * 账本不变量属于算术，因此在这里而不是在存储测试里证明：资金只经五种操作移动、
 * 没有桶会变成负数、每笔交易平衡、一次转账永不改变总供应。
 */

import { describe, expect, it } from 'vitest'
import {
  ZERO_BALANCES, afterDeposit, afterHold, afterRelease, afterSettleHold, afterWithdraw, applyOperation,
  totalSupply, transactionBalanced,
} from '../src/index.ts'

describe('balance movements', () => {
  it('freezes money without changing the account total', () => {
    const funded = afterDeposit(ZERO_BALANCES, 100)
    const held = afterHold(funded, 40)
    expect(held).toEqual({ available: 60, held: 40 })
    expect(totalSupply([held])).toBe(100)
  })

  it('refunds a hold back to available', () => {
    const held = afterHold(afterDeposit(ZERO_BALANCES, 100), 40)
    expect(afterRelease(held, 40)).toEqual({ available: 100, held: 0 })
  })

  it('pays a hold away without crediting the payer', () => {
    const held = afterHold(afterDeposit(ZERO_BALANCES, 100), 40)
    expect(afterSettleHold(held, 40)).toEqual({ available: 60, held: 0 })
  })

  it('refuses to overdraw either bucket', () => {
    expect(catchCode(() => afterHold(ZERO_BALANCES, 10))).toBe('ECON_INSUFFICIENT_FUNDS')
    expect(catchCode(() => afterWithdraw(afterDeposit(ZERO_BALANCES, 5), 6))).toBe('ECON_INSUFFICIENT_FUNDS')
    expect(catchCode(() => afterRelease(afterHold(afterDeposit(ZERO_BALANCES, 10), 4), 5))).toBe('ECON_HOLD_CONFLICT')
  })

  it('routes every operation through one dispatch point', () => {
    const funded = applyOperation(ZERO_BALANCES, 'deposit', 10)
    expect(applyOperation(funded, 'hold', 4)).toEqual({ available: 6, held: 4 })
    expect(applyOperation(funded, 'withdraw', 3)).toEqual({ available: 7, held: 0 })
  })
})

describe('transaction and supply invariants', () => {
  it('requires debits to equal credits', () => {
    expect(transactionBalanced([{ direction: 'debit', amount: 10 }, { direction: 'credit', amount: 10 }])).toBe(true)
    expect(transactionBalanced([{ direction: 'debit', amount: 10 }, { direction: 'credit', amount: 9 }])).toBe(false)
  })

  it('keeps the supply constant across a transfer', () => {
    const payer = afterWithdraw(afterDeposit(ZERO_BALANCES, 100), 30)
    const payee = afterDeposit(ZERO_BALANCES, 30)
    expect(totalSupply([payer, payee])).toBe(100)
  })
})

/**
 * Capture the thrown value so a spec can assert on its stable code.
 * @param run - the call expected to throw.
 * @returns the thrown code, or `undefined` when nothing threw.
 */
function catchCode(run: () => unknown): string | undefined {
  try {
    run()
    return undefined
  } catch (error: unknown) {
    return (error as { readonly code?: string }).code
  }
}
