/**
 * The buyer upgrades the licence and proves the next run really uses the new version: the
 * upgrade keeps the old licence, a fresh trial assembles 0.2.0 and the notes quote the v2
 * answer that only the new build returns.
 *
 * 买家升级授权并证明下一次运行真的用新版本：升级保留旧授权，新试用装配 0.2.0，笔记里引用只有新构建才返回的 v2 结果。
 *
 * Usage: node scripts/game/buyer-upgrade-flow.mjs [version]
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright-core'

const version = process.argv[2] ?? '0.2.0'
const PACKAGE = '@veren/game-demo-tool'
const ENCODED = encodeURIComponent(PACKAGE)
const API = 'http://127.0.0.1:3080/game/character/api'
const entry = readFileSync('deepseek/.dsh/stable-entry.txt', 'utf8').trim()
const fixture = JSON.parse(readFileSync('artifacts/game-browser/economy-buyer-fixture.json', 'utf8'))
const rawSession = fixture.lastBuyerSession ?? fixture.sessionId
const session = typeof rawSession === 'string' ? rawSession : rawSession.sessionId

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

function latestTrial() {
  try {
    const db = new DatabaseSync('deepseek/.dsh/game-character.sqlite', { readOnly: true })
    return db.prepare('select id, status, run_id, offer_name, version, tokens, duration_ms from game_trial order by rowid desc limit 1').get()
  } catch {
    return undefined
  }
}

function runFacts(runId) {
  try {
    const db = new DatabaseSync('deepseek/.dsh/game-kernel.sqlite', { readOnly: true })
    const run = db.prepare('select id, state, attempt, evidence_json, last_error from game_runs where id = ?').get(runId)
    const scope = db.prepare("select payload from game_run_events where run_id = ? and kind = 'run.pluginScope'").get(runId)
    return { run, scope: scope === undefined ? undefined : JSON.parse(String(scope.payload)) }
  } catch {
    return {}
  }
}

const before = await call('GET', '/licenses')
console.log('licenses before ::', JSON.stringify(before.body).slice(0, 400))
const upgrade = await call('POST', `/plugins/${ENCODED}/upgrade`, { requestId: `upgrade-${String(Date.now())}`, version })
console.log('upgrade ::', JSON.stringify(upgrade).slice(0, 600))
const after = await call('GET', '/licenses')
const versions = (after.body?.data ?? []).map(item => item.version)
console.log('licence versions after ::', JSON.stringify(versions))

const started = await call('POST', `/plugins/${ENCODED}/trials`, { requestId: `trial-upgrade-${String(Date.now())}` })
console.log('trial start ::', JSON.stringify(started).slice(0, 500))
let trial
for (let attempt = 0; attempt < 90; attempt += 1) {
  await page.waitForTimeout(5_000)
  const row = latestTrial()
  if (row !== undefined && ['pass', 'fail', 'passed', 'failed'].includes(String(row.status))) { trial = row; break }
}
console.log('trial row ::', JSON.stringify(trial))
const facts = trial === undefined ? {} : runFacts(trial.run_id)
console.log('run facts ::', JSON.stringify(facts).slice(0, 900))
const notesPath = `deepseek/deepseek-harness/trials/agent_bb014800-c9d5-445c-b6a2-dbcbb91022cc/${trial?.id ?? ''}/trial-notes.md`
let notes = ''
try { notes = readFileSync(notesPath, 'utf8') } catch { notes = '(notes file not read)' }
const mentionsV2 = notes.includes('v2:')
console.log('notes v2 evidence ::', mentionsV2, notes.slice(0, 400))
writeFileSync('artifacts/game-browser/economy-upgrade.json', JSON.stringify({ versions, upgrade, trial, facts, mentionsV2 }, null, 2))
await browser.close()
