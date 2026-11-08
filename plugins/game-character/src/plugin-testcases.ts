/**
 * Test cases: a reproducible case that proves a fix. The offer author or the reporter of the
 * related feedback may write one, and every case names the exact offer version it runs against;
 * only the verified author may start that run, through the real runner port (503 without it) in
 * an isolated workspace. A case created without executable assertions lands as `needs-review`
 * with `manual=1`: it can neither run nor prove a fix until a human writes real assertions. The
 * status is written only from the runner's terminal callback: completed -> pass, failed -> fail,
 * stopped -> back to draft, needs-review -> manual review.
 *
 * 测试案例：证明修复的可复现案例。商品作者或相关反馈的报告者可编写，每个案例点名它运行的确切商品版本；只有已认证
 * 作者能经真实运行器端口启动该运行（未接即 503），并在隔离工作区执行。未带可执行断言的案例落为 `needs-review`
 * 且 `manual=1`：在人工补上真实断言前既不可运行也不可证明修复。状态只由运行器终局回调写入：completed→pass、
 * failed→fail、stopped→回 draft、needs-review→人工复核。
 *
 * @module @veren/game-character/plugin-testcases
 */

import type { EntityManager } from '@veren/orm'
import {
  assertionsAreMachineCheckable, parseAssertions, type TestCaseAssertion,
} from '@veren/game-domain'
import { PluginTestCaseSchema, type PluginTestCaseEntity } from './entities.ts'
import { refuse, requireText } from './errors.ts'
import { readOffer } from './plugin-drafts.ts'
import { requireVerifiedAuthor } from './plugin-claims.ts'
import { feedbackOf } from './plugin-feedback.ts'
import { runnerInputOf, type TrialRunnerPort } from './plugin-run-port.ts'
import type { AtomicWriter } from './tx.ts'

/** The dependencies test-case commands need. 测试案例命令所需的依赖。 */
export interface PluginTestCaseDeps {
  readonly writer: AtomicWriter
  readonly now: () => number
  readonly newId: (prefix: string) => string
  readonly runner?: TrialRunnerPort
}

/** What one case declares. 一个测试案例声明的内容。 */
export interface TestCaseInput {
  readonly offerName: string
  readonly version: string
  readonly feedbackId?: string
  readonly steps: string
  readonly expected: string
  /** Executable assertions as an array or a JSON string; absent means a manual needs-review case. 可执行断言（数组或 JSON 字符串）；缺失即人工复核案例。 */
  readonly assertions?: unknown
}

/**
 * What the runner reports when a test-case run reaches a terminal state. The frozen runner
 * seam sends the terminal `status`; the earlier runner build sends only `passed`, so both are
 * accepted here: `completed`/`passed:true` maps to pass, `failed`/`passed:false` to fail,
 * `stopped` back to draft, and `needs-review` to the manual review status.
 * 运行器回报测试案例终局的内容。冻结接缝发送终局 `status`；早期运行器构建只发 `passed`，因此两者都接受：
 * `completed`/`passed:true` 映射 pass，`failed`/`passed:false` 映射 fail，`stopped` 回到 draft，
 * `needs-review` 映射到人工复核状态。
 */
export interface TestCaseOutcome {
  readonly testCaseId: string
  readonly runId: string
  /** The frozen terminal status; preferred when present. 冻结终局状态；存在时优先。 */
  readonly status?: 'completed' | 'failed' | 'stopped' | 'needs-review'
  /** The earlier runner's boolean verdict; used when `status` is absent. 早期运行器的布尔结论；`status` 缺失时使用。 */
  readonly passed?: boolean
  readonly actual?: string
  readonly evidence: readonly string[]
  readonly failureLog?: string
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

/** Read one case row. 读一行案例。 */
async function testCaseOf(manager: EntityManager, testCaseId: string): Promise<PluginTestCaseEntity | undefined> {
  return await manager.getRepository(PluginTestCaseSchema).findOneBy({ id: testCaseId })
}

/** Whether one person may write a case for this feedback: its reporter or the verified author. 某人是否可以为该反馈写案例：其报告者或已认证作者。 */
async function mayWriteCase(manager: EntityManager, actor: string, input: TestCaseInput): Promise<void> {
  const offer = await readOffer(manager, input.offerName)
  if (offer === undefined) throw refuse('GAME_NOT_FOUND', `no plugin offer ${input.offerName}`, { offerName: input.offerName })
  if (offer.author_person === actor) {
    await requireVerifiedAuthor(manager, input.offerName, actor)
    return
  }
  if (input.feedbackId === undefined) throw refuse('GAME_NOT_OWNER', `${actor} may not write a test case for ${input.offerName}`, { offerName: input.offerName })
  const feedback = await feedbackOf(manager, input.feedbackId)
  if (feedback === undefined) throw refuse('GAME_NOT_FOUND', `no feedback ${input.feedbackId}`, { feedbackId: input.feedbackId })
  if (feedback.reporter !== actor) throw refuse('GAME_NOT_OWNER', `${actor} did not report feedback ${input.feedbackId}`, { feedbackId: input.feedbackId })
  if (feedback.offer_name !== input.offerName || feedback.version !== input.version) {
    throw refuse('GAME_INVALID_INPUT', 'the feedback belongs to another offer version', { feedbackId: input.feedbackId })
  }
}

/** The stored shape of one case's assertions plus whether it is a manual case. 一个案例断言的存储形状以及它是否为人工案例。 */
interface ParsedCaseAssertions {
  readonly assertions: readonly TestCaseAssertion[]
  readonly assertionsJson: string
  readonly status: 'draft' | 'needs-review'
  readonly manual: number
}

/** Parse the declared assertions: absent means needs-review, malformed means 422. 解析声明的断言：缺失即 needs-review，非法即 422。 */
function parsedAssertionsOf(input: TestCaseInput): ParsedCaseAssertions {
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

/** Refuse a second case for the same feedback and version; the unique index backs this too. 拒绝同一反馈同一版本的第二案例；唯一索引同样兜底。 */
async function assertUniqueCase(manager: EntityManager, feedbackId: string, version: string): Promise<void> {
  if (feedbackId === '') return
  const rows = await manager.getRepository(PluginTestCaseSchema).findBy({ feedback_id: feedbackId, version })
  if (rows.length > 0) {
    throw refuse('GAME_CONFLICT', `feedback ${feedbackId} already has a ${version} test case`, { feedbackId, version })
  }
}

/**
 * Write one test case for an exact offer version; the author or the feedback reporter may write it.
 * 为一个确切商品版本写测试案例；商品作者或反馈报告者可以编写。
 * @param deps - the writer, clock and id factory.
 * @param actor - the offer author or the feedback reporter.
 * @param input - the case.
 * @param requestId - the idempotency key.
 * @returns the stored case.
 */
export async function createTestCase(
  deps: PluginTestCaseDeps, actor: string, input: TestCaseInput, requestId: string,
): Promise<TestCaseView> {
  const steps = requireText(input.steps, 'steps')
  const expected = requireText(input.expected, 'expected')
  const result = await deps.writer.run({
    businessKey: requestId, kind: 'plugin-testcase',
    parts: [input.offerName, input.version, actor, input.feedbackId ?? '', steps], scope: `person:${actor}`,
  }, async manager => await createCore(deps, manager, actor, { ...input, steps, expected }))
  return result.value
}

/** The transaction body of one case creation. 一次案例创建的事务体。 */
async function createCore(
  deps: PluginTestCaseDeps, manager: EntityManager, actor: string, input: TestCaseInput,
): Promise<TestCaseView> {
  await mayWriteCase(manager, actor, input)
  const parsed = parsedAssertionsOf(input)
  const feedbackId = input.feedbackId ?? ''
  await assertUniqueCase(manager, feedbackId, input.version)
  const now = deps.now()
  const row: PluginTestCaseEntity = {
    id: deps.newId('testcase'), offer_name: input.offerName, version: input.version,
    feedback_id: feedbackId, author_person: actor, steps: input.steps, expected: input.expected,
    actual: '', assertions_json: parsed.assertionsJson, manual: parsed.manual,
    status: parsed.status, run_id: '', goal_id: '', create_time: now, update_time: now,
  }
  await manager.getRepository(PluginTestCaseSchema).insert({ ...row })
  return testCaseViewOf(row)
}

/**
 * Start one real run for one case as its verified author; a repeated request replays the run
 * already bound to the case, a live/pass/fail case is not restarted, and a draft case (including
 * one whose previous run was stopped or whose outcome never landed) starts a fresh run at the
 * case's own exact version. A needs-review case cannot run. No port means 503.
 * 作为已认证作者为一个案例启动一次真实运行；重复请求重放已绑定的运行，running/pass/fail 案例不重开，draft 案例
 * （上一轮被停止或结果未落库）以案例自己的确切版本开新运行。needs-review 案例不可运行。端口缺失即 503。
 * @param deps - the writer, clock, id factory and runner port.
 * @param actor - the verified author.
 * @param testCaseId - the case.
 * @param requestId - the idempotency key.
 * @returns the case carrying the real run and goal ids.
 */
export async function startTestCaseRun(
  deps: PluginTestCaseDeps, actor: string, testCaseId: string, requestId: string,
): Promise<TestCaseView> {
  if (deps.runner === undefined) throw refuse('GAME_TRIAL_UNAVAILABLE', 'no real runner is wired, so a test-case run cannot start', { testCaseId })
  const result = await deps.writer.run({
    businessKey: requestId, kind: 'plugin-testcase-run', parts: [testCaseId, actor], scope: `person:${actor}`,
  }, async manager => await startRunCore(manager, actor, testCaseId))
  if (!result.applied) return await currentTestCase(deps, testCaseId)
  if (['running', 'pass', 'fail'].includes(result.value.status)) return result.value
  return await startOnRunner(deps, result.value)
}

/** Re-read the case so a replay returns the run bound by the first call. 重读案例，使重放返回首次调用绑定好的运行。 */
async function currentTestCase(deps: PluginTestCaseDeps, testCaseId: string): Promise<TestCaseView> {
  const row = await testCaseOf(deps.writer.source.manager, testCaseId)
  if (row === undefined) throw refuse('GAME_NOT_FOUND', `no test case ${testCaseId}`, { testCaseId })
  return testCaseViewOf(row)
}

/** The transaction body of one case-run start: validate the author and report the current case. 一次案例运行启动的事务体：校验作者并报告当前案例。 */
async function startRunCore(
  manager: EntityManager, actor: string, testCaseId: string,
): Promise<TestCaseView> {
  const row = await testCaseOf(manager, testCaseId)
  if (row === undefined) throw refuse('GAME_NOT_FOUND', `no test case ${testCaseId}`, { testCaseId })
  await requireVerifiedAuthor(manager, row.offer_name, actor)
  return testCaseViewOf(row)
}

/** Ask the runner for the case run at the case's own version, then bind its real ids. 以案例自己的版本向运行器请求运行，再绑定真实 id。 */
async function startOnRunner(deps: PluginTestCaseDeps, testCase: TestCaseView): Promise<TestCaseView> {
  const runner = deps.runner
  if (runner === undefined) throw refuse('GAME_TRIAL_UNAVAILABLE', 'no real runner is wired, so a test-case run cannot start', { testCaseId: testCase.id })
  if (testCase.status === 'needs-review' || testCase.manual) {
    throw refuse('GAME_RULE_REFUSED', `test case ${testCase.id} needs human review before it can run`, { testCaseId: testCase.id })
  }
  const manager = deps.writer.source.manager
  const input = await runnerInputOf(manager, {
    kind: 'testcase', testCaseId: testCase.id, personId: testCase.authorPerson, offerName: testCase.offerName,
    version: testCase.version, workspace: `testcases/${testCase.authorPerson}/${testCase.id}`,
    assertions: testCase.assertions,
  })
  const started = await runner.startTrial(input)
  if (typeof started.runId !== 'string' || started.runId.trim() === '') {
    throw refuse('GAME_TRIAL_UNAVAILABLE', 'the runner returned no real run id', { testCaseId: testCase.id })
  }
  const row = await testCaseOf(manager, testCase.id)
  if (row === undefined) throw refuse('GAME_NOT_FOUND', `no test case ${testCase.id}`, { testCaseId: testCase.id })
  const running: PluginTestCaseEntity = { ...row, run_id: started.runId, goal_id: started.goalId, status: 'running', update_time: deps.now() }
  await manager.getRepository(PluginTestCaseSchema).save(running)
  return testCaseViewOf(running)
}

/**
 * Record one terminal case outcome the runner observed; only this writes pass/fail, and a
 * repeated callback is a no-op after the first terminal write. `needs-review` stays a manual
 * case (`manual=1`) and may later be replaced by a real verdict.
 * 记录运行器观察到的一次案例终局结果；只有它写入 pass/fail，重复回调在第一次终局写入后不再生效。`needs-review`
 * 保持人工案例（`manual=1`），之后可被真实结论取代。
 * @param deps - the writer and clock.
 * @param outcome - the case, run id, terminal status or boolean verdict, actual result, evidence and failure log.
 */
export async function reportTestCaseOutcome(
  deps: Pick<PluginTestCaseDeps, 'writer' | 'now'>, outcome: TestCaseOutcome,
): Promise<void> {
  const manager = deps.writer.source.manager
  const row = await testCaseOf(manager, outcome.testCaseId)
  if (row === undefined) throw refuse('GAME_NOT_FOUND', `no test case ${outcome.testCaseId}`, { testCaseId: outcome.testCaseId })
  if (row.run_id !== '' && outcome.runId !== '' && row.run_id !== outcome.runId) {
    throw refuse('GAME_CONFLICT', `test case ${outcome.testCaseId} belongs to run ${row.run_id}, not ${outcome.runId}`, { testCaseId: outcome.testCaseId })
  }
  if (row.status === 'pass' || row.status === 'fail') return
  const status = caseStatusOf(outcome)
  const next: PluginTestCaseEntity = {
    ...row, status, run_id: outcome.runId === '' ? row.run_id : outcome.runId,
    manual: status === 'needs-review' ? 1 : row.manual,
    actual: JSON.stringify({ actual: outcome.actual ?? '', evidence: outcome.evidence, failureLog: outcome.failureLog ?? '' }),
    update_time: deps.now(),
  }
  await manager.getRepository(PluginTestCaseSchema).save(next)
}

/** Map one runner terminal outcome onto the stored case status; both callback shapes are accepted. 把运行器终局结果映射为存储的案例状态；两种回调形状都接受。 */
function caseStatusOf(outcome: TestCaseOutcome): string {
  if (outcome.status !== undefined) {
    if (outcome.status === 'completed') return 'pass'
    if (outcome.status === 'failed') return 'fail'
    if (outcome.status === 'needs-review') return 'needs-review'
    return 'draft'
  }
  if (outcome.passed !== undefined) return outcome.passed ? 'pass' : 'fail'
  throw refuse('GAME_INVALID_INPUT', 'a test-case outcome needs status or passed', { testCaseId: outcome.testCaseId })
}

/** List one offer's test cases, newest first. 列出一个商品的测试案例，新的在前。 */
export async function testCasesOf(deps: PluginTestCaseDeps, offerName: string): Promise<readonly TestCaseView[]> {
  const rows = await deps.writer.source.manager.getRepository(PluginTestCaseSchema).findBy({ offer_name: offerName })
  return rows.map(testCaseViewOf).sort((left, right) => right.createTime - left.createTime)
}
