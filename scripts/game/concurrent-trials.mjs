/**
 * One person starts two trials at the same time: each must keep its own run, workspace and
 * pinned version, and both must reach their own terminal state. The seats are keyed by run,
 * not by person, so neither trial may overwrite the other's plan.
 *
 * 同一人同时启动两个试用：各自保有 run、工作区与固定版本，各自终局；席位按 run 而非人物，因此互不覆盖计划。
 *
 * Usage: node scripts/game/concurrent-trials.mjs [versionA] [versionB]
 */
import { readFileSync, writeFileSync } from 'node:fs'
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

async function start(version) {
  const response = await fetch(`${API}/plugins/${ENCODED}/trials`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie, 'x-game-session': session },
    body: JSON.stringify({ requestId: `concurrent-${version}-${String(Date.now())}`, version }),
  })
  return { status: response.status, body: JSON.parse(await response.text()) }
}

function trialRow(trialId) {
  try {
    const db = new DatabaseSync('deepseek/.dsh/game-character.sqlite', { readOnly: true })
    return db.prepare('select id, status, run_id, offer_name, version, workspace from game_trial where id = ?').get(trialId)
  } catch {
    return undefined
  }
}

const [first, second] = await Promise.all([start(versionA), start(versionB)])
console.log('started ::', first.status, second.status)
const trials = [first.body?.data?.trial, second.body?.data?.trial]
console.log('trials ::', JSON.stringify(trials.map(item => ({ id: item?.id, version: item?.version, run: item?.runId, workspace: item?.workspace }))))
let rows = []
for (let attempt = 0; attempt < 120; attempt += 1) {
  await page.waitForTimeout(5_000)
  rows = trials.map(item => trialRow(item?.id ?? '')).filter(Boolean)
  if (rows.length === 2 && rows.every(item => ['pass', 'fail', 'failed', 'passed'].includes(String(item.status)))) break
}
console.log('rows ::', JSON.stringify(rows))
const kernel = new DatabaseSync('deepseek/.dsh/game-kernel.sqlite', { readOnly: true })
const snapshots = trials.map(item => {
  const fact = kernel.prepare("select payload from game_run_events where run_id = ? and kind = 'run.pluginSnapshot'").get(item?.runId ?? '')
  const run = kernel.prepare('select state from game_runs where id = ?').get(item?.runId ?? '')
  return fact === undefined ? undefined : { trial: item?.id, run: item?.runId, state: run?.state, ...JSON.parse(String(fact.payload)) }
})
console.log('snapshots ::', JSON.stringify(snapshots))
writeFileSync('artifacts/game-browser/concurrent-trials.json', JSON.stringify({ started: [first.body, second.body], rows, snapshots }, null, 2))
await browser.close()
