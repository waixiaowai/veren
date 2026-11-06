/**
 * Calibration matrix: run the same 60-round economy under several fee and
 * starter-budget settings and three seeds each, so "which parameter keeps
 * long-horizon concentration bounded" is answered by measured rows instead of one
 * lucky seed.
 *
 * The matrix is a calibration probe, not an acceptance claim: every run must keep
 * the hard invariants (money conserved, no negatives, one settlement per quest,
 * external settlement and token transparency at 100%), and the aggregated Gini
 * values inform the parameter recommendation in the design's calibration section.
 *
 * 校准矩阵：同一 60 轮经济在若干费率与起始预算下各跑三个种子，用实测行回答「哪个参数能让长期集中度有界」，
 * 而不是靠一个侥幸的种子。
 *
 * 矩阵是校准探针，不是验收声明：每次运行都必须保持硬不变量（货币守恒、无负数、每任务一条结算、外部结算与
 * token 透明度 100%）；聚合的基尼值用于设计校准章的参数建议。
 *
 * @module @veren/economy/tests/simulation-calibration
 */

import { describe, expect, it } from 'vitest'
import { runSteadySimulation } from './support/simulation.ts'

/** One matrix cell. 矩阵的一格。 */
interface Cell {
  readonly label: string
  readonly starterBudget: number
  readonly marketFeeBps: number
}

/** The cells to compare: fee distance and budget distance from the baseline. 要比较的格子：相对基线的费率与预算距离。 */
const CELLS: readonly Cell[] = [
  { label: 'baseline', starterBudget: 1_000, marketFeeBps: 200 },
  { label: 'fee 10%', starterBudget: 1_000, marketFeeBps: 1_000 },
  { label: 'start 500', starterBudget: 500, marketFeeBps: 200 },
  { label: 'start 2,000', starterBudget: 2_000, marketFeeBps: 200 },
]

/** Three seeds make each cell a mean, not a single draw. 三个种子让每格是均值而不是单次抽样。 */
const SEEDS = [20_261_111, 20_261_112, 20_261_113]

describe('calibration matrix', () => {
  it('runs every cell across three seeds and keeps the hard invariants', async () => {
    const runs = []
    for (const cell of CELLS) {
      for (const seed of SEEDS) {
        const result = await runSteadySimulation({
          rounds: 60, persons: 12, seed, starterBudget: cell.starterBudget,
          marketFeeBps: cell.marketFeeBps, snapshotRounds: [20, 60],
        })
        const final = result.final
        runs.push({
          label: cell.label, seed, paid: final.paid, recycle: final.recycle,
          gini20: result.snapshots[0]?.metrics.gini ?? 0, gini60: final.gini,
        })
        expect(final.spendable + final.recycle).toBe(final.issued)
        expect(final.negativeBuckets).toBe(0)
        expect(final.settlements).toBe(final.paid + final.refunded + final.disputed)
        expect(final.usageRows).toBe(final.actions)
        expect(final.externalPaid).toBe(final.paid)
      }
    }
    const means = CELLS.map(cell => {
      const cellRuns = runs.filter(run => run.label === cell.label)
      const mean = (key: 'gini20' | 'gini60') => cellRuns.reduce((sum, run) => sum + run[key], 0) / cellRuns.length
      return { label: cell.label, gini20: mean('gini20'), gini60: mean('gini60'), paid: cellRuns[0]?.paid ?? 0 }
    })
    process.stdout.write(`calibration matrix runs: ${JSON.stringify(runs)}\n`)
    process.stdout.write(`calibration matrix means: ${JSON.stringify(means)}\n`)
    const meanOf = (label: string) => means.find(entry => entry.label === label)?.gini60 ?? 0
    expect(means).toHaveLength(CELLS.length)
    expect(meanOf('start 500')).toBeGreaterThan(meanOf('baseline') + 0.05)
    expect(meanOf('start 2,000')).toBeLessThan(meanOf('baseline') - 0.05)
    expect(Math.abs(meanOf('fee 10%') - meanOf('baseline'))).toBeLessThan(0.12)
  }, 300_000)
})
