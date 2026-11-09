/**
 * Executable test-case assertions, run inside the run's own agent scope after the session
 * reaches a terminal state and before the licence scope is uninstalled. A `tool-result`
 * assertion really calls the tool through the host tool runtime, a `file` assertion reads
 * the restricted workspace, and a `host-fact` assertion reads a kernel fact. Every line is
 * recorded as evidence; any failure makes the case fail, and a missing or unexecutable
 * scope never silently passes.
 *
 * 可执行测试案例断言：在运行自己的 agent 作用域内、会话到达终局后、license 作用域卸载前执行。`tool-result` 断言经
 * 宿主工具运行时真实调用工具，`file` 断言读受限工作区，`host-fact` 断言读内核事实。每条都记为证据；任一失败即
 * 案例失败；作用域缺失或不可执行绝不静默通过。
 *
 * @module @veren/game-runner/economy-assertions
 */

import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { evaluateExpect, type TestCaseAssertion } from '@veren/game-domain'
import { resolveInside } from './verifier.ts'

/** The live agent scope of one run, while its licence seat is still installed. 一次运行的存活 agent 作用域（license 席位仍安装时）。 */
export interface AssertionScope {
  readonly agent: Agent
  /** The restricted workspace the run worked in. 运行工作的受限工作区。 */
  readonly workspace: string
}

/** The kernel read a `host-fact` assertion performs. `host-fact` 断言执行的内核读取。 */
export interface AssertionKernel {
  lastFact(runId: string, kind: string): Promise<Readonly<Record<string, unknown>> | undefined>
}

/** What executing one assertion list proved. 执行一份断言列表所证明的内容。 */
export interface AssertionOutcome {
  readonly status: 'pass' | 'fail' | 'needs-review'
  readonly evidence: readonly string[]
}

/** One tool result as the assertion reads it. 断言读取的一次工具结果。 */
interface ToolCallLike {
  readonly type: 'tool-call'
  readonly id: string
  readonly name: string
  readonly arguments: string
}

/** The tool runtime face one Agent ctx exposes. Agent ctx 暴露的工具运行时面。 */
interface ToolRuntimeLike {
  execute(input: {
    readonly calls: readonly ToolCallLike[]
    readonly signal: AbortSignal
    readonly agent?: Agent
  }): Promise<{ readonly results: readonly { readonly result: ToolResultLike }[] }>
}

/** The settled result of one tool call. 一次工具调用的已结算结果。 */
interface ToolResultLike {
  readonly isError: boolean
  readonly content: readonly { readonly type?: string; readonly text?: string }[]
}

/** Inputs one assertion pass needs. 一次断言执行所需的输入。 */
export interface AssertionInput {
  readonly runId: string
  readonly assertions: readonly TestCaseAssertion[]
  readonly scope: AssertionScope | undefined
  readonly kernel: AssertionKernel
}

/**
 * Execute every assertion of one test case, in order, and record one evidence line each.
 * @param input - the run, its assertions, its live scope and the kernel reads.
 * @returns pass only when every assertion really passed; needs-review without assertions.
 */
export async function runAssertions(input: AssertionInput): Promise<AssertionOutcome> {
  if (input.assertions.length === 0) {
    return { status: 'needs-review', evidence: ['no execute assertion was declared; operator review required'] }
  }
  if (input.scope === undefined) {
    return { status: 'fail', evidence: ['the run agent scope is no longer alive; assertions could not run'] }
  }
  const evidence: string[] = []
  let allPassed = true
  for (const [index, assertion] of input.assertions.entries()) {
    const line = await runOne(input, assertion, index + 1)
    evidence.push(line)
    if (!line.includes(': pass')) allPassed = false
  }
  return { status: allPassed ? 'pass' : 'fail', evidence }
}

/** Execute one assertion and format its evidence line. 执行一条断言并格式化其证据行。 */
async function runOne(input: AssertionInput, assertion: TestCaseAssertion, index: number): Promise<string> {
  if (assertion.kind === 'tool-result') return await toolResultLine(input, assertion, index)
  if (assertion.kind === 'file') return await fileLine(input, assertion, index)
  return await hostFactLine(input, assertion, index)
}

/** Run one real tool call and compare its text result. 真实调用一次工具并比较其文本结果。 */
async function toolResultLine(input: AssertionInput, assertion: Extract<TestCaseAssertion, { kind: 'tool-result' }>, index: number): Promise<string> {
  const scope = input.scope
  if (scope === undefined) return `assertion[${String(index)}] tool-result ${assertion.tool}: fail (no live scope)`
  const tools = scope.agent.ctx.get('tools') as ToolRuntimeLike | undefined
  if (tools === undefined) return `assertion[${String(index)}] tool-result ${assertion.tool}: fail (no tool runtime)`
  try {
    const batch = await tools.execute({
      calls: [{
        type: 'tool-call', id: randomUUID(), name: assertion.tool,
        arguments: JSON.stringify(assertion.args),
      }],
      signal: new AbortController().signal, agent: scope.agent,
    })
    const result = batch.results[0]?.result
    if (result === undefined) return `assertion[${String(index)}] tool-result ${assertion.tool}: fail (no result)`
    const observed = result.content.map(part => part.text ?? '').join('\n')
    if (result.isError) return `assertion[${String(index)}] tool-result ${assertion.tool}: fail (tool error: ${clip(observed)})`
    return verdictLine(index, 'tool-result', assertion.tool, evaluateExpect(observed, assertion.expect), observed)
  } catch (error: unknown) {
    return `assertion[${String(index)}] tool-result ${assertion.tool}: fail (threw ${clip(String(error))})`
  }
}

/** Read one file inside the restricted workspace and judge it. 读取受限工作区内的一个文件并判定。 */
async function fileLine(input: AssertionInput, assertion: Extract<TestCaseAssertion, { kind: 'file' }>, index: number): Promise<string> {
  const scope = input.scope
  if (scope === undefined) return `assertion[${String(index)}] file ${assertion.path}: fail (no live scope)`
  const resolved = resolveInside(scope.workspace, assertion.path)
  if (!resolved.ok) return `assertion[${String(index)}] file ${assertion.path}: fail (${resolved.reason})`
  const observed = await readText(resolved.absolute)
  if (assertion.absent === true) {
    return `assertion[${String(index)}] file ${assertion.path}: ${observed === undefined ? 'pass' : 'fail'} (absent expected)`
  }
  if (observed === undefined) return `assertion[${String(index)}] file ${assertion.path}: fail (missing)`
  if (assertion.expect === undefined) return `assertion[${String(index)}] file ${assertion.path}: pass (present)`
  return verdictLine(index, 'file', assertion.path, evaluateExpect(observed, assertion.expect), observed)
}

/** Read one kernel fact field and compare it. 读取一个内核事实字段并比较。 */
async function hostFactLine(input: AssertionInput, assertion: Extract<TestCaseAssertion, { kind: 'host-fact' }>, index: number): Promise<string> {
  const fact = await input.kernel.lastFact(input.runId, assertion.fact)
  if (fact === undefined) return `assertion[${String(index)}] host-fact ${assertion.fact}.${assertion.field}: fail (no fact)`
  const value = fact[assertion.field]
  if (value === undefined) return `assertion[${String(index)}] host-fact ${assertion.fact}.${assertion.field}: fail (no field)`
  const observed = typeof value === 'string' ? value : JSON.stringify(value)
  return verdictLine(index, 'host-fact', `${assertion.fact}.${assertion.field}`, evaluateExpect(observed, assertion.expect), observed)
}

/** Format one assertion verdict line with a clipped observation. 以截断的观测值格式化一条断言结论行。 */
function verdictLine(index: number, kind: string, subject: string, passed: boolean, observed: string): string {
  return `assertion[${String(index)}] ${kind} ${subject}: ${passed ? 'pass' : 'fail'} (observed: ${clip(observed)})`
}

/** Read one UTF-8 file, or undefined when it does not exist. 读取一个 UTF-8 文件，不存在时为空。 */
async function readText(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf8')
  } catch (error: unknown) {
    void error
    return undefined
  }
}

/** Keep one observed value short enough for an evidence line. 把一个观测值缩短到适合证据行的长度。 */
function clip(text: string): string {
  const flat = text.replaceAll('\n', ' ⏎ ')
  return flat.length <= 160 ? flat : `${flat.slice(0, 157)}...`
}
