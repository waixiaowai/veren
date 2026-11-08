/**
 * Publish the next version of the demo plugin as its verified author: same host browser
 * session as the panel, an explicit version row with problems, changes, evidence,
 * compatibility and cost notes, so the store gains a traceable upgrade rather than a
 * silent replacement.
 *
 * 以已认证作者身份发布 demo 插件的下一个版本：与面板同一宿主浏览器会话，写入带问题、修改、测试证据、兼容性与
 * 成本变化的版本行，让商店得到可追溯的升级而不是静默替换。
 *
 * Usage: node scripts/game/plugin-publish-version.mjs <version>
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

const version = process.argv[2] ?? ''
if (version === '') throw new Error('a version is required, for example 0.2.0')
const PACKAGE = '@veren/game-demo-tool'
const ENCODED = encodeURIComponent(PACKAGE)
const API = 'http://127.0.0.1:3080/game/character/api'
const entry = readFileSync('deepseek/.dsh/stable-entry.txt', 'utf8').trim()
mkdirSync('artifacts/game-browser', { recursive: true })

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
})
const context = await browser.newContext({ viewport: { width: 1440, height: 1100 } })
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

async function call(method, path, body) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { 'content-type': 'application/json', cookie, 'x-game-session': session },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: response.status, body: JSON.parse(await response.text()) }
}

const result = await call('POST', `/plugins/${ENCODED}/versions`, {
  requestId: `version-${version}-${String(Date.now())}`,
  version,
  tools: [{ name: 'demo_assemble' }],
  skills: [{
    id: 'demo-assembly', name: 'Demo assembly', levelSteps: { 1: ['read', 'write'], 2: ['read', 'outline', 'write'], 3: ['read', 'outline', 'write', 'cite'] },
    budgetBp: 500, checks: ['content-non-empty'],
  }],
  permissions: { writesOutsideWorkspace: false, credentials: [], network: [], externalWrites: false, declared: true },
  compatibilityDsh: '>=0.2.1-rc.2 <0.3.0',
  knownIssues: ['the demonstration tool answers with a version prefix rather than real work output'],
  changes: 'answers now name the running major version (v2) instead of v1; the tool schema and permissions are unchanged',
  issues: ['buyer feedback: the trial could not tell which version ran', 'test case: assemble a topic and read the version prefix'],
  testEvidence: ['package tests: real registration, schema, v1/v2 behaviour, metadata and unload cleanup', 'trial run under 0.1.0 recorded a version-blind answer'],
  tokenCost: 0,
  upgradeAdvice: 'free within the same major version; upgrade whenever you need the version-aware answer',
})
console.log('publish version', version, '::', JSON.stringify(result).slice(0, 700))
const detail = await call('GET', `/plugins/${ENCODED}`)
console.log('detail ::', JSON.stringify(detail).slice(0, 900))
writeFileSync('artifacts/game-browser/economy-publish-version.json', JSON.stringify({ version, result, detail }, null, 2))
await browser.close()
