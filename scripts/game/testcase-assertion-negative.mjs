/**
 * Negative proof for executable assertions: a case whose assertion disagrees with the real
 * tool answer fails with the observed value, and a case without machine-checkable assertions
 * stays in manual review — it cannot run and cannot prove a fix.
 *
 * 可执行断言的反证：断言与真实工具答案不一致的案例以真实观测值失败；没有可机检断言的案例停在人工复核，不能运行、不能
 * 作为修复证明。
 *
 * Usage: node scripts/game/testcase-assertion-negative.mjs <version>
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright-core'

const version = process.argv[2] ?? '0.4.0'
const API = 'http://127.0.0.1:3080/game/character/api'
const OFFER = '@veren/game-demo-tool'
const ENCODED = encodeURIComponent(OFFER)
const entry = readFileSync('deepseek/.dsh/stable-entry.txt', 'utf8').trim()

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
})
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
const page = await context.newPage()
let authorSession = ''
page.on('request', request => {
  const header = request.headers()['x-game-session']
  if (request.url().includes('/game/character/api/') && header !== undefined) authorSession = header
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
    headers: { 'content-type': 'application/json', cookie, 'x-game-session': authorSession },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: response.status, body: JSON.parse(await response.text()) }
}

function caseRow(caseId) {
  try {
    const db = new DatabaseSync('deepseek/.dsh/game-character.sqlite', { readOnly: true })
    return db.prepare('select id, status, manual, run_id, substr(actual,1,600) as actual from game_test_case where id = ?').get(caseId)
  } catch {
    return undefined
  }
}

const wrong = await call('POST', '/testcases', {
  requestId: `case-wrong-${randomUUID()}`, offer: OFFER, version,
  steps: 'call demo_assemble with topic=market and record the answer',
  expected: 'demo_assemble answers v9:market (deliberately wrong expectation)',
  assertions: [
    { kind: 'tool-result', tool: 'demo_assemble', args: { topic: 'market' }, expect: { contains: 'v9:' } },
    { kind: 'file', path: 'testcase-notes.md', expect: { contains: '#' } },
  ],
})
const wrongId = wrong.body?.data?.id ?? ''
const wrongRun = await call('POST', `/testcases/${wrongId}/run`, { requestId: `case-wrong-run-${randomUUID()}` })
let wrongRow
for (let attempt = 0; attempt < 120; attempt += 1) {
  await page.waitForTimeout(5_000)
  const current = caseRow(wrongId)
  if (current !== undefined && ['pass', 'fail'].includes(String(current.status))) { wrongRow = current; break }
}
console.log('wrong assertion ::', JSON.stringify(wrongRow))
const manual = await call('POST', '/testcases', {
  requestId: `case-manual-${randomUUID()}`, offer: OFFER, version,
  steps: 'manual review only', expected: 'a human should judge the visual layout',
})
const manualId = manual.body?.data?.id ?? ''
console.log('manual case ::', manual.status, JSON.stringify(manual.body?.data ?? manual.body).slice(0, 300))
const manualRun = await call('POST', `/testcases/${manualId}/run`, { requestId: `case-manual-run-${randomUUID()}` })
console.log('manual run ::', manualRun.status, JSON.stringify(manualRun.body).slice(0, 260))
writeFileSync('artifacts/game-browser/testcase-assertion-negative.json', JSON.stringify({
  version, wrongCase: wrong.body, wrongRun: wrongRun.body, wrongRow, manualCase: manual.body, manualRun: manualRun.body,
}, null, 2))
await browser.close()
