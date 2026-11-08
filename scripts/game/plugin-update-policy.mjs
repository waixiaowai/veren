/**
 * Republish the offer policy as the verified author: the trial budget must be large enough
 * for one real agent session, and only the author may change it. Same host browser session
 * as the panel, so the author identity is the host identity.
 *
 * 以已认证作者身份重新发布商品政策：试用预算必须够跑一次真实 agent 会话，且只有作者能改。与面板同一宿主浏览器
 * 会话，作者身份就是宿主身份。
 *
 * Usage: node scripts/game/plugin-update-policy.mjs [trialTokens] [trialMinutes]
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const trialTokens = Number(process.argv[2] ?? '300000')
const trialMinutes = Number(process.argv[3] ?? '10')
const PACKAGE = '@veren/game-demo-tool'
const ENCODED = encodeURIComponent(PACKAGE)
const API = 'http://127.0.0.1:3080/game/character/api'
const entry = readFileSync('deepseek/.dsh/stable-entry.txt', 'utf8').trim()

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
})
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
const page = await context.newPage()
let session = ''
page.on('request', request => {
  const header = request.headers()['x-game-session']
  if (request.url().includes('/game/character/api/') && header !== undefined) session = header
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

const response = await fetch(`${API}/plugins/${ENCODED}/publish`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', cookie, 'x-game-session': session },
  body: JSON.stringify({
    requestId: `policy-${String(Date.now())}`,
    version: '0.1.0',
    priceVc: 10,
    trialTokens,
    trialMinutes,
    upgradeNotes: 'same-major upgrades are free; a new major version is a new purchase',
  }),
})
const body = await response.json()
console.log('publish policy ::', response.status, JSON.stringify(body).slice(0, 600))
const detail = await (await fetch(`${API}/plugins/${ENCODED}`)).json()
console.log('store detail ::', JSON.stringify(detail).slice(0, 500))
writeFileSync('artifacts/game-browser/economy-policy.json', JSON.stringify({ trialTokens, trialMinutes, status: response.status, body, detail }, null, 2))
await browser.close()
