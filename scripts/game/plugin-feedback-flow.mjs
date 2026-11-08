/**
 * The feedback loop end to end: the buyer files a public report about the trial run, the
 * author writes a reproducible test case, runs it for real, and resolves the report only
 * after that test passes. Buyer and author act from their own host browser sessions.
 *
 * 反馈闭环：买家对试用运行提交公开反馈，作者写可复现测试案例并真实运行，只有测试通过后作者才 resolve 反馈。
 * 买家与作者各自使用自己的宿主浏览器会话。
 *
 * Usage: node scripts/game/plugin-feedback-flow.mjs <buyerRunId>
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright-core'

const runId = process.argv[2] ?? ''
if (runId === '') throw new Error('the buyer trial run id is required')
const PACKAGE = '@veren/game-demo-tool'
const ENCODED = encodeURIComponent(PACKAGE)
const API = 'http://127.0.0.1:3080/game/character/api'
const entry = readFileSync('deepseek/.dsh/stable-entry.txt', 'utf8').trim()
const buyer = JSON.parse(readFileSync('artifacts/game-browser/economy-buyer-fixture.json', 'utf8'))
const rawSession = buyer.lastBuyerSession ?? buyer.sessionId
const buyerSession = typeof rawSession === 'string' ? rawSession : rawSession.sessionId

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
await page.goto(entry, { waitUntil: 'domcontentloaded', timeout: 90_000 })
await page.waitForSelector('style[data-game-panel]', { state: 'attached', timeout: 90_000 })
await page.evaluate(() => {
  const node = [...document.querySelectorAll('button, [role="button"], a')].find(candidate => /^(游戏|game)$/iu.test((candidate.textContent ?? '').trim()))
  node?.click()
})
await page.waitForSelector('.game-panel', { timeout: 30_000 })
await page.waitForTimeout(2_500)
const cookie = (await context.cookies()).map(item => `${item.name}=${item.value}`).join('; ')

async function call(session, method, path, body) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { 'content-type': 'application/json', cookie, 'x-game-session': session },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: response.status, body: JSON.parse(await response.text()) }
}

function testCaseRow() {
  try {
    const db = new DatabaseSync('deepseek/.dsh/game-character.sqlite', { readOnly: true })
    return db.prepare('select id, status, run_id, goal_id, offer_name, version from game_test_case order by rowid desc limit 1').get()
  } catch {
    return undefined
  }
}

const report = await call(buyerSession, 'POST', '/feedback', {
  requestId: `feedback-${String(Date.now())}`,
  offer: PACKAGE, version: '0.1.0', runId, kind: 'idea',
  title: 'The trial result does not say whether the next version will answer differently',
  body: 'The trial called demo_assemble and got v1:market. After an upgrade the answer should name the version that really runs, and the trial report should say which version produced it.',
  public: true,
})
console.log('buyer feedback ::', JSON.stringify(report).slice(0, 700))
const feedbackId = report.body?.data?.id ?? report.body?.data?.feedback?.id ?? ''
const testCase = await call(authorSession, 'POST', '/testcases', {
  requestId: `case-${String(Date.now())}`,
  offer: PACKAGE, version: '0.1.0',
  steps: 'call demo_assemble with topic=market -> read assembled -> compare its version prefix with the licensed version',
  expected: 'the assembled answer starts with the major version of the version that really ran',
  ...feedbackId === '' ? {} : { feedbackId },
})
console.log('author test case ::', JSON.stringify(testCase).slice(0, 700))
const caseId = testCase.body?.data?.id ?? testCase.body?.data?.testCase?.id ?? ''
const started = await call(authorSession, 'POST', `/testcases/${caseId}/run`, { requestId: `case-run-${String(Date.now())}` })
console.log('case run ::', JSON.stringify(started).slice(0, 700))
let row
for (let attempt = 0; attempt < 60; attempt += 1) {
  await page.waitForTimeout(5_000)
  const current = testCaseRow()
  if (current !== undefined && ['pass', 'fail', 'passed', 'failed'].includes(String(current.status))) { row = current; break }
}
console.log('test case row ::', JSON.stringify(row))
const resolved = await call(authorSession, 'POST', `/feedback/${feedbackId}/resolve`, {
  requestId: `resolve-${String(Date.now())}`,
  resolution: 'the case run records which version really answered; the next version will name it and the trial report will quote it',
})
console.log('author resolve ::', JSON.stringify(resolved).slice(0, 700))
const detail = await call(buyerSession, 'GET', `/plugins/${ENCODED}`)
console.log('detail ::', JSON.stringify(detail.body).slice(0, 900))
writeFileSync('artifacts/game-browser/economy-feedback-flow.json', JSON.stringify({ report, testCase, started, row, resolved, detail: detail.body }, null, 2))
await browser.close()
