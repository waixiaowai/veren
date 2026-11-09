/**
 * The buyer runs a restricted trial of a version it purchased (old) or the current version,
 * proving the licence keeps old versions runnable after the host upgraded; an unowned version
 * is refused with a structured 422.
 *
 * 买家对已购旧版本或当前版本跑受限试用，证明宿主升级后旧授权仍可运行；未拥有版本返回结构化 422。
 *
 * Usage: node scripts/game/buyer-pinned-trial.mjs <version> [--expect-prefix v3:] [--notes-tag old]
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright-core'

const args = process.argv.slice(2)
const version = args[0] ?? ''
if (version === '') throw new Error('a version is required')
const optionOf = (name, fallback) => {
  const index = args.indexOf(`--${name}`)
  return index === -1 ? fallback : args[index + 1]
}
const expectPrefix = optionOf('expect-prefix', '')
const tag = optionOf('notes-tag', version.replaceAll('.', '-'))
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

async function call(method, path, body) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { 'content-type': 'application/json', cookie, 'x-game-session': session },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: response.status, body: JSON.parse(await response.text()) }
}

function trialRow(trialId) {
  try {
    const db = new DatabaseSync('deepseek/.dsh/game-character.sqlite', { readOnly: true })
    return db.prepare('select id, status, run_id, offer_name, version, tokens, duration_ms from game_trial where id = ?').get(trialId)
  } catch {
    return undefined
  }
}

const started = await call('POST', `/plugins/${ENCODED}/trials`, { requestId: `trial-pinned-${version}-${String(Date.now())}`, version })
console.log('start trial ::', started.status, JSON.stringify(started.body).slice(0, 420))
const trial = started.body?.data?.trial ?? {}
let row
for (let attempt = 0; attempt < 120; attempt += 1) {
  await page.waitForTimeout(5_000)
  const current = trialRow(trial.id)
  if (current !== undefined && ['pass', 'fail', 'failed', 'passed'].includes(String(current.status))) { row = current; break }
}
console.log('trial row ::', JSON.stringify(row))
const notesPath = `deepseek/deepseek-harness/trials/${trial.personId ?? ''}/${trial.id ?? ''}/trial-notes.md`
let notes = ''
try { notes = readFileSync(notesPath, 'utf8') } catch { notes = '' }
const prefixSeen = expectPrefix === '' ? undefined : notes.includes(expectPrefix)
console.log('notes prefix', expectPrefix, '::', prefixSeen, notes.slice(0, 240).replaceAll('\n', ' '))
writeFileSync(`artifacts/game-browser/buyer-pinned-trial-${tag}.json`, JSON.stringify({
  version, trial: started.body, row, notesPrefix: expectPrefix, prefixSeen, notes: notes.slice(0, 1500),
}, null, 2))
await browser.close()
