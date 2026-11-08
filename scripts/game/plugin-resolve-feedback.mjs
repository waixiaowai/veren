/**
 * Close the feedback loop in the real store: the buyer files a public report about the
 * real trial run, the author resolves it (a passing test case for that offer version now
 * exists), and the store reads both states back.
 *
 * 在真实商店里闭环反馈：买家对真实试用运行提交公开反馈，作者 resolve（该 offer+version 已有通过案例），商店读回
 * 两端状态。
 *
 * Usage: node scripts/game/plugin-resolve-feedback.mjs <trialRunId>
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const runId = process.argv[2] ?? ''
if (runId === '') throw new Error('the trial run id is required')
const PACKAGE = '@veren/game-demo-tool'
const ENCODED = encodeURIComponent(PACKAGE)
const API = 'http://127.0.0.1:3080/game/character/api'
const entry = readFileSync('deepseek/.dsh/stable-entry.txt', 'utf8').trim()
const fixture = JSON.parse(readFileSync('artifacts/game-browser/economy-buyer-fixture.json', 'utf8'))
const rawSession = fixture.lastBuyerSession ?? fixture.sessionId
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

const report = await call(buyerSession, 'POST', '/feedback', {
  requestId: `feedback-${String(Date.now())}`,
  offer: PACKAGE, version: '0.1.0', runId, kind: 'idea',
  title: 'The trial answer names the old version; after an upgrade I want the next answer to name the new one',
  body: 'The trial called demo_assemble and got v1:market. The author should ship a version whose answer names the version that really ran, and I want to upgrade without losing my licence.',
  public: true,
})
console.log('buyer feedback ::', JSON.stringify(report).slice(0, 700))
const feedbackId = report.body?.data?.id ?? report.body?.data?.feedback?.id ?? ''
const resolved = await call(authorSession, 'POST', `/feedback/${feedbackId}/resolve`, {
  requestId: `resolve-${String(Date.now())}`,
  resolution: 'the passing test case for 0.1.0 records which version really answered; the next version will name it and this report closes on that evidence',
})
console.log('author resolve ::', JSON.stringify(resolved).slice(0, 700))
const detail = await call(buyerSession, 'GET', `/plugins/${ENCODED}`)
console.log('detail ::', JSON.stringify(detail.body).slice(0, 900))
writeFileSync('artifacts/game-browser/economy-feedback-close.json', JSON.stringify({ report, resolved, detail: detail.body }, null, 2))
await browser.close()
