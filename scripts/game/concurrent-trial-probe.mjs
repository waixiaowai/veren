/**
 * Probe two near-simultaneous trials and print both HTTP bodies, so a concurrent failure is
 * reported verbatim instead of hidden behind a long poll.
 *
 * 近同时发起两个试用并打印两端 HTTP 响应，使并发失败原因原样可见，而不是被长轮询掩盖。
 *
 * Usage: node scripts/game/concurrent-trial-probe.mjs [versionA] [versionB]
 */
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright-core'

const versionA = process.argv[2] ?? '0.3.0'
const versionB = process.argv[3] ?? '0.4.0'
const API = 'http://127.0.0.1:3080/game/character/api'
const OFFER = '@veren/game-demo-tool'
const ENCODED = encodeURIComponent(OFFER)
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

async function start(version, label) {
  const response = await fetch(`${API}/plugins/${ENCODED}/trials`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie, 'x-game-session': session },
    body: JSON.stringify({ requestId: `probe-${label}-${String(Date.now())}`, version }),
  })
  const text = await response.text()
  console.log(label, version, '::', response.status, text.slice(0, 600))
  return { label, version, status: response.status, body: JSON.parse(text) }
}

const results = await Promise.all([start(versionA, 'probe-a'), start(versionB, 'probe-b')])
await page.waitForTimeout(10_000)
const db = new DatabaseSync('deepseek/.dsh/game-character.sqlite', { readOnly: true })
for (const result of results) {
  const trial = result.body?.data?.trial
  if (trial === undefined) continue
  const row = db.prepare('select id, status, run_id, version, workspace from game_trial where id = ?').get(trial.id)
  console.log('row ::', JSON.stringify(row))
}
await browser.close()
