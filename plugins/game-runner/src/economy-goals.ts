/**
 * The deterministic goal one bounded run asks for: a trial writes trial-notes.md and a
 * test case writes testcase-notes.md, each with a real content check. The kernel refuses a
 * goal without acceptance, so this module never returns an empty list.
 *
 * 一次受限运行要求的确定性目标：试用写 trial-notes.md，测试案例写 testcase-notes.md，各带真实内容检查。
 * 内核拒绝无验收项的目标，因此本模块绝不返回空列表。
 *
 * @module @veren/game-runner/economy-goals
 */

import type { EconomyTrialInput } from './character-economy.ts'

/**
 * The deterministic goal one bounded run asks for. A trial must write trial-notes.md and a
 * test case must write testcase-notes.md, each with a real content check; the kernel
 * refuses a goal without acceptance, so this is never empty and never invented.
 * 一次受限运行要求的确定性目标。试用必须写 trial-notes.md，测试案例必须写 testcase-notes.md，各带真实内容
 * 检查；内核拒绝无验收项的目标，因此这里既不为空也不编造。
 * @param input - the bounded-run request.
 * @returns the title, the work description and the real acceptance items.
 */
export function boundedGoalOf(input: EconomyTrialInput): {
  readonly title: string
  readonly description: string
  readonly acceptance: readonly string[]
} {
  const tools = input.versionSpec.tools.map(tool => tool.name)
  const main = tools[0] ?? 'a declared tool'
  if (input.kind === 'trial') {
    return {
      title: `Trial: ${input.offerName}@${input.version}`,
      description: [
        `Run one small real task with the licensed tools of ${input.offerName}@${input.version}.`,
        `Call ${main}${tools.length > 1 ? ` (or one of: ${tools.join(', ')})` : ''}, then write the result into trial-notes.md:`,
        'state whether the call succeeded, quote what it returned, and name the limits this trial ran under',
        `(token budget ${input.policy.trialTokens}, ${input.policy.trialMinutes} minutes, restricted workspace only).`,
      ].join(' '),
      acceptance: ['file:trial-notes.md | contains:# '],
    }
  }
  const steps = (input.caseSteps ?? []).filter(step => step.trim() !== '')
  const expected = (input.caseExpected ?? '').trim()
  return {
    title: `Test case: ${input.offerName}@${input.version} #${input.testCaseId ?? ''}`,
    description: [
      steps.length > 0 ? `Reproduce this test case with ${main}: ${steps.join(' -> ')}.` : `Reproduce the described test case with ${main}.`,
      expected === '' ? '' : `Expected: ${expected}`,
      'Write the observed result into testcase-notes.md: state pass or fail, quote the tool output, and keep it inside the workspace.',
    ].filter(part => part !== '').join(' '),
    acceptance: ['file:testcase-notes.md | contains:# '],
  }
}
