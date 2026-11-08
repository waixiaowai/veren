/**
 * The player loop, stage four: learn the entry skill and watch the plan change, craft
 * an item and hit the recipe cooldown, then list an item on the market and cancel it.
 * Every step clicks the real panel; facts are read from panel text.
 *
 * 玩家闭环第四段：学习入门技能并观察计划变化、制作物品并触发配方冷却、在市场挂单再取消。每一步都点击真实面板，
 * 事实从面板文本读取。
 *
 * Usage: node scripts/game/loop-stage4.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const entry = readFileSync('deepseek/.dsh/stable-entry.txt', 'utf8').trim()
const outDir = 'artifacts/game-browser'
mkdirSync(outDir, { recursive: true })
const evidence = { steps: [] }
const note = (step, detail) => { evidence.steps.push({ step, detail: detail === undefined ? null : String(detail).slice(0, 520) }) }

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
  if (!clicked) throw new Error(`button "${text}" not clickable`)
  await page.waitForTimeout(2_000)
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

// --- learn the entry skill -------------------------------------------------
await openTab('角色')
await shot('loop4-01-before-skill')
note('before learning', (await panelText()).slice(0, 460))
const learned = await page.evaluate(() => {
  const row = [...document.querySelectorAll('.game-panel tr')].find(node => (node.textContent ?? '').includes('note-taking'))
  const button = row === undefined ? undefined : [...row.querySelectorAll('button')].find(node => /^(学习|Learn)$/u.test((node.textContent ?? '').trim()))
  if (button === undefined) return false
  button.click()
  return true
})
await page.waitForTimeout(2_500)
await refresh()
await shot('loop4-02-after-skill')
note('learn clicked', String(learned))
note('skills after learning', (await panelText()).slice(0, 520))
const skillsLearned = await page.evaluate(() => document.querySelector('.game-panel')?.textContent?.includes('note-taking') ?? false)
note('skill present', String(skillsLearned))

// --- plan changes with the skill ------------------------------------------
await openTab('计划')
await shot('loop4-03-plan-after-skill')
note('plan after skill', (await panelText()).slice(0, 460))

// --- craft one item, then hit the cooldown ---------------------------------
await openTab('商店')
await page.evaluate(() => {
  const selects = [...document.querySelectorAll('.game-panel select')]
  const recipe = selects[selects.length - 1]
  const option = [...(recipe?.querySelectorAll('option') ?? [])].find(node => (node.textContent ?? '').includes('recipe-summary'))
  if (recipe !== undefined && option !== undefined) { recipe.value = option.value; recipe.dispatchEvent(new Event('change', { bubbles: true })) }
})
await clickButton('制作')
await refresh()
await shot('loop4-04-crafted')
note('after first craft', (await panelText()).slice(0, 520))
await clickButton('制作')
await refresh()
await shot('loop4-05-cooldown')
note('after second craft', (await panelText()).slice(0, 520))

// --- market: list one item, then cancel the listing ------------------------
await openTab('市场')
await page.evaluate(() => {
  const selects = [...document.querySelectorAll('.game-panel select')]
  const item = selects[0]
  const option = [...(item?.querySelectorAll('option') ?? [])].find(node => (node.textContent ?? '').includes('paper'))
  if (item !== undefined && option !== undefined) { item.value = option.value; item.dispatchEvent(new Event('change', { bubbles: true })) }
  const inputs = [...document.querySelectorAll('.game-panel input')]
  if (inputs[0] !== undefined) { inputs[0].value = '1'; inputs[0].dispatchEvent(new Event('input', { bubbles: true })) }
  if (inputs[1] !== undefined) { inputs[1].value = '5'; inputs[1].dispatchEvent(new Event('input', { bubbles: true })) }
})
await clickButton('挂出')
await refresh()
await shot('loop4-06-listed')
note('market after listing', (await panelText()).slice(0, 520))
const cancelled = await page.evaluate(() => {
  const button = [...document.querySelectorAll('.game-panel button')].find(node => (node.textContent ?? '').trim() === '取消')
  if (button === undefined) return false
  button.click()
  return true
})
await page.waitForTimeout(1_800)
await refresh()
await shot('loop4-07-listing-cancelled')
note('market after cancel', (await panelText()).slice(0, 520))
note('listing cancel clicked', String(cancelled))

evidence.consoleErrors = consoleErrors
writeFileSync(`${outDir}/loop-stage4.json`, JSON.stringify(evidence, null, 2))
console.log(JSON.stringify(evidence, null, 1).slice(0, 4200))
await browser.close()
