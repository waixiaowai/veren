/**
 * Final UI smoke for the plugin economy: the panel's store, author workbench, plan and
 * character tabs must render the new license-driven shapes, for both the author session and
 * the buyer session (which shows the current version and its two licences).
 *
 * 插件经济的最终 UI 冒烟：面板的商店、作者工作台、计划、角色页签必须渲染新的授权驱动形状；作者会话与买家会话
 * （显示当前版本与两条授权）都要验证。
 *
 * Usage: node scripts/game/economy-ui-smoke.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const entry = readFileSync('deepseek/.dsh/stable-entry.txt', 'utf8').trim()
const fixture = JSON.parse(readFileSync('artifacts/game-browser/economy-buyer-fixture.json', 'utf8'))
const rawSession = fixture.lastBuyerSession ?? fixture.sessionId
const buyerSession = typeof rawSession === 'string' ? rawSession : rawSession.sessionId
mkdirSync('artifacts/game-browser', { recursive: true })
const evidence = { steps: [] }

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
})

async function openPanel(sessionId, shotPrefix) {
  const context = await browser.newContext({ viewport: { width: 1480, height: 1200 } })
  const page = await context.newPage()
  const consoleErrors = []
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 160)) })
  await page.goto(entry, { waitUntil: 'domcontentloaded', timeout: 90_000 })
  await page.waitForTimeout(3_000)
  if (sessionId !== '') {
    await page.evaluate(id => localStorage.setItem('dsh.sessions.current', JSON.stringify({ sessionId: id })), sessionId)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForSelector('style[data-game-panel]', { state: 'attached', timeout: 90_000 })
    await page.waitForTimeout(3_000)
  }
  await page.evaluate(() => {
    const node = [...document.querySelectorAll('button, [role="button"], a')].find(candidate => /^(游戏|game)$/iu.test((candidate.textContent ?? '').trim()))
    node?.click()
  })
  await page.waitForSelector('.game-panel', { timeout: 60_000 })
  await page.waitForTimeout(3_000)
  const result = { shotPrefix, tabs: [], texts: {}, consoleErrors }
  result.tabs = await page.evaluate(() => [...document.querySelectorAll('.game-panel [role="tab"]')].map(node => (node.textContent ?? '').trim()))
  for (const tab of ['插件商店', '作者', '计划', '角色']) {
    const clicked = await page.evaluate(wanted => {
      const node = [...document.querySelectorAll('.game-panel [role="tab"]')].find(candidate => (candidate.textContent ?? '').trim() === wanted)
      if (node === undefined) return false
      node.click()
      return true
    }, tab)
    await page.waitForTimeout(2_200)
    if (clicked) {
      await page.screenshot({ path: `artifacts/game-browser/${shotPrefix}-${tab}.png` })
      result.texts[tab] = await page.evaluate(() => (document.querySelector('.game-panel')?.textContent ?? '').replace(/\s+/gu, ' ').slice(0, 1200))
    }
  }
  await context.close()
  return result
}

const author = await openPanel('', 'ui-smoke-author')
console.log('author tabs ::', JSON.stringify(author.tabs))
console.log('author store ::', author.texts['插件商店']?.slice(0, 600))
console.log('author plan ::', author.texts['计划']?.slice(0, 400))
console.log('author workbench ::', author.texts['作者']?.slice(0, 500))
const buyer = await openPanel(buyerSession, 'ui-smoke-buyer')
console.log('buyer store ::', buyer.texts['插件商店']?.slice(0, 700))
console.log('buyer character ::', buyer.texts['角色']?.slice(0, 400))
console.log('console errors ::', JSON.stringify({ author: author.consoleErrors, buyer: buyer.consoleErrors }))
writeFileSync('artifacts/game-browser/economy-ui-smoke.json', JSON.stringify({ author, buyer }, null, 2))
await browser.close()
