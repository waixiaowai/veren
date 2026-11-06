/**
 * Token accounting is a separate axis from VC, and these specs pin the two facts
 * that keep it honest: reasoning tokens are part of output (never added again),
 * and a provider that reports nothing makes the period incomplete rather than
 * free.
 *
 * Token 计量是与 VC 分开的一条轴，这些用例钉住让它保持诚实的两件事：推理 token 属于输出
 * （绝不重复相加），以及未报告的提供方让周期变成不完整而不是免费。
 */

import { describe, expect, it } from 'vitest'
import {
  ZERO_USAGE, addUsage, assertTokenBudget, isUsageEmpty, sumUsage, usageFromHost, usageTotal,
} from '../src/index.ts'

describe('aggregation', () => {
  it('sums the four buckets without double counting reasoning', () => {
    const usage = usageFromHost({ uncachedInputTokens: 100, outputTokens: 40, cacheReadTokens: 30, cacheWriteTokens: 5 })
    expect(usageTotal(usage)).toBe(175)
    expect(isUsageEmpty(ZERO_USAGE)).toBe(true)
    expect(isUsageEmpty(usage)).toBe(false)
  })

  it('adds bucket by bucket', () => {
    const total = addUsage(
      usageFromHost({ uncachedInputTokens: 10, outputTokens: 2 }),
      usageFromHost({ uncachedInputTokens: 5, cacheReadTokens: 7 }),
    )
    expect(total).toEqual({ uncachedInputTokens: 15, outputTokens: 2, cacheReadTokens: 7, cacheWriteTokens: 0 })
  })

  it('keeps the unreported fact when any call reported nothing', () => {
    const reported = { reported: true, usage: usageFromHost({ uncachedInputTokens: 10, outputTokens: 5 }) }
    const unknown = { reported: false, usage: ZERO_USAGE }
    expect(sumUsage([reported]).reported).toBe(true)
    expect(sumUsage([reported, unknown]).reported).toBe(false)
    expect(usageTotal(sumUsage([reported, unknown]).usage)).toBe(15)
  })
})

describe('budgets', () => {
  it('admits an estimate inside the period and refuses one past it', () => {
    expect(assertTokenBudget(100, 1_000, 50)).toBe(true)
    expect(catchCode(() => assertTokenBudget(980, 1_000, 50))).toBe('ECON_TOKEN_BUDGET_EXCEEDED')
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
