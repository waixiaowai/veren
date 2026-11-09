/**
 * Prove a purchased old version still runs after the host upgraded: the buyer starts one
 * real work run while the highest licence it owns is an older version, and the kernel facts
 * must record that snapshot version (not the host's current one).
 *
 * 证明宿主升级后已购旧版本仍可运行：买家在最高授权仍是旧版本时启动一次真实工作运行，内核事实必须记录该快照版本
 * （而不是宿主当前版本）。
 *
 * Usage: node scripts/game/buyer-old-license-run.mjs [--quest quest-artisan-order] [--expect 0.3.0]
 */
import { resolve } from 'node:path'
import { readFileSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright-core'

const args = process.argv.slice(2)
const optionOf = (name, fallback) => {
  const index = args.indexOf(`--${name}`)
  return index === -1 ? fallback : args[index + 1]
}
const questId = optionOf('quest', 'quest-artisan-order')
const expected = optionOf('expect', '')
const CHARACTER = 'http://127.0.0.1:3080/game/character/api'
const RUNNER = 'http://127.0.0.1:3080/game/api'
const OPERATOR = 'local-operator-2026'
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

async function character(method, path, body) {
  const response = await fetch(`${CHARACTER}${path}`, {
    method,
    headers: { 'content-type': 'application/json', cookie, 'x-game-session': session },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: response.status, body: JSON.parse(await response.text()) }
}

async function operator(method, path, body) {
  const response = await fetch(`${RUNNER}${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-game-token': OPERATOR },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: response.status, body: JSON.parse(await response.text()) }
}

function kernelQueries(runId) {
  const kernel = new DatabaseSync('deepseek/.dsh/game-kernel.sqlite', { readOnly: true })
  const run = kernel.prepare('select id, state, attempt, evidence_json, last_error from game_runs where id = ?').get(runId)
  const facts = kernel.prepare('select kind, payload from game_run_events where run_id = ? order by create_time').all(runId)
  const pick = kind => facts.find(item => item.kind === kind)
  return { run, facts: facts.map(item => item.kind), snapshot: pick('run.pluginSnapshot'), scope: pick('run.pluginScope'), pluginFacts: pick('run.pluginFacts') }
}

const rested = await character('POST', `/characters/${encodeURIComponent(fixture.buyer.personId ?? '')}/rest`, { hours: 3 })
console.log('rest ::', rested.status, JSON.stringify(rested.body).slice(0, 200))
await page.waitForTimeout(500)
const started = await fetch(`${RUNNER}/quests/${questId}/run`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', cookie, 'x-game-session': session },
  body: JSON.stringify({ workspace: resolve(process.cwd(), 'works', `old-license-${String(Date.now())}`) }),
})
const startBody = JSON.parse(await started.text())
console.log('start work ::', started.status, JSON.stringify(startBody).slice(0, 400))
const runId = startBody?.data?.runId ?? startBody?.data?.run?.id ?? ''
if (runId === '') throw new Error('the work run returned no run id')
let final
for (let attempt = 0; attempt < 120; attempt += 1) {
  await page.waitForTimeout(5_000)
  const queried = kernelQueries(runId)
  if (['completed', 'failed', 'stopped'].includes(String(queried.run?.state))) { final = queried; break }
}
console.log('run ::', JSON.stringify(final?.run))
const snapshot = final?.snapshot === undefined ? undefined : JSON.parse(String(final.snapshot.payload))
const scope = final?.scope === undefined ? undefined : JSON.parse(String(final.scope.payload))
console.log('snapshot ::', JSON.stringify(snapshot))
console.log('scope installed ::', JSON.stringify(scope?.installed))
console.log('expected version ::', expected, 'actual ::', snapshot?.version)
const evidence = {
  questId, runId, expectedVersion: expected, run: final?.run, pluginSnapshot: snapshot,
  pluginScopeInstalled: scope?.installed, facts: final?.facts,
  matchesExpected: expected === '' ? undefined : snapshot?.version === expected,
}
writeFileSync(`artifacts/game-browser/old-license-run-${expected === '' ? 'auto' : expected}.json`, JSON.stringify(evidence, null, 2))
console.log('matchesExpected ::', evidence.matchesExpected)
await browser.close()
if (final?.run?.state !== 'completed' || evidence.matchesExpected === false) process.exitCode = 1
