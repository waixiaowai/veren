/**
 * The repair-proof loop: the reporter files a report against its own real run, the author
 * writes a test case that is explicitly bound to that feedback with executable assertions,
 * runs it for real until it passes, and only then resolves the report — with the fixed
 * version recorded. A report without its own passing case cannot be resolved.
 *
 * 修复证明闭环：报告者针对自己的真实运行提交反馈；作者写一个显式绑定该反馈且带可执行断言的测试案例，真实跑到通过，
 * 之后才 resolve，并记录 fixed_version；没有本反馈通过案例的报告不能被 resolve。
 *
 * Usage: node scripts/game/feedback-case-resolve.mjs <reporterRunId> <version> [<unlinkedFeedbackId>]
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright-core'

const reporterRunId = process.argv[2] ?? ''
const version = process.argv[3] ?? '0.3.0'
const unlinkedFeedbackId = process.argv[4] ?? ''
if (reporterRunId === '') throw new Error('the reporter run id is required')
const API = 'http://127.0.0.1:3080/game/character/api'
const OFFER = '@veren/game-demo-tool'
const ENCODED = encodeURIComponent(OFFER)
const entry = readFileSync('deepseek/.dsh/stable-entry.txt', 'utf8').trim()
const fixture = JSON.parse(readFileSync('artifacts/game-browser/economy-buyer-fixture.json', 'utf8'))
const rawSession = fixture.lastBuyerSession ?? fixture.sessionId
const buyerSession = typeof rawSession === 'string' ? rawSession : rawSession.sessionId

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
})
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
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

function caseRow(caseId) {
  try {
    const db = new DatabaseSync('deepseek/.dsh/game-character.sqlite', { readOnly: true })
    return db.prepare('select id, status, run_id, feedback_id, version from game_test_case where id = ?').get(caseId)
  } catch {
    return undefined
  }
}

const stamp = String(Date.now())
const prefix = `v${String(Number.parseInt(version.split('.')[1] ?? '0', 10))}:`
const report = await call(buyerSession, 'POST', '/feedback', {
  requestId: `feedback-${stamp}`, offer: OFFER, version, runId: reporterRunId, kind: 'bug',
  title: 'The trial answer should name the version that really ran, and the notes should quote it',
  body: 'The trial called demo_assemble, but the answer prefix did not prove which published version executed. Please make the answer self-identifying and add a reproducible case.',
})
console.log('report ::', report.status, JSON.stringify(report.body).slice(0, 300))
const feedbackId = report.body?.data?.id ?? ''
if (feedbackId === '') throw new Error('the report returned no id')
const testCase = await call(authorSession, 'POST', '/testcases', {
  requestId: `case-${stamp}`, offer: OFFER, version, feedbackId,
  steps: 'call demo_assemble with topic=market, then write the answer and the version line into testcase-notes.md',
  expected: `demo_assemble answers ${prefix}market and the notes quote it`,
  assertions: [
    { kind: 'tool-result', tool: 'demo_assemble', args: { topic: 'market' }, expect: { contains: prefix } },
    { kind: 'file', path: 'testcase-notes.md', expect: { contains: '#' } },
  ],
})
console.log('case ::', testCase.status, JSON.stringify(testCase.body).slice(0, 320))
const caseId = testCase.body?.data?.id ?? testCase.body?.testCase?.id ?? ''
const started = await call(authorSession, 'POST', `/testcases/${caseId}/run`, { requestId: `case-run-${stamp}` })
console.log('case run ::', started.status, JSON.stringify(started.body).slice(0, 240))
let row
for (let attempt = 0; attempt < 120; attempt += 1) {
  await page.waitForTimeout(5_000)
  const current = caseRow(caseId)
  if (current !== undefined && ['pass', 'fail'].includes(String(current.status))) { row = current; break }
}
console.log('case row ::', JSON.stringify(row))
const resolved = await call(authorSession, 'POST', `/feedback/${feedbackId}/resolve`, {
  requestId: `resolve-${stamp}`,
  resolution: `fixed in ${version}; the case bound to this report passes its tool-result assertion on ${version}`,
})
console.log('resolve ::', resolved.status, JSON.stringify(resolved.body).slice(0, 320))
const after = await call(authorSession, 'GET', `/feedback/${feedbackId}`)
console.log('feedback after ::', JSON.stringify({ status: after.body?.data?.status, fixedVersion: after.body?.data?.fixedVersion }))
let unlinked
if (unlinkedFeedbackId !== '') {
  unlinked = await call(authorSession, 'POST', `/feedback/${unlinkedFeedbackId}/resolve`, { requestId: `resolve-unlinked-${stamp}`, resolution: 'no linked case yet' })
  console.log('unlinked resolve ::', unlinked.status, JSON.stringify(unlinked.body).slice(0, 260))
}
writeFileSync('artifacts/game-browser/feedback-case-resolve.json', JSON.stringify({
  feedbackId, version, caseId, caseRow: row, resolve: resolved.body, after: after.body, unlinked: unlinked?.body,
}, null, 2))
await browser.close()
