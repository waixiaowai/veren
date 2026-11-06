/**
 * Model-token accounting: the real resource cost, kept deliberately separate
 * from VC.
 *
 * Docs `rules.md` §3 is explicit: every model call consumes tokens, but only a
 * deployment that configures an explicit rate may convert them into VC. The
 * four buckets mirror the host's durable `tokenUsage` projection — reasoning is
 * already inside output and must not be added again — and `reported: false`
 * survives a provider that returned no usage, so an unknown cost is never shown
 * as a free one.
 *
 * 模型 token 计量：真实资源成本，刻意与 VC 分开。
 *
 * 文档 `rules.md` §3 明确：每次模型调用都消耗 token，但只有配置了显式费率的部署才可以
 * 折算成 VC。四个桶对应宿主持久 `tokenUsage` 投影——推理已包含在输出里，不得再加一次——
 * 而 `reported: false` 保留「提供方未返回用量」这一事实，未知成本永远不会显示成免费。
 *
 * @module @veren/economy-domain/usage
 */

import { economyError } from './errors.ts'

/** One model-usage aggregate; the four buckets are disjoint. 一份模型用量归集；四个桶互不重叠。 */
export interface ModelUsage {
  /** Input tokens that were not served from cache. 未经缓存命中的输入 token。 */
  readonly uncachedInputTokens: number
  /** Output tokens; reasoning is already included. 输出 token；推理已包含在内。 */
  readonly outputTokens: number
  /** Input tokens read from the prompt cache. 从提示缓存读取的输入 token。 */
  readonly cacheReadTokens: number
  /** Input tokens written into the prompt cache. 写入提示缓存的输入 token。 */
  readonly cacheWriteTokens: number
}

/** Zero usage, the identity element of {@link addUsage}. 零用量，加法单位元。 */
export const ZERO_USAGE: ModelUsage = {
  uncachedInputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
}

/** The bucket names, in the order the host projection reports them. 桶名，按宿主投影报告顺序。 */
export const USAGE_BUCKETS = ['uncachedInputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens'] as const

/** One bucket name. 一个桶名。 */
export type UsageBucket = (typeof USAGE_BUCKETS)[number]

/**
 * Read one bucket, refusing a negative or fractional count.
 * @param usage - the aggregate.
 * @param bucket - which bucket.
 * @returns the bucket's count.
 */
export function bucketOf(usage: ModelUsage, bucket: UsageBucket): number {
  const value = usage[bucket]
  if (!Number.isSafeInteger(value) || value < 0) {
    throw economyError('amountInvalid', `usage bucket ${bucket} must be a non-negative safe integer`, { field: bucket })
  }
  return value
}

/**
 * Add two aggregates bucket by bucket.
 * @param left - one aggregate.
 * @param right - another aggregate.
 * @returns their bucket-wise sum.
 */
export function addUsage(left: ModelUsage, right: ModelUsage): ModelUsage {
  return {
    uncachedInputTokens: left.uncachedInputTokens + right.uncachedInputTokens,
    outputTokens: left.outputTokens + right.outputTokens,
    cacheReadTokens: left.cacheReadTokens + right.cacheReadTokens,
    cacheWriteTokens: left.cacheWriteTokens + right.cacheWriteTokens,
  }
}

/**
 * The total token count of one aggregate.
 * @param usage - the aggregate.
 * @returns the sum of all four buckets.
 */
export function usageTotal(usage: ModelUsage): number {
  return usage.uncachedInputTokens + usage.outputTokens + usage.cacheReadTokens + usage.cacheWriteTokens
}

/**
 * Whether an aggregate records no tokens at all.
 * @param usage - the aggregate.
 * @returns true when every bucket is zero.
 */
export function isUsageEmpty(usage: ModelUsage): boolean {
  return usageTotal(usage) === 0
}

/**
 * Build one reported aggregate from a host-shaped usage record, tolerating
 * absent optional fields the way the projection does.
 * @param record - the host's reported usage.
 * @returns the aggregate, with absent buckets at zero.
 */
export function usageFromHost(record: Partial<ModelUsage>): ModelUsage {
  return {
    uncachedInputTokens: record.uncachedInputTokens ?? 0,
    outputTokens: record.outputTokens ?? 0,
    cacheReadTokens: record.cacheReadTokens ?? 0,
    cacheWriteTokens: record.cacheWriteTokens ?? 0,
  }
}

/**
 * Subtract one cumulative aggregate from a later one, bucket by bucket.
 *
 * The provider reports cumulative totals per session; the economy counts the
 * increments between two samples. A negative bucket means the cumulative sample
 * went backwards — a cleared or replayed session — and is refused rather than
 * silently turning an unknown into a negative cost.
 *
 * 逐桶相减：用后一次累计减前一次。
 *
 * 提供方按会话报告累计总量，经济计算两次采样之间的增量。某个桶为负说明累计样本倒退了——会话被清空或重放——
 * 这里拒绝而不是把未知悄悄变成负成本。
 * @param cumulative - the later cumulative aggregate.
 * @param previous - the previously counted aggregate.
 * @returns the increment between the two samples.
 * @throws EconomyError `ECON_AMOUNT_INVALID` when a bucket went backwards.
 */
export function subtractUsage(cumulative: ModelUsage, previous: ModelUsage): ModelUsage {
  const delta = {
    uncachedInputTokens: cumulative.uncachedInputTokens - previous.uncachedInputTokens,
    outputTokens: cumulative.outputTokens - previous.outputTokens,
    cacheReadTokens: cumulative.cacheReadTokens - previous.cacheReadTokens,
    cacheWriteTokens: cumulative.cacheWriteTokens - previous.cacheWriteTokens,
  }
  for (const bucket of USAGE_BUCKETS) {
    if (delta[bucket] < 0) {
      throw economyError('amountInvalid', `usage bucket ${bucket} went backwards`, { field: bucket })
    }
  }
  return delta
}

/**
 * Whether one aggregate is bucket-wise at least another.
 * @param cumulative - the later sample.
 * @param previous - the earlier sample.
 * @returns true when no bucket went backwards.
 */
export function usageAtLeast(cumulative: ModelUsage, previous: ModelUsage): boolean {
  return USAGE_BUCKETS.every(bucket => cumulative[bucket] >= previous[bucket])
}

/**
 * Whether two aggregates carry the same counts.
 * @param left - one aggregate.
 * @param right - another aggregate.
 * @returns true when every bucket matches.
 */
export function usageEquals(left: ModelUsage, right: ModelUsage): boolean {
  return USAGE_BUCKETS.every(bucket => left[bucket] === right[bucket])
}

/** One usage sample plus whether the provider actually reported it. 一份用量样本，以及提供方是否真的报告了。 */
export interface UsageSample {
  /** False when the provider returned no usage; the aggregate is then unknown, not zero. 提供方未返回用量时为假；此时聚合是未知而不是零。 */
  readonly reported: boolean
  /** The aggregate as reported; all-zero when unreported. 报告到的聚合；未报告时全零。 */
  readonly usage: ModelUsage
}

/**
 * Sum samples, keeping the unreported fact separate from the numbers: a period
 * with any unreported call cannot claim a complete token total.
 * @param samples - the samples in any order.
 * @returns the aggregate and whether every call reported.
 */
export function sumUsage(samples: readonly UsageSample[]): UsageSample {
  let usage = ZERO_USAGE
  let reported = true
  for (const sample of samples) {
    usage = addUsage(usage, sample.usage)
    if (!sample.reported) reported = false
  }
  return { reported, usage }
}

/**
 * Whether one more estimated call fits inside a period's token budget.
 * @param usedTokens - tokens already consumed in the period.
 * @param limitTokens - the period's ceiling.
 * @param estimatedTokens - the next call's estimate.
 * @returns true when the estimate fits.
 * @throws EconomyError `ECON_TOKEN_BUDGET_EXCEEDED` when it does not.
 */
export function assertTokenBudget(usedTokens: number, limitTokens: number, estimatedTokens: number): boolean {
  if (!Number.isSafeInteger(limitTokens) || limitTokens < 0) {
    throw economyError('amountInvalid', 'token budget must be a non-negative safe integer', { field: 'modelTokenLimit' })
  }
  if (usedTokens + estimatedTokens <= limitTokens) return true
  throw economyError('tokenBudgetExceeded', `model token budget ${String(limitTokens)} is exhausted`, {
    field: 'modelTokenLimit',
    extra: { usedTokens, estimatedTokens },
  })
}
