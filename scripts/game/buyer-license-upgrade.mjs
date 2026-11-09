/**
 * Upgrade one buyer licence to a specific version and read the licence list back. Same host
 * browser session as the buyer fixture, so the upgrade is the buyer's own action.
 *
 * 把买家的授权升级到指定版本并读回授权列表。复用买家 fixture 的宿主浏览器会话，升级就是买家自己的动作。
 *
 * Usage: node scripts/game/buyer-license-upgrade.mjs <version> [offer]
 */
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const version = process.argv[2] ?? ''
const offer = process.argv[3] ?? '@veren/game-demo-tool'
if (version === '') throw new Error('a version is required')
const API = 'http://127.0.0.1:3080/game/character/api'
const entry = readFileSync('deepseek/.dsh/stable-entry.txt', 'utf8').trim()
const fixture = JSON.parse(readFileSync('artifacts/game-browser/economy-buyer-fixture.json', 'utf8'))
const rawSession = fixture.lastBuyerSession ?? fixture.sessionId
const session = typeof rawSession === 'string' ? rawSession : rawSession.sessionId

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
})
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
const page = await context.newPage()
await page.goto(entry, { waitUntil: 'domcontentloaded', timeout: 90_000 })
await page.waitForTimeout(3_000)
const cookie = (await context.cookies()).map(item => `${item.name}=${item.value}`).join('; ')

async function call(method, path, body) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { 'content-type': 'application/json', cookie, 'x-game-session': session },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: response.status, body: JSON.parse(await response.text()) }
}

const before = await call('GET', '/licenses')
console.log('before ::', JSON.stringify((before.body?.data ?? []).map(item => item.version)))
const upgraded = await call('POST', `/plugins/${encodeURIComponent(offer)}/upgrade`, { requestId: `license-upgrade-${String(Date.now())}`, version })
console.log('upgrade ::', upgraded.status, JSON.stringify(upgraded.body).slice(0, 400))
const after = await call('GET', '/licenses')
console.log('after ::', JSON.stringify((after.body?.data ?? []).map(item => item.version)))
await browser.close()
