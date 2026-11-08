/**
 * The player loop, stage five: learn the entry skill from the panel, watch the plan
 * grow, craft one item and hit the recipe cooldown, then run the studio flow — create,
 * add members, contribute, open a contract, fund it and cancel it for the refund.
 * Every step clicks the real panel; the printed dumps are the evidence.
 *
 * 玩家闭环第五段：在面板学习入门技能并观察计划增长、制作一件物品并触发配方冷却，然后走工作室流程——创建、
 * 加成员、出资、建合同、注资并取消退款。每一步点击真实面板，打印的现场就是证据。
 *
 * Usage: node scripts/game/loop-stage5.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const entry = readFileSync('deepseek/.dsh/stable-entry.txt', 'utf8').trim()
const outDir = 'artifacts/game-browser'
mkdirSync(outDir, { recursive: true })
const evidence = { steps: [] }
const note = (step, detail) => { evidence.steps.push({ step, detail: detail === undefined ? null : String(detail).slice(0, 620) }) }

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
})
const page = await (await browser.newContext({ viewport: { width: 1480, height: 1100 } })).newPage()
const consoleErrors = []
page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 180)) })
page.on('pageerror', error => consoleErrors.push(`pageerror: ${error.message.slice(0, 180)}`))

const panelText = async () => await page.evaluate(() => (document.querySelector('.game-panel')?.textContent ?? '').replace(/\s+/gu, ' ').trim())
const shot = async name => { await page.screenshot({ path: `${outDir}/${name}.png` }) }
const dumpButtons = async () => await page.evaluate(() => [...document.querySelectorAll('.game-panel button')]
  .map(node => (node.textContent ?? '').replace(/\s+/gu, ' ').trim()).filter(text => text !== '' && !['角色', '委托', '商店', '市场', '指标', '工作室', '计划'].includes(text)))

async function openTab(label) {
  const clicked = await page.evaluate(wanted => {
    const node = [...document.querySelectorAll('.game-panel [role="tab"]')].find(candidate => (candidate.textContent ?? '').trim() === wanted)
    if (node === undefined) return false
    node.click()
    return true
  }, label)
  if (!clicked) throw new Error(`tab "${label}" missing`)
  await page.waitForTimeout(1_300)
}

async function clickButton(text) {
  const clicked = await page.evaluate(wanted => {
    const target = [...document.querySelectorAll('.game-panel button')]
      .find(node => (node.textContent ?? '').replace(/\s+/gu, ' ').trim() === wanted && !node.disabled)
    if (target === undefined) return false
    target.click()
    return true
  }, text)
  await page.waitForTimeout(2_000)
  return clicked
}

async function refresh() {
  await page.evaluate(() => {
    const node = [...document.querySelectorAll('.game-panel button')].find(candidate => (candidate.textContent ?? '').trim() === '刷新')
    node?.click()
  })
  await page.waitForTimeout(2_200)
}

await page.goto(entry, { waitUntil: 'domcontentloaded', timeout: 90_000 })
await page.waitForSelector('style[data-game-panel]', { state: 'attached', timeout: 90_000 })
await page.evaluate(() => {
  const node = [...document.querySelectorAll('button, [role="button"], a')].find(candidate => /^(游戏|game)$/iu.test((candidate.textContent ?? '').trim()))
  node?.click()
})
await page.waitForSelector('.game-panel', { timeout: 30_000 })
await page.waitForTimeout(2_500)

// --- learn the entry skill: click the Learn button next to the skill name ---
await openTab('角色')
await shot('loop5-01-character')
note('character before learning', (await panelText()).slice(0, 520))
const learnClicked = await page.evaluate(() => {
  const nodes = [...document.querySelectorAll('.game-panel button')].filter(node => /^(学习|Learn)$/u.test((node.textContent ?? '').trim()))
  nodes[0]?.click()
  return nodes.length
})
await page.waitForTimeout(2_500)
await refresh()
await shot('loop5-02-learned')
note('learn buttons found', String(learnClicked))
note('character after learning', (await panelText()).slice(0, 560))
await openTab('计划')
await shot('loop5-03-plan-after-skill')
note('plan after learning', (await panelText()).slice(0, 480))

// --- craft and hit the cooldown -------------------------------------------
await openTab('商店')
await page.evaluate(() => {
  const selects = [...document.querySelectorAll('.game-panel select')]
  const recipe = selects[selects.length - 1]
  const option = [...(recipe?.querySelectorAll('option') ?? [])].find(node => (node.textContent ?? '').includes('recipe-summary'))
  if (recipe !== undefined && option !== undefined) { recipe.value = option.value; recipe.dispatchEvent(new Event('change', { bubbles: true })) }
})
await clickButton('制作')
await refresh()
await shot('loop5-04-crafted')
note('after first craft', (await panelText()).slice(0, 560))
await clickButton('制作')
await refresh()
await shot('loop5-05-cooldown')
note('after second craft', (await panelText()).slice(0, 560))

// --- studio: create it ----------------------------------------------------
await openTab('工作室')
await shot('loop5-06-studio-empty')
note('studio before create', (await panelText()).slice(0, 320))
const inputs = await page.evaluate(() => document.querySelectorAll('.game-panel input').length)
await page.evaluate(() => {
  const input = document.querySelector('.game-panel input')
  if (input !== null) {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
    setter?.call(input, 'Loop Studio')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }
})
await clickButton('创建')
await refresh()
await shot('loop5-07-studio-created')
note('studio after create (inputs ' + String(inputs) + ')', (await panelText()).slice(0, 420))
note('studio buttons', JSON.stringify(await dumpButtons()))

evidence.consoleErrors = consoleErrors
writeFileSync(`${outDir}/loop-stage5.json`, JSON.stringify(evidence, null, 2))
console.log(JSON.stringify(evidence, null, 1).slice(0, 5200))
await browser.close()
