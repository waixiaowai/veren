/**
 * Author-side acceptance for the plugin economy: from the real panel session, claim the
 * installed demo plugin, have the operator verify the claim, publish the offer with a real
 * price and trial policy, and read the public store back. Every write uses the same host
 * browser session the panel uses, so the author identity is the host identity.
 *
 * 插件经济的作者侧验收：从真实面板会话声明已安装 demo 插件的作者身份、由 operator 认证、带真实价格与试用政策
 * 公开商品，再读回公开商店。所有写操作都使用面板同一宿主浏览器会话，作者身份就是宿主身份。
 *
 * Usage: node scripts/game/plugin-author-flow.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const entry = readFileSync('deepseek/.dsh/stable-entry.txt', 'utf8').trim()
const outDir = 'artifacts/game-browser'
mkdirSync(outDir, { recursive: true })
const OPERATOR = 'local-operator-2026'
const PACKAGE = '@veren/game-demo-tool'
const ENCODED = encodeURIComponent(PACKAGE)
const API = 'http://127.0.0.1:3080/game/character/api'

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
})
const context = await browser.newContext({ viewport: { width: 1480, height: 1200 } })
const page = await context.newPage()
let session = ''
page.on('request', request => {
  if (session === '' && request.url().includes('/game/character/api/')) session = request.headers()['x-game-session'] ?? ''
})
await page.goto(entry, { waitUntil: 'domcontentloaded', timeout: 90_000 })
await page.waitForSelector('style[data-game-panel]', { state: 'attached', timeout: 90_000 })
await page.evaluate(() => {
  const node = [...document.querySelectorAll('button, [role="button"], a')].find(candidate => /^(游戏|game)$/iu.test((candidate.textContent ?? '').trim()))
  node?.click()
})
await page.waitForSelector('.game-panel', { timeout: 30_000 })
await page.waitForTimeout(3_000)
if (session === '') throw new Error('the panel never named its host session')
const cookies = await context.cookies()
const cookie = cookies.map(item => `${item.name}=${item.value}`).join('; ')
const evidence = { session, steps: [] }
const note = (step, value) => { evidence.steps.push({ step, value }); console.log(step, '::', JSON.stringify(value).slice(0, 500)) }

async function call(method, path, body, operator = false) {
  const headers = { 'content-type': 'application/json', cookie, 'x-game-session': session }
  if (operator) headers['x-game-token'] = OPERATOR
  const response = await fetch(`${API}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  const text = await response.text()
  let parsed
  try { parsed = JSON.parse(text) } catch { parsed = text }
  return { status: response.status, body: parsed }
}

note('session', session)
const refreshed = await call('POST', '/plugins/refresh', { requestId: `refresh-${Date.now()}` }, true)
note('refresh', refreshed)
const drafts = await call('GET', '/plugins/drafts', undefined, true)
note('drafts before claim', drafts)
const before = drafts.body
const claim = await call('POST', `/plugins/${ENCODED}/claims`, {
  requestId: `claim-${Date.now()}`,
  evidence: 'the author developed @veren/game-demo-tool in this workspace, installed it into the stable profile and can point at its source, tool and version',
})
note('claim', claim)
if (claim.status !== 200) throw new Error(`claim failed: ${JSON.stringify(claim)}`)
const verify = await call('POST', `/plugins/${ENCODED}/claims/verify`, { requestId: `verify-${Date.now()}` }, true)
note('verify', verify)
const afterVerify = await call('GET', '/plugins/drafts', undefined, true)
note('drafts after verify', afterVerify)

const detail = await call('GET', `/plugins/${ENCODED}`)
note('public detail before publish', detail)

const version = '0.1.0'
const versionBody = {
  requestId: `version-${Date.now()}`, version,
  tools: [{ name: 'demo_assemble' }],
  skills: [{
    id: 'demo-assembly', name: 'Demo assembly', levelSteps: { 1: ['read', 'write'], 2: ['read', 'outline', 'write'], 3: ['read', 'outline', 'write', 'cite'] },
    budgetBp: 500, checks: ['content-non-empty'],
  }],
  permissions: { writesOutsideWorkspace: false, credentials: [], network: [], externalWrites: false, declared: true },
  compatibilityDsh: '>=0.2.1-rc.2 <0.3.0',
  knownIssues: ['the demonstration tool answers with a version prefix rather than real work output'],
  changes: 'the first published version of the demonstration plugin',
  issues: ['no known blocker at publication'],
  testEvidence: ['5 package tests: real tool registration, schema, v1 behaviour, metadata and unload cleanup'],
  tokenCost: 0,
  upgradeAdvice: 'same major versions are free within the published maintenance policy',
}
const publishedVersion = await call('POST', `/plugins/${ENCODED}/versions`, versionBody)
note('publish version', publishedVersion)
const publish = await call('POST', `/plugins/${ENCODED}/publish`, {
  requestId: `publish-${Date.now()}`, version,
  priceVc: 10, trialTokens: 20_000, trialMinutes: 5,
  upgradeNotes: 'same-major upgrades are free; a new major version is a new purchase',
})
note('publish offer', publish)
const store = await call('GET', '/plugins')
note('public store', store)
const publicDetail = await call('GET', `/plugins/${ENCODED}`)
note('public detail after publish', publicDetail)

await page.evaluate(() => {
  const node = [...document.querySelectorAll('.game-panel [role="tab"]')].find(candidate => (candidate.textContent ?? '').trim() === '商店')
  node?.click()
})
await page.waitForTimeout(2_500)
await page.screenshot({ path: `${outDir}/economy-01-store-public.png` })
evidence.storeText = await page.evaluate(() => (document.querySelector('.game-panel')?.textContent ?? '').replace(/\s+/gu, ' ').slice(0, 900))
writeFileSync(`${outDir}/economy-author.json`, JSON.stringify(evidence, null, 2))
console.log('store text ::', evidence.storeText.slice(0, 700))
await browser.close()
