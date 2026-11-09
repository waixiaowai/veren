/**
 * Real-host test-case assertion acceptance: an author session creates a test case whose
 * assertions really execute a tool call and read a delivered file, then starts a test-case
 * run at one exact plugin version. The script polls the kernel run to a terminal state and
 * prints the stored TestCaseOutcome (status/evidence) together with the run's
 * `run.pluginSnapshot` and `run.pluginFacts` facts, so a version snapshot can be verified
 * on the real host.
 *
 * 真机测试案例断言验收：作者会话创建带可执行断言的测试案例（真实工具调用 + 交付文件读取），再以确切的插件版本
 * 启动案例运行。脚本轮询内核运行到终局，打印存储的 TestCaseOutcome（status/evidence）以及该运行的
 * `run.pluginSnapshot` 与 `run.pluginFacts` 事实，因此版本快照可在真机上被验证。
 *
 * Usage:
 *   node scripts/game/trial-assertion-flow.mjs [--version 0.3.0] [--offer @veren/game-demo-tool]
 *      [--timeout 600000] [--base http://127.0.0.1:3080]
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright-core'

const args = process.argv.slice(2)
const argOf = (name, fallback) => {
  const at = args.indexOf(`--${name}`)
  return at === -1 ? fallback : args[at + 1]
}
const BASE = argOf('base', 'http://127.0.0.1:3080')
const OFFER = argOf('offer', '@veren/game-demo-tool')
const ENCODED = encodeURIComponent(OFFER)
const API = `${BASE}/game/character/api`
const RUNNER = `${BASE}/game/api`
const OPERATOR = 'local-operator-2026'
const TIMEOUT_MS = Number(argOf('timeout', '600000'))
const ENTRY = readFileSync('deepseek/.dsh/stable-entry.txt', 'utf8').trim()
const EVIDENCE = 'artifacts/game-browser/trial-assertion-flow.json'
mkdirSync('artifacts/game-browser', { recursive: true })

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
})
const context = await browser.newContext({ viewport: { width: 1440, height: 1100 } })
const page = await context.newPage()
let authorSession = ''
page.on('request', request => {
  const header = request.headers()['x-game-session']
  if (request.url().includes('/game/character/api/') && header !== undefined) authorSession = header
})
await page.goto(ENTRY, { waitUntil: 'domcontentloaded', timeout: 90_000 })
await page.waitForTimeout(4_000)
await page.evaluate(() => {
  const node = [...document.querySelectorAll('button, [role="button"], a')].find(candidate => /^(游戏|game)$/iu.test((candidate.textContent ?? '').trim()))
  node?.click()
})
await page.waitForTimeout(3_000)
const cookie = (await context.cookies()).map(item => `${item.name}=${item.value}`).join('; ')

/** Call one character route as the author session. 以作者会话调用一条角色路由。 */
async function call(method, path, body) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { 'content-type': 'application/json', cookie, ...authorSession === '' ? {} : { 'x-game-session': authorSession } },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: response.status, body: JSON.parse(await response.text()) }
}

/** Call one operator runner route. 以 operator 身份调用一条运行器路由。 */
async function runnerCall(path) {
  const response = await fetch(`${RUNNER}${path}`, { headers: { 'x-game-token': OPERATOR } })
  return { status: response.status, body: JSON.parse(await response.text()) }
}

/** Read facts recorded on one run from the kernel database. 从内核数据库读取某运行落盘的事实。 */
function factsOf(runId) {
  try {
    const db = new DatabaseSync('deepseek/.dsh/game-kernel.sqlite', { readOnly: true })
    const rows = db.prepare('select kind, payload from game_run_events where run_id = ? order by rowid').all(runId)
    const facts = {}
    for (const row of rows) facts[String(row.kind)] = JSON.parse(String(row.payload))
    return facts
  } catch (error) {
    return { error: String(error) }
  }
}

/** Read the stored test case row and its parsed outcome. 读取存储的测试案例行及其解析后的结果。 */
function caseOf(testCaseId) {
  try {
    const db = new DatabaseSync('deepseek/.dsh/game-character.sqlite', { readOnly: true })
    const row = db.prepare('select id, status, run_id, actual, assertions_json, manual, version from game_test_case where id = ?').get(testCaseId)
    if (row === undefined) return undefined
    let actual = {}
    try { actual = JSON.parse(String(row.actual)) } catch { actual = { raw: String(row.actual) } }
    return { ...row, actual }
  } catch (error) {
    return { error: String(error) }
  }
}

/** The tool-result text the demo tool answers for one version. 该版本 demo 工具回答的文本前缀。 */
function expectedAnswer(version) {
  return `v${String(Number.parseInt(version.split('.')[1] ?? '0', 10))}:`
}

const offer = await call('GET', `/plugins/${ENCODED}`)
const currentVersion = offer.body?.data?.currentVersion ?? offer.body?.data?.versions?.[0]?.version
const version = argOf('version', String(currentVersion ?? '0.2.0'))
const prefix = expectedAnswer(version)
console.log(`offer=${OFFER} currentVersion=${String(currentVersion)} runVersion=${version} expectedPrefix=${prefix}`)

const created = await call('POST', '/testcases', {
  offer: OFFER, version,
  steps: 'call demo_assemble with topic market and record the answer in testcase-notes.md',
  expected: `demo_assemble answers ${prefix}market`,
  assertions: [
    { kind: 'tool-result', tool: 'demo_assemble', args: { topic: 'market' }, expect: { contains: prefix } },
    { kind: 'file', path: 'testcase-notes.md', expect: { contains: '#' } },
  ],
  requestId: `testcase-${String(Date.now())}`,
})
const testCase = created.body?.data
console.log('create test case ::', JSON.stringify({ status: created.status, testCase }).slice(0, 900))
if (testCase === undefined || testCase.id === undefined) {
  console.error('FAIL: the character side returned no test case')
  await browser.close()
  process.exit(1)
}
const assertionsDeclared = Array.isArray(testCase.assertions) && testCase.assertions.length > 0
if (!assertionsDeclared) {
  console.error('BLOCKED: the character create route did not forward executable assertions (testCase.assertions is empty); the case would land as needs-review and cannot run.')
  writeFileSync(EVIDENCE, JSON.stringify({ at: Date.now(), phase: 'create', testCase, created }, null, 2))
  await browser.close()
  process.exit(2)
}

const started = await call('POST', `/testcases/${testCase.id}/run`, { requestId: `run-${String(Date.now())}` })
console.log('start test-case run ::', JSON.stringify(started).slice(0, 700))
const runId = started.body?.data?.runId ?? started.body?.data?.run_id
if (typeof runId !== 'string' || runId === '') {
  console.error('FAIL: the runner returned no real run id')
  writeFileSync(EVIDENCE, JSON.stringify({ at: Date.now(), phase: 'start', testCase, started }, null, 2))
  await browser.close()
  process.exit(1)
}

let run
const deadline = Date.now() + TIMEOUT_MS
while (Date.now() < deadline) {
  const polled = await runnerCall(`/runs/${runId}`)
  run = polled.body?.data
  if (['completed', 'failed', 'stopped'].includes(String(run?.state))) break
  await page.waitForTimeout(5_000)
}
const stored = caseOf(testCase.id)
const facts = factsOf(runId)
const result = {
  at: Date.now(), offer: OFFER, version, runId, testCaseId: testCase.id,
  run, outcome: stored, facts,
  outcomeShape: {
    status: stored?.status, evidence: stored?.actual?.evidence, failureLog: stored?.actual?.failureLog,
  },
}
console.log('run ::', JSON.stringify(run))
console.log('testCaseOutcome ::', JSON.stringify(result.outcomeShape))
console.log('run.pluginSnapshot ::', JSON.stringify(facts['run.pluginSnapshot']))
console.log('run.pluginFacts ::', JSON.stringify(facts['run.pluginFacts']))
console.log('run.pluginScope ::', JSON.stringify(facts['run.pluginScope']))
writeFileSync(EVIDENCE, JSON.stringify(result, null, 2))
console.log(`evidence written to ${EVIDENCE}`)
await browser.close()
process.exit(String(run?.state) === 'completed' && stored?.status === 'pass' ? 0 : 1)
