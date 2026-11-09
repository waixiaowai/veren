/** Republish the offer policy as the verified author at the offer's current version. 以作者身份按当前版本重发政策。 */
import { readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const trialTokens = Number(process.argv[2] ?? '600000')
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

const detail = await (await fetch(`${API}/plugins/${ENCODED}`)).json()
const version = String(detail?.data?.currentVersion ?? '')
if (version === '') throw new Error('the offer has no current version')
const response = await fetch(`${API}/plugins/${ENCODED}/publish`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', cookie, 'x-game-session': session },
  body: JSON.stringify({
    requestId: `policy-${String(Date.now())}`, version, priceVc: 10, trialTokens, trialMinutes,
    upgradeNotes: 'same-major upgrades are free; a new major version is a new purchase',
  }),
})
const body = await response.json()
console.log('publish policy ::', response.status, JSON.stringify(body).slice(0, 400))
writeFileSync('artifacts/game-browser/economy-policy.json', JSON.stringify({ version, trialTokens, trialMinutes, status: response.status, body }, null, 2))
await browser.close()
