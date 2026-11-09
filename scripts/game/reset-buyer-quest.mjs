/** Cancel any stale taken state for the buyer quest, then start one real work run. 清理买家的旧委托占用后启动真实工作运行。 */
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const questId = process.argv[2] ?? 'quest-artisan-order'
const CHARACTER = 'http://127.0.0.1:3080/game/character/api'
const entry = readFileSync('deepseek/.dsh/stable-entry.txt', 'utf8').trim()
const fixture = JSON.parse(readFileSync('artifacts/game-browser/economy-buyer-fixture.json', 'utf8'))
const rawSession = fixture.lastBuyerSession ?? fixture.sessionId
const session = typeof rawSession === 'string' ? rawSession : rawSession.sessionId
const personId = fixture.buyer?.personId ?? fixture.buyer?.id ?? 'agent_bb014800-c9d5-445c-b6a2-dbcbb91022cc'

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
})
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
const page = await context.newPage()
await page.goto(entry, { waitUntil: 'domcontentloaded', timeout: 90_000 })
await page.waitForTimeout(3_000)
const cookie = (await context.cookies()).map(item => `${item.name}=${item.value}`).join('; ')
const response = await fetch(`${CHARACTER}/characters/${encodeURIComponent(personId)}/quests/${questId}/cancel`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', cookie, 'x-game-session': session },
  body: JSON.stringify({ reason: 'prepare a fresh licensed run for the acceptance' }),
})
console.log('cancel ::', response.status, (await response.text()).slice(0, 300))
await browser.close()
