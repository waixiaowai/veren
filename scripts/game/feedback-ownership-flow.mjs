/**
 * Real-machine check of feedback ownership: a report must name the reporter's own run of the
 * same plugin version, private reports are readable only by reporter/author/operator, and the
 * public view never leaks the run id. The script also proves the owner-only refusals.
 *
 * 反馈归属真机检查：反馈必须绑定报告者自己的同版本运行；私有反馈只有报告者/作者/operator 可读；公开视图不泄漏
 * run id。脚本同时验证仅所有者可写的拒绝路径。
 *
 * Usage: node scripts/game/feedback-ownership-flow.mjs <ownRunId> <ownVersion>
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const ownRunId = process.argv[2] ?? ''
const ownVersion = process.argv[3] ?? '0.2.0'
if (ownRunId === '') throw new Error('the reporter own run id is required')
const API = 'http://127.0.0.1:3080/game/character/api'
const OPERATOR = 'local-operator-2026'
const OFFER = '@veren/game-demo-tool'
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

async function call(session, method, path, body, operator = false) {
  const headers = { 'content-type': 'application/json', cookie, 'x-game-session': session }
  if (operator) headers['x-game-token'] = OPERATOR
  const response = await fetch(`${API}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  return { status: response.status, body: JSON.parse(await response.text()) }
}

const reportOf = (suffix, runId, version) => call(buyerSession, 'POST', '/feedback', {
  requestId: `own-feedback-${suffix}-${String(Date.now())}`, offer: OFFER, version, runId, kind: 'bug',
  title: `Ownership probe ${suffix}`, body: 'The trial answer did not name the version that really ran in the notes line.',
})
const own = await call(buyerSession, 'POST', '/feedback', {
  requestId: `own-feedback-${String(Date.now())}`, offer: OFFER, version: ownVersion, runId: ownRunId, kind: 'idea',
  title: 'The trial notes should quote the version line verbatim',
  body: 'The trial notes name the version, and the report quotes the exact line so the author can reproduce it.',
})
console.log('own report ::', own.status, JSON.stringify(own.body).slice(0, 420))
const feedbackId = own.body?.data?.id ?? ''
const generatedRun = `run_forged_${String(Date.now())}`
const unknown = await reportOf('unknown', generatedRun, ownVersion)
console.log('unknown run ::', unknown.status, unknown.body?.code)
const wrongVersion = await reportOf('wrong-version', ownRunId, '9.9.9')
console.log('wrong version ::', wrongVersion.status, wrongVersion.body?.code)
const foreignRun = process.argv[4] ?? ''
if (foreignRun !== '') {
  const foreign = await reportOf('foreign', foreignRun, '0.3.0')
  console.log('foreign run ::', foreign.status, foreign.body?.code)
}
const privateAsBuyer = await call(buyerSession, 'GET', `/feedback/${feedbackId}`)
const privateAsAuthor = await call(authorSession, 'GET', `/feedback/${feedbackId}`)
const privateAsOperator = await call(buyerSession, 'GET', `/feedback/${feedbackId}`, undefined, true)
console.log('private reads ::', JSON.stringify({ buyer: privateAsBuyer.status, author: privateAsAuthor.status, operator: privateAsOperator.status }))
const shared = await call(buyerSession, 'POST', `/feedback/${feedbackId}/share`, { requestId: `share-${String(Date.now())}` })
const sharedAgain = await call(buyerSession, 'POST', `/feedback/${feedbackId}/share`, { requestId: `share-${String(Date.now())}` })
console.log('share ::', shared.status, sharedAgain.status, JSON.stringify(shared.body).slice(0, 220))
const publicList = await call(buyerSession, 'GET', `/feedback?offer=${encodeURIComponent(OFFER)}`)
const publicRow = (publicList.body?.data ?? []).find(item => item.id === feedbackId)
console.log('public list ::', publicList.status, JSON.stringify(publicRow))
const evidence = {
  feedbackId, ownReport: own.body, refusals: { unknown: unknown.body, wrongVersion: wrongVersion.body, foreignRun: foreignRun === '' ? undefined : process.argv[4] },
  privateReads: { buyer: privateAsBuyer.status, author: privateAsAuthor.status, operator: privateAsOperator.status },
  share: { first: shared.status, second: sharedAgain.status, row: shared.body }, publicRow,
}
writeFileSync('artifacts/game-browser/feedback-ownership.json', JSON.stringify(evidence, null, 2))
await browser.close()
