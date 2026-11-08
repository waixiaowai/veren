/**
 * Real player loop, stage one: create the character from the UI, run the entry quest
 * with a real Agent, and read the settlement facts back from the panel. Every step
 * is a click or a text read on the real panel; the script never calls the game API.
 *
 * 真实玩家闭环第一阶段：从 UI 创建角色、让真实 Agent 完成入门委托，再从面板读回结算事实。每一步都是真实面板上
 * 的点击或文本读取；脚本从不直接调用游戏 API。
 *
 * Usage: node scripts/game/loop-stage1.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const entry = readFileSync('deepseek/.dsh/stable-entry.txt', 'utf8').trim()
const outDir = 'artifacts/game-browser'
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
})
const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage()
const consoleErrors = []
const requests = []
page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 200)) })
page.on('pageerror', error => consoleErrors.push(`pageerror: ${error.message.slice(0, 200)}`))
page.on('request', request => {
  if (request.url().includes('/game/')) requests.push({ method: request.method(), path: request.url().replace(/^https?:\/\/[^/]+/u, '') })
})

/** Panel-wide text with collapsed whitespace. */
const panelText = async () => await page.evaluate(() => (document.querySelector('.game-panel')?.textContent ?? '').replace(/\s+/gu, ' ').trim())

/** Click one button inside the panel by its exact trimmed text. */
async function clickButton(text, scope = '.game-panel') {
  const clicked = await page.evaluate(({ wanted, selector }) => {
    const nodes = [...document.querySelectorAll(`${selector} button`)]
    const target = nodes.find(node => (node.textContent ?? '').replace(/\s+/gu, ' ').trim() === wanted && !node.disabled)
    if (target === undefined) return false
    target.click()
    return true
  }, { wanted: text, selector: scope })
  if (!clicked) throw new Error(`button "${text}" not clickable`)
  await page.waitForTimeout(1_200)
}

/** Click one tab by its label. */
async function openTab(label) {
  const clicked = await page.evaluate(wanted => {
    const node = [...document.querySelectorAll('.game-panel [role="tab"]')].find(candidate => (candidate.textContent ?? '').trim() === wanted)
    if (node === undefined) return false
    node.click()
    return true
  }, label)
  if (!clicked) throw new Error(`tab "${label}" missing`)
  await page.waitForTimeout(1_200)
}

await page.goto(entry, { waitUntil: 'domcontentloaded', timeout: 90_000 })
await page.waitForSelector('style[data-game-panel]', { state: 'attached', timeout: 90_000 })
await page.evaluate(() => {
  const node = [...document.querySelectorAll('button, [role="button"], a')].find(candidate => /^(游戏|game)$/iu.test((candidate.textContent ?? '').trim()))
  node?.click()
})
await page.waitForSelector('.game-panel', { timeout: 30_000 })
await page.waitForTimeout(2_000)
await page.screenshot({ path: `${outDir}/loop-01-empty.png` })

const beforeCreate = await panelText()
const hasCreate = await page.evaluate(() => [...document.querySelectorAll('.game-panel button')].some(node => !node.disabled && /^(创建角色|创建|Create)$/u.test((node.textContent ?? '').trim())))
const evidence = { beforeCreate: beforeCreate.slice(0, 400), hasCreate }
if (hasCreate) {
  await clickButton('创建角色').catch(async () => { await clickButton('创建') })
  await page.waitForTimeout(2_000)
}
await page.screenshot({ path: `${outDir}/loop-02-created.png` })
const afterCreate = await panelText()
evidence.afterCreate = afterCreate.slice(0, 400)

// Reload and read again: the one-time starter package must not be granted twice.
await page.reload({ waitUntil: 'domcontentloaded' })
await page.waitForSelector('style[data-game-panel]', { state: 'attached', timeout: 90_000 })
await page.evaluate(() => {
  const node = [...document.querySelectorAll('button, [role="button"], a')].find(candidate => /^(游戏|game)$/iu.test((candidate.textContent ?? '').trim()))
  node?.click()
})
await page.waitForSelector('.game-panel', { timeout: 30_000 })
await page.waitForTimeout(2_000)
const afterReload = await panelText()
evidence.afterReload = afterReload.slice(0, 400)
const walletOf = text => Number(/钱包\s*(\d+)\s*VC/u.exec(text)?.[1] ?? '-1')
evidence.walletAfterCreate = walletOf(afterCreate)
evidence.walletAfterReload = walletOf(afterReload)

// Take the entry quest for the default profession and let the real Agent work.
await openTab('委托')
await page.screenshot({ path: `${outDir}/loop-03-quests.png` })
const rows = await page.evaluate(() => [...document.querySelectorAll('.game-panel button')]
  .filter(node => (node.textContent ?? '').trim() === '接取并运行')
  .map(node => ({ text: node.closest('tr')?.textContent?.replace(/\s+/gu, ' ').trim().slice(0, 120) ?? '' })))
evidence.questRows = rows.length
const taken = await page.evaluate(() => {
  const row = [...document.querySelectorAll('.game-panel tr')].find(node => (node.textContent ?? '').includes('Work the first shift'))
  const button = row === undefined ? undefined : [...row.querySelectorAll('button')].find(node => (node.textContent ?? '').trim() === '接取并运行')
  if (button === undefined) return false
  button.click()
  return true
})
evidence.takenEntryQuest = taken
if (taken) {
  await page.screenshot({ path: `${outDir}/loop-04-dispatched.png` })
  // Wait for the real Agent to finish: the quest row becomes completed, or the plan tab gains a run.
  for (let attempt = 0; attempt < 60; attempt += 1) {
    await page.waitForTimeout(5_000)
    await openTab('委托')
    const text = await panelText()
    if (/Work the first shift[^]{0,120}(completed|已完成)/u.test(text) || /已投入工作|运行中/u.test(text)) {
      const settled = /completed|已完成/u.test(text)
      if (settled) break
    }
    await page.evaluate(() => {
      const node = [...document.querySelectorAll('.game-panel button')].find(candidate => (candidate.textContent ?? '').trim() === '刷新')
      node?.click()
    })
  }
}
await page.screenshot({ path: `${outDir}/loop-05-after-work.png` })

evidence.finalPanel = (await panelText()).slice(0, 500)
evidence.requests = requests
evidence.consoleErrors = consoleErrors
writeFileSync(`${outDir}/loop-stage1.json`, JSON.stringify(evidence, null, 2))
console.log(JSON.stringify(evidence, null, 1).slice(0, 2600))
await browser.close()
