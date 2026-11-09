/**
 * Test-case model: the stored/view mapping, the executable assertions a case carries, and the
 * parser that turns a creation request into a runnable draft or a manual needs-review case. It
 * lives apart from the commands so the command module stays a pure orchestration surface.
 *
 * 测试案例模型：存储/视图映射、案例携带的可执行断言，以及把创建请求解析为可运行草稿或人工复核案例的解析器。
 * 它与命令分开，使命令模块保持纯编排面。
 *
 * @module @veren/game-character/plugin-testcase-model
 */

import {
  assertionsAreMachineCheckable, parseAssertions, type TestCaseAssertion,
} from '@veren/game-domain'
import { refuse } from './errors.ts'
import type { PluginTestCaseEntity } from './entities.ts'

/** What one case declares when it is created. 案例创建时声明的内容。 */
export interface TestCaseInput {
  readonly offerName: string
  readonly version: string
  readonly feedbackId?: string
  readonly steps: string
  readonly expected: string
  /** Executable assertions as an array or a JSON string; absent means a manual needs-review case. 可执行断言（数组或 JSON 字符串）；缺失即人工复核案例。 */
  readonly assertions?: unknown
}

/** One test case as callers read it. 调用方读到的测试案例。 */
export interface TestCaseView {
  readonly id: string
  readonly offerName: string
  readonly version: string
  readonly feedbackId: string
  readonly authorPerson: string
  readonly steps: string
  readonly expected: string
  readonly actual: string
  readonly assertions: readonly TestCaseAssertion[]
  readonly manual: boolean
  readonly status: string
  readonly runId: string
  readonly goalId: string
  readonly createTime: number
}

/** Map one case row onto its view; stored assertions are re-parsed and a broken row reads as none. 把案例行映射为视图；存储断言重新解析，坏行读作无断言。 */
export function testCaseViewOf(row: PluginTestCaseEntity): TestCaseView {
  return {
    id: row.id, offerName: row.offer_name, version: row.version, feedbackId: row.feedback_id,
    authorPerson: row.author_person, steps: row.steps, expected: row.expected, actual: row.actual,
    assertions: storedAssertionsOf(row.assertions_json), manual: Number(row.manual) === 1,
    status: row.status, runId: row.run_id, goalId: row.goal_id, createTime: Number(row.create_time),
  }
}

/** Parse stored assertion JSON, reading a broken row as no assertions. 解析存储断言 JSON，坏行读作无断言。 */
function storedAssertionsOf(text: string): readonly TestCaseAssertion[] {
  try {
    return parseAssertions(JSON.parse(text) as unknown)
  } catch {
    return []
  }
}

/** The stored shape of one case's assertions plus whether it is a manual case. 一个案例断言的存储形状以及它是否为人工案例。 */
export interface ParsedCaseAssertions {
  readonly assertions: readonly TestCaseAssertion[]
  readonly assertionsJson: string
  readonly status: 'draft' | 'needs-review'
  readonly manual: number
}

/** Parse the declared assertions: absent means needs-review, malformed means 422. 解析声明的断言：缺失即 needs-review，非法即 422。 */
export function parsedAssertionsOf(input: TestCaseInput): ParsedCaseAssertions {
  if (input.assertions === undefined) {
    return { assertions: [], assertionsJson: '[]', status: 'needs-review', manual: 1 }
  }
  const declared = input.assertions
  let value: unknown = declared
  if (typeof declared === 'string') {
    try {
      value = JSON.parse(declared) as unknown
    } catch {
      throw refuse('GAME_INVALID_INPUT', 'assertions must be a JSON array when sent as a string', { field: 'assertions' })
    }
  }
  let assertions: readonly TestCaseAssertion[]
  try {
    assertions = parseAssertions(value)
  } catch (error: unknown) {
    throw refuse('GAME_INVALID_INPUT', error instanceof Error ? error.message : 'invalid assertions', { field: 'assertions' })
  }
  if (!assertionsAreMachineCheckable(assertions)) {
    throw refuse('GAME_INVALID_INPUT', 'a test case needs at least one machine-checkable assertion', { field: 'assertions' })
  }
  return { assertions, assertionsJson: JSON.stringify(assertions), status: 'draft', manual: 0 }
}
