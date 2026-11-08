/**
 * Test cases: a reproducible case that proves a fix. The offer author or the reporter of the
 * related feedback may write one; only the verified author may start its run, and the run is
 * started through the real runner port (503 without it) in an isolated workspace. The status is
 * written only from the runner's terminal callback: completed -> pass, failed -> fail, stopped
 * -> back to draft. A buyer or a model can therefore neither start a case run nor fake a result.
 *
 * 测试案例：证明修复的可复现案例。商品作者或相关反馈的报告者可以编写；只有已认证作者可以启动运行，运行经真实
 * 运行器端口在隔离工作区启动（未接即 503）。状态只由运行器终局回调写入：completed→pass、failed→fail、
 * stopped→回到 draft。因此买方或模型既不能启动案例运行，也不能伪造结果。
 *
 * @module @veren/game-character/plugin-testcases
 */

import type { EntityManager } from '@veren/orm'
import { PluginTestCaseSchema, type PluginTestCaseEntity } from './entities.ts'
import { refuse, requireText } from './errors.ts'
import { readOffer } from './plugin-drafts.ts'
import { requireVerifiedAuthor } from './plugin-claims.ts'
import { currentVersionWithin } from './plugin-publishing.ts'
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
}

/**
 * What the runner reports when a test-case run reaches a terminal state. The frozen runner
 * seam sends the terminal `status`; the earlier runner build sends only `passed`, so both are
 * accepted here: `completed`/`passed:true` maps to pass, `failed`/`passed:false` to fail, and
 * `stopped` back to draft so the case can be rerun. Accepting both is what keeps a real
 * completed test case from staying `draft` when the runner only sends its boolean verdict.
 * 运行器回报测试案例终局的内容。冻结接缝发送终局 `status`；早期运行器构建只发 `passed`，因此这里两者都接受：
 * `completed`/`passed:true` 映射 pass，`failed`/`passed:false` 映射 fail，`stopped` 回到 draft 以便重跑。
 * 两者都接受，正是为了避免真实已完成的测试案例在运行器只发布尔结论时停留在 `draft`。
 */
export interface TestCaseOutcome {
  readonly testCaseId: string
  readonly runId: string
  /** The frozen terminal status; preferred when present. 冻结终局状态；存在时优先。 */
  readonly status?: 'completed' | 'failed' | 'stopped'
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
  readonly status: string
  readonly runId: string
  readonly goalId: string
  readonly createTime: number
}

/** Map one case row onto its view. 把案例行映射为视图。 */
export function testCaseViewOf(row: PluginTestCaseEntity): TestCaseView {
  return {
    id: row.id, offerName: row.offer_name, version: row.version, feedbackId: row.feedback_id,
    authorPerson: row.author_person, steps: row.steps, expected: row.expected, actual: row.actual,
    status: row.status, runId: row.run_id, goalId: row.goal_id, createTime: Number(row.create_time),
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

/**
 * Write one draft test case for a public offer version.
 * 为一个公开商品版本写一个草稿测试案例。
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
  const now = deps.now()
  const row: PluginTestCaseEntity = {
    id: deps.newId('testcase'), offer_name: input.offerName, version: input.version,
    feedback_id: input.feedbackId ?? '', author_person: actor, steps: input.steps, expected: input.expected,
    actual: '', status: 'draft', run_id: '', goal_id: '', create_time: now, update_time: now,
  }
  await manager.getRepository(PluginTestCaseSchema).insert({ ...row })
  return testCaseViewOf(row)
}

/**
 * Start one real run for one case as its verified author; a repeated request replays the run
 * already bound to the case, a live/pass/fail case is not restarted, and a draft case (including
 * one whose previous run was stopped or whose outcome never landed) starts a fresh run. No port
 * means 503.
 * 作为已认证作者为一个案例启动一次真实运行；重复请求重放已绑定的运行，running/pass/fail 案例不重开，
 * draft 案例（上一轮被停止或结果未落库）开新运行。端口缺失即 503。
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

/** Ask the runner for the case run, then bind its real ids; a case run starts at most once until it is stopped. 向运行器请求案例运行再绑定真实 id；案例停止前最多启动一次。 */
async function startOnRunner(deps: PluginTestCaseDeps, testCase: TestCaseView): Promise<TestCaseView> {
  const runner = deps.runner
  if (runner === undefined) throw refuse('GAME_TRIAL_UNAVAILABLE', 'no real runner is wired, so a test-case run cannot start', { testCaseId: testCase.id })
  const manager = deps.writer.source.manager
  const resolved = await currentVersionWithin(manager, testCase.offerName, testCase.version)
  const input = await runnerInputOf(manager, {
    kind: 'testcase', testCaseId: testCase.id, personId: testCase.authorPerson, offerName: testCase.offerName,
    version: resolved.version, workspace: `testcases/${testCase.authorPerson}/${testCase.id}`,
  })
  const started = await runner.startTrial(input)
  if (typeof started.runId !== 'string' || started.runId.trim() === '') {
    throw refuse('GAME_TRIAL_UNAVAILABLE', 'the runner returned no real run id', { testCaseId: testCase.id })
  }
  const row = await testCaseOf(manager, testCase.id)
  if (row === undefined) throw refuse('GAME_NOT_FOUND', `no test case ${testCase.id}`, { testCaseId: testCase.id })
  const running: PluginTestCaseEntity = { ...row, version: resolved.version, run_id: started.runId, goal_id: started.goalId, status: 'running', update_time: deps.now() }
  await manager.getRepository(PluginTestCaseSchema).save(running)
  return testCaseViewOf(running)
}

/**
 * Record one terminal case outcome the runner observed; only this writes pass/fail, and a
 * repeated callback is a no-op after the first terminal write. Both the frozen `status` shape
 * and the earlier runner's `passed` boolean are accepted, so a completed real run always lands
 * as `pass` instead of silently staying `draft`.
 * 记录运行器观察到的一次案例终局结果；只有它写入 pass/fail，重复回调在第一次终局写入后不再生效。冻结的
 * `status` 形状与早期运行器的 `passed` 布尔都接受，因此真实完成的运行一定会落成 `pass`，不会静默停在 `draft`。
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
  const next: PluginTestCaseEntity = {
    ...row, status: caseStatusOf(outcome), run_id: outcome.runId === '' ? row.run_id : outcome.runId,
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
