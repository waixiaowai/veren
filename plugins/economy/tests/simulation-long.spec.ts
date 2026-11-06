/**
 * The long-horizon simulation's assertions: money never leaks, every quest ends in
 * exactly one settlement, and the metrics the design asks for stay computable and
 * non-degenerate. The printed line is the record the design's calibration section
 * quotes.
 *
 * 长周期仿真的断言：货币不泄漏、每条任务恰好一条结局、设计要求的指标可计算且不退化。打印行是校准章节引用的记录。
 *
 * @module @veren/economy/tests/simulation-long
 */

import { describe, expect, it } from 'vitest'
import { runLongSimulation } from './support/simulation.ts'

describe('long-horizon economic simulation', () => {
  it('runs twenty rounds without leaking money and reports every metric', async () => {
    const metrics = await runLongSimulation({ rounds: 20, persons: 12, seed: 20_261_107 })
    process.stdout.write(`long simulation: ${JSON.stringify(metrics)}\n`)
    expect(metrics.negativeBuckets).toBe(0)
    expect(metrics.spendable + metrics.recycle).toBe(metrics.issued)
    expect(metrics.settlements).toBe(metrics.paid + metrics.refunded + metrics.disputed)
    expect(metrics.paid).toBeGreaterThan(100)
    expect(metrics.usageRows).toBe(metrics.actions)
    expect(metrics.externalPaid).toBe(metrics.paid)
    expect(metrics.consumptions).toBeGreaterThan(0)
    expect(metrics.revisedPaid).toBeGreaterThan(0)
    expect(metrics.gini).toBeLessThan(0.7)
  }, 120_000)
})
