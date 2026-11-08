/**
 * Final restart-and-idempotency acceptance for the plugin economy: after a real host
 * restart the store, licences, orders, feedback, trials and the run's plugin scope must
 * still agree, and repeating the same install/refresh/order must not create a second good,
 * licence, revenue or error.
 *
 * 插件经济的最终"重启+幂等"验收：真实宿主重启后商店、授权、订单、反馈、试用与运行的 pluginScope 必须一致；
 * 重复安装/刷新/下单不得生成第二份商品、授权、收入。
 *
 * Usage: node scripts/game/economy-final-acceptance.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright-core'

const PACKAGE = '@veren/game-demo-tool'
const ENCODED = encodeURIComponent(PACKAGE)
const API = 'http://127.0.0.1:3080/game/character/api'
const OPERATOR = 'local-operator-2026'
const entry = readFileSync('deepseek/.dsh/stable-entry.txt', 'utf8').trim()
const fixture = JSON.parse(readFileSync('artifacts/game-browser/economy-buyer-fixture.json', 'utf8'))
const rawSession = fixture.lastBuyerSession ?? fixture.sessionId
const buyerSession = typeof rawSession === 'string' ? rawSession : rawSession.sessionId

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
})
const context = await browser.newContext({ viewport: { width: 1480, height: 1200 } })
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

function scalar(query) {
  try {
    const db = new DatabaseSync('deepseek/.dsh/game-character.sqlite', { readOnly: true })
    return db.prepare(query).all()
  } catch {
    return []
  }
}

const store = await call(buyerSession, 'GET', '/plugins')
const detail = await call(buyerSession, 'GET', `/plugins/${ENCODED}`)
const licenses = await call(buyerSession, 'GET', '/licenses')
const orders = await call(buyerSession, 'GET', '/orders')
const workbench = await call(authorSession, 'GET', '/author/workbench')
const refreshOne = await call(authorSession, 'POST', '/plugins/refresh', { requestId: `final-refresh-a-${String(Date.now())}` }, true)
const refreshTwo = await call(authorSession, 'POST', '/plugins/refresh', { requestId: `final-refresh-b-${String(Date.now())}` }, true)

const offers = scalar("select name, status, current_version from game_plugin_offer").length
const licenseRows = scalar("select license_id, version from game_license order by version").length
const orderRows = scalar("select id, version, price_vc from game_order").length
const feedbackRows = scalar("select id, status, visibility from game_feedback").length
const trialRows = scalar("select id, status, version from game_trial order by rowid desc limit 3")

const replayRequestId = `replay-order-${String(Date.now())}`
const firstBuy = await call(buyerSession, 'POST', '/orders', { requestId: replayRequestId, offer: PACKAGE, version: '0.2.0' })
const replayBuy = await call(buyerSession, 'POST', '/orders', { requestId: replayRequestId, offer: PACKAGE, version: '0.2.0' })
const otherRequest = await call(buyerSession, 'POST', '/orders', { requestId: `other-order-${String(Date.now())}`, offer: PACKAGE, version: '0.2.0' })
const licensesAfter = await call(buyerSession, 'GET', '/licenses')
const orderRowsAfter = scalar("select count(*) as total from game_order")[0]

const result = {
  store: store.body, detail: detail.body, licenses: licenses.body, orders: orders.body, workbench: workbench.body,
  refreshOne: refreshOne.body, refreshTwo: refreshTwo.body,
  counts: { offers, licenseRows, orderRows, feedbackRows, trials: trialRows },
  idempotency: {
    firstBuy: firstBuy.body, replayBuy: replayBuy.body, otherRequest: otherRequest.body,
    licensesAfter: licensesAfter.body, orderTotalAfter: orderRowsAfter,
  },
}
console.log('store ::', JSON.stringify(store.body).slice(0, 400))
console.log('detail counts ::', JSON.stringify({
  currentVersion: detail.body?.data?.currentVersion,
  versionCount: detail.body?.data?.versionCount,
  feedbackCount: detail.body?.data?.feedbackCount,
  passingTests: detail.body?.data?.passingTests,
}))
console.log('licenses ::', JSON.stringify((licenses.body?.data ?? []).map(item => item.version)))
console.log('counts ::', JSON.stringify(result.counts))
console.log('refresh one/two ::', JSON.stringify({ one: refreshOne.body?.data, two: refreshTwo.body?.data }))
console.log('replay buy ::', firstBuy.status, replayBuy.status, JSON.stringify(replayBuy.body).slice(0, 300))
console.log('other request ::', otherRequest.status, JSON.stringify(otherRequest.body).slice(0, 300))
console.log('licenses after ::', JSON.stringify((licensesAfter.body?.data ?? []).map(item => item.version)))
console.log('workbench ::', JSON.stringify(workbench.body).slice(0, 600))
await page.evaluate(() => {
  const node = [...document.querySelectorAll('.game-panel [role="tab"]')].find(candidate => (candidate.textContent ?? '').trim() === '插件商店')
  node?.click()
})
await page.waitForTimeout(2_500)
await page.screenshot({ path: 'artifacts/game-browser/economy-final-store.png' })
writeFileSync('artifacts/game-browser/economy-final-acceptance.json', JSON.stringify(result, null, 2))
await browser.close()
