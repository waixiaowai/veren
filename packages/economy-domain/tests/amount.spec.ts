/**
 * Amount arithmetic is the ledger's first line of defense, so these specs pin
 * the shapes a caller may not pass (zero, negative, fractional, overflowing) and
 * the exact rounding every displayed total must match.
 *
 * 金额算术是账本的第一道防线，因此这些用例钉住调用方不得传入的形状（零、负数、小数、
 * 溢出）以及每个展示总价必须匹配的确切取整。
 */

import { describe, expect, it } from 'vitest'
import { addAmounts, assertAmount, chargeOf, feeOf, isAmount } from '../src/index.ts'
import { asEconomyError } from '../src/index.ts'

describe('legal amounts', () => {
  it('accepts a positive safe integer only', () => {
    expect(isAmount(1)).toBe(true)
    expect(isAmount(1_000)).toBe(true)
    for (const bad of [0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1, '1']) {
      expect(isAmount(bad)).toBe(false)
    }
  })

  it('refuses a zero, negative or fractional amount with ECON_AMOUNT_INVALID', () => {
    for (const bad of [0, -5, 2.25]) {
      const error = asEconomyError(catchOf(() => assertAmount(bad)))
      expect(error?.code).toBe('ECON_AMOUNT_INVALID')
      expect(error?.retryable).toBe(false)
    }
  })
})

describe('platform fee', () => {
  it('rounds a basis-point fee up to the next whole VC', () => {
    expect(feeOf(100, 200)).toBe(2)
    expect(feeOf(101, 200)).toBe(3)
    expect(feeOf(1, 1)).toBe(1)
    expect(feeOf(500, 0)).toBe(0)
  })

  it('splits a purchase into price, fee and total that add up', () => {
    const charge = chargeOf(999, 250)
    expect(charge.price).toBe(999)
    expect(charge.fee).toBe(25)
    expect(charge.total).toBe(1024)
  })

  it('refuses a fee rate outside 0..10,000 basis points', () => {
    expect(asEconomyError(catchOf(() => feeOf(100, -1)))?.code).toBe('ECON_AMOUNT_INVALID')
    expect(asEconomyError(catchOf(() => feeOf(100, 10_001)))?.code).toBe('ECON_AMOUNT_INVALID')
  })
})

describe('amount sums', () => {
  it('adds legal amounts', () => {
    expect(addAmounts(1, 2, 3)).toBe(6)
  })

  it('refuses to wrap past the safe integer range', () => {
    expect(asEconomyError(catchOf(() => addAmounts(Number.MAX_SAFE_INTEGER, 1)))?.code).toBe('ECON_AMOUNT_INVALID')
  })
})

/**
 * Capture the thrown value so a spec can assert on its stable code.
 * @param run - the call expected to throw.
 * @returns the thrown value, or `undefined` when nothing threw.
 */
function catchOf(run: () => unknown): unknown {
  try {
    run()
    return undefined
  } catch (error: unknown) {
    return error
  }
}
