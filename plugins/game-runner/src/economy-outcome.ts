/**
 * How one bounded run's terminal state reaches the character side: a trial or a test case,
 * never both, called through its owning object (character methods read `this`), and always
 * carrying the real terminal status so a stopped run can be re-run instead of counted as a
 * failure. The token sum also lives here, because the outcome row records it.
 *
 * 受限运行的终局如何到达角色侧：试用或测试案例，二者只居其一；经拥有者对象调用（角色方法读 `this`），
 * 且总是携带真实终局状态，停止的运行因此可重跑而不是算失败。token 求和也在本文件，因为终局行会记录它。
 *
 * @module @veren/game-runner/economy-outcome
 */

import type { Context } from '@deepseek-ai/cordis'
import type { CharacterEconomy, EconomyTrialOutcome } from './character-economy.ts'
import { readTokenBuckets } from './verification.ts'

/** What one terminal outcome says when it reaches the character side. 终局结果到达角色侧时携带的内容。 */
export interface OutcomeFacts {
  readonly kind: 'trial' | 'testcase'
  readonly runKey: string
  readonly runId: string
  readonly status: EconomyTrialOutcome['status']
  readonly evidence: readonly string[]
  readonly failure: string
  readonly tokens: number
  readonly durationMs: number
}

/** The tokens one session spent, summed over the four buckets. 某会话消耗的 token，四桶求和。 */
export function tokenTotalOf(ctx: Context, sessionId: string): number {
  const buckets = readTokenBuckets(ctx, sessionId)
  return buckets.uncachedInputTokens + buckets.outputTokens + buckets.cacheReadTokens + buckets.cacheWriteTokens
}

/** Write one terminal outcome to the character side: a trial or a test case, never both. 把一次终局结果写给角色侧：试用或测试案例，二者只居其一。 */
export async function writeOutcome(surface: CharacterEconomy, outcome: OutcomeFacts): Promise<void> {
  const failureLog = outcome.failure === '' ? {} : { failureLog: outcome.failure }
  const plugins = surface.plugins
  /** Bind to the owning object, never detach: character methods read `this`. 绑定到拥有者对象、绝不脱钩：角色方法读 `this`。 */
  if (outcome.kind === 'trial') {
    const report = plugins === undefined ? undefined : plugins.reportTrialOutcome?.bind(plugins)
    if (report !== undefined) {
      await report({
        trialId: outcome.runKey, runId: outcome.runId, status: outcome.status, tokens: outcome.tokens,
        durationMs: outcome.durationMs, evidence: outcome.evidence, ...failureLog,
      })
    }
    return
  }
  const report = plugins === undefined
    ? surface.reportTestCaseOutcome
    : plugins.reportTestCaseOutcome?.bind(plugins) ?? surface.reportTestCaseOutcome
  if (report !== undefined) {
    await report({
      testCaseId: outcome.runKey, runId: outcome.runId, passed: outcome.status === 'completed',
      status: outcome.status, evidence: outcome.evidence, ...failureLog,
    })
  }
}
