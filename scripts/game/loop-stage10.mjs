/**
 * The player loop, stage ten: restart the host and read the same character back from
 * the panel. The point is that nothing is lost: the character, its works, its studio,
 * its contracts and its plan still show after a real process restart.
 *
 * 玩家闭环第十段：重启宿主后从面板读回同一个角色。重点是没有任何东西丢失：角色、作品、工作室、合同与计划在
 * 真实进程重启后仍然可见。
 *
 * Usage: node scripts/game/loop-stage10.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const entry = readFileSync('deepseek/.dsh/stable-entry.txt', 'utf8').trim()
const outDir = 'artifacts/game-browser'
mkdirSync(outDir, { recursive: true })
const evidence = { steps: [] }
const note = (step, detail) => { evidence.steps.push({ step, detail: String(detail).slice(0, 700) }) }

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
})
const page = await (await browser.newContext({ viewport: { width: 1480, height: 1300 } })).newPage()
const consoleErrors = []
page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 180)) })
const panelText = async () => await page.evaluate(() => (document.querySelector('.game-panel')?.textContent ?? '').replace(/\s+/gu, ' ').trim())

async function openTab(label) {
  const clicked = await page.evaluate(wanted => {
    const node = [...document.querySelectorAll('.game-panel [role="tab"]')].find(candidate => (candidate.textContent ?? '').trim() === wanted)
    if (node === undefined) return false
    node.click()
    return true
  }, label)
  await page.waitForTimeout(1_300)
  return clicked
}

await page.goto(entry, { waitUntil: 'domcontentloaded', timeout: 90_000 })
await page.waitForSelector('style[data-game-panel]', { state: 'attached', timeout: 90_000 })
const sessionId = await page.evaluate(() => {
  const nodes = [...document.querySelectorAll('button, [role="button"], a')]
  const target = nodes.find(node => /^(游戏|game)$/iu.test((node.textContent ?? '').trim()))
  target?.click()
  return ''
})
await page.waitForSelector('.game-panel', { timeout: 30_000 })
await page.waitForTimeout(2_500)
await page.screenshot({ path: `${outDir}/loop10-01-character-after-restart.png` })
note('character after restart', (await panelText()).slice(0, 700))
await openTab('委托')
note('quests after restart', (await panelText()).slice(0, 500))
await openTab('指标')
note('metrics after restart', (await panelText()).slice(0, 400))
await openTab('工作室')
const loaded = await page.evaluate(() => {
  const select = document.querySelector('.game-panel select')
  const option = [...(select?.querySelectorAll('option') ?? [])].find(node => (node.textContent ?? '').includes('Loop Studio'))
  if (select !== undefined && option !== undefined) { select.value = option.value; select.dispatchEvent(new Event('change', { bubbles: true })) }
  return option !== undefined
})
await page.evaluate(() => {
  const node = [...document.querySelectorAll('.game-panel button')].find(candidate => (candidate.textContent ?? '').trim() === '加载工作室')
  node?.click()
})
await page.waitForTimeout(2_500)
await page.screenshot({ path: `${outDir}/loop10-02-studio-after-restart.png` })
note('studio after restart', (await panelText()).slice(0, 900))
await openTab('计划')
note('plan after restart', (await panelText()).slice(0, 500))
note('session gesture', sessionId)

evidence.consoleErrors = consoleErrors
writeFileSync(`${outDir}/loop-stage10.json`, JSON.stringify(evidence, null, 2))
console.log(JSON.stringify(evidence, null, 1).slice(0, 4200))
await browser.close()
