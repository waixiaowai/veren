/**
 * score 基线对照（功能清单 6）。
 * 读取参考执行判分记录，给出 base 分与改进步；明确「基线分与改进分是两次
 * 测量」，不混入同一分母。delta 为百分点差，两位小数。
 *
 * score baseline comparison (Function Inventory 6). Reads reference judged
 * records, produces the base score and improvement delta; the two are separate
 * measurements, never merged into one denominator.
 *
 * @module @veren/harness2/score/score-base
 */
import type { BaseComparison } from '../types.ts'
import type { ScoreRow } from '../model.ts'
import { round2, mean } from '../util.ts'

/** 基线对照输入 / baseline input. */
export interface BaseInput {
  readonly baseRows: readonly ScoreRow[]
  readonly refinedScore: number | null
}

/** 两次测量的固定说明 / the fixed note that these are two measurements. */
const NOTE = 'baseline and refined scores are two separate measurements with different denominators / 基线分与改进分是两次测量，分母不同'

/** 计算基线对照 / compute the baseline comparison. */
export function buildBaseComparison(input: BaseInput): BaseComparison {
  const graded = input.baseRows.filter(r => r.graded && !r.stale && r.frac !== null)
  const baseMean = mean(graded.map(r => r.frac as number))
  const baseScore = baseMean === null ? null : round2(100 * baseMean)
  const delta = baseScore !== null && input.refinedScore !== null
    ? round2(input.refinedScore - baseScore) : null
  return {
    baseScore, refinedScore: input.refinedScore, delta, baseN: graded.length, note: NOTE,
  }
}
