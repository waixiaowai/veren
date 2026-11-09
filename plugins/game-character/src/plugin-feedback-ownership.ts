/**
 * Feedback ownership proof: before a report row exists, the kernel facts must show the reporter
 * really owns the run — the run exists, its goal was created by the reporter, and the run's own
 * plugin fact names this person, offer and version (or, when it carries `run.pluginScope`
 * instead, the exact package version it installed). A mismatch is a 422 carrying the expected
 * and actual values, so a model cannot file feedback against somebody else's work.
 *
 * 反馈归属证明：在写入任何反馈行之前，内核事实必须证明报告者真实拥有该运行——运行存在、其目标由报告者创建、
 * 运行自身的插件事实点名此人/商品/版本（若只有 `run.pluginScope`，则其 installed 必须含精确包版本）。不一致即
 * 422 并带期望值与实际值，因此模型不能对别人的工作提交反馈。
 *
 * @module @veren/game-character/plugin-feedback-ownership
 */

import { refuse } from './errors.ts'
import type { FeedbackInput } from './plugin-feedback.ts'
import type { RunFactPort } from './run-facts.ts'

/**
 * Prove the reporter really owns the run before any report row exists.
 * 在写入任何反馈行之前证明报告者真实拥有该运行。
 * @param runFacts - the kernel facts port.
 * @param reporter - the reporting person.
 * @param input - the report naming the run, offer and version.
 */
export async function assertRunOwnership(runFacts: RunFactPort, reporter: string, input: FeedbackInput): Promise<void> {
  const run = await runFacts.run(input.runId)
  if (run === undefined) throw refuse('GAME_NOT_FOUND', `no run ${input.runId}`, { runId: input.runId })
  const creator = await runFacts.goalCreatedBy(run.goalId)
  if (creator === undefined) throw refuse('GAME_NOT_FOUND', `no goal ${run.goalId}`, { runId: input.runId, goalId: run.goalId })
  if (creator !== reporter) {
    throw refuse('GAME_NOT_OWNER', `${reporter} did not create the goal of run ${input.runId}`, {
      runId: input.runId, expected: reporter, actual: creator,
    })
  }
  const pluginRun = await runFacts.lastFact(input.runId, 'run.pluginRun')
  if (pluginRun !== undefined) {
    assertPluginRunMatches(reporter, input, pluginRun)
    return
  }
  const scope = await runFacts.lastFact(input.runId, 'run.pluginScope')
  assertScopeInstalled(reporter, input, scope)
}

/** Refuse a `run.pluginRun` fact whose person, offer or version differs from the report. 拒绝与反馈不一致的 `run.pluginRun` 事实。 */
function assertPluginRunMatches(reporter: string, input: FeedbackInput, fact: Readonly<Record<string, unknown>>): void {
  const actual = {
    personId: String(fact['personId'] ?? ''), offerName: String(fact['offerName'] ?? ''),
    version: String(fact['version'] ?? ''),
  }
  const expected = { personId: reporter, offerName: input.offerName, version: input.version }
  if (actual.personId === expected.personId && actual.offerName === expected.offerName && actual.version === expected.version) return
  throw refuse('GAME_INVALID_INPUT', `run ${input.runId} belongs to another plugin run than ${input.offerName}@${input.version}`, {
    runId: input.runId, expected: JSON.stringify(expected), actual: JSON.stringify(actual),
  })
}

/** Refuse a run whose `run.pluginScope` did not install the exact offer version. 拒绝未安装精确商品版本的 `run.pluginScope` 运行。 */
function assertScopeInstalled(reporter: string, input: FeedbackInput, scope: Readonly<Record<string, unknown>> | undefined): void {
  const expected = { packageName: input.offerName, version: input.version }
  const installed = Array.isArray(scope?.['installed']) ? scope['installed'] : []
  const found = installed.some(entry => typeof entry === 'object' && entry !== null
    && (entry as Readonly<Record<string, unknown>>)['packageName'] === expected.packageName
    && (entry as Readonly<Record<string, unknown>>)['version'] === expected.version)
  if (found) return
  throw refuse('GAME_INVALID_INPUT', `run ${input.runId} did not install ${input.offerName}@${input.version}`, {
    runId: input.runId, expected: JSON.stringify(expected),
    actual: JSON.stringify({ reporter, installed: installed.length }),
  })
}
