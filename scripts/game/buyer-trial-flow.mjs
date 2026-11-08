/**
 * Buyer-side trial acceptance against the real host: the buyer session starts a bounded
 * trial of the published plugin, the runner really assembles it, and the store reads the
 * trial back. Facts are read from the game API, progress is polled from the kernel file.
 *
 * 买家侧试用验收：买家会话对已公开插件发起受限试用，runner 真实装配它，商店读回试用。事实来自游戏 API，进度从
 * 内核文件轮询。
 *
 * Usage: node scripts/game/buyer-trial-flow.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright-core'

const PACKAGE = '@veren/game-demo-tool'
const ENCODED = encodeURIComponent(PACKAGE)
const API = 'http://127.0.0.1:3080/game/character/api'
const evidencePath = 'artifacts/game-browser/economy-buyer-trial.json'
const entry = readFileSync('deepseek/.dsh/stable-entry.txt', 'utf8').trim()
const previous = JSON.parse(readFileSync('artifacts/game-browser/economy-buyer-acceptance.json', 'utf8'))
const fixture = JSON.parse(readFileSync('artifacts/game-browser/economy-buyer-fixture.json', 'utf8'))
const rawSession = fixture.lastBuyerSession ?? fixture.sessionId
const session = typeof rawSession === 'string' ? rawSession : rawSession.sessionId ?? previous.sessionId
mkdirSync('artifacts/game-browser', { recursive: true })

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
})
const context = await browser.newContext({ viewport: { width: 1440, height: 1100 } })
const page = await context.newPage()
await page.goto(entry, { waitUntil: 'domcontentloaded', timeout: 90_000 })
await page.waitForTimeout(4_000)
const cookie = (await context.cookies()).map(item => `${item.name}=${item.value}`).join('; ')

async function call(method, path, body) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { 'content-type': 'application/json', cookie, 'x-game-session': session },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: response.status, body: JSON.parse(await response.text()) }
}

function trialRow() {
  try {
    const db = new DatabaseSync('deepseek/.dsh/game-character.sqlite', { readOnly: true })
    return db.prepare('select id, status, run_id, goal_id, tokens, duration_ms, offer_name, version from game_trial order by rowid desc limit 1').get()
  } catch {
    return undefined
  }
}

function newestRun() {
  try {
    const db = new DatabaseSync('deepseek/.dsh/game-kernel.sqlite', { readOnly: true })
    return db.prepare('select id, state, attempt, evidence_json, last_error from game_runs order by rowid desc limit 1').get()
  } catch {
    return undefined
  }
}

const store = await call('GET', `/plugins/${ENCODED}`)
console.log('offer ::', JSON.stringify(store).slice(0, 400))
const start = await call('POST', `/plugins/${ENCODED}/trials`, { requestId: `trial-${String(Date.now())}` })
console.log('start trial ::', JSON.stringify(start).slice(0, 700))
let trial
for (let attempt = 0; attempt < 48; attempt += 1) {
  await page.waitForTimeout(5_000)
  const row = trialRow()
  if (row !== undefined && !['running', 'pending'].includes(String(row.status))) { trial = row; break }
}
const run = newestRun()
const licenses = await call('GET', '/licenses')
const workbench = await call('GET', '/author/workbench')
const result = { startedAt: Date.now(), start, trial, run, licenses: licenses.body, workbench: workbench.status, detail: store.body }
console.log('trial row ::', JSON.stringify(trial))
console.log('newest run ::', JSON.stringify(run))
console.log('licenses ::', JSON.stringify(licenses.body).slice(0, 500))
writeFileSync(evidencePath, JSON.stringify(result, null, 2))
await browser.close()
