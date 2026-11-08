/**
 * The player loop, stage three: stop the stuck work from the panel, take the entry
 * quest again and let a real Agent finish it, read the settlement facts, learn a skill
 * and see the plan change, then craft an item and hit the recipe cooldown.
 * Every step clicks the real panel; only run progress is polled from the kernel file.
 *
 * 玩家闭环第三段：在面板里停止卡住的工作、重新接取入门委托让真实 Agent 完成、读回结算事实、学习技能并看到
 * 计划变化、再制作物品并触发配方冷却。每一步都点击真实面板；只有运行进度是从内核文件轮询的。
 *
 * Usage: node scripts/game/loop-stage3.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright-core'

const entry = readFileSync('deepseek/.dsh/stable-entry.txt', 'utf8').trim()
const outDir = 'artifacts/game-browser'
mkdirSync(outDir, { recursive: true })
const evidence = { steps: [] }
const note = (step, detail) => { evidence.steps.push({ step, detail: detail === undefined ? null : String(detail).slice(0, 500) }) }

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
})
const page = await (await browser.newContext({ viewport: { width: 1480, height: 1100 } })).newPage()
const consoleErrors = []
const requests = []
page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 180)) })
page.on('pageerror', error => consoleErrors.push(`pageerror: ${error.message.slice(0, 180)}`))
page.on('request', request => {
  if (request.url().includes('/game/')) requests.push({ method: request.method(), path: request.url().replace(/^https?:\/\/[^/]+/u, '') })
})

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
  await page.waitForTimeout(1_200)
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
  await page.waitForTimeout(1_500)
}

async function clickRowButton(rowText, buttonText) {
  const clicked = await page.evaluate(({ row, button }) => {
    const tr = [...document.querySelectorAll('.game-panel tr')].find(node => (node.textContent ?? '').includes(row))
    const target = tr === undefined ? undefined : [...tr.querySelectorAll('button')].find(node => (node.textContent ?? '').trim() === button)
    if (target === undefined) return false
    target.click()
    return true
  }, { row: rowText, button: buttonText })
  if (!clicked) throw new Error(`row "${rowText}" has no "${buttonText}"`)
  await page.waitForTimeout(1_800)
}

async function refresh() {
  await page.evaluate(() => {
    const node = [...document.querySelectorAll('.game-panel button')].find(candidate => (candidate.textContent ?? '').trim() === '刷新')
    node?.click()
  })
  await page.waitForTimeout(2_000)
}

function terminalRun() {
  try {
    const db = new DatabaseSync('deepseek/.dsh/game-kernel.sqlite', { readOnly: true })
    return db.prepare('select id, state, attempt, evidence_json, last_error from game_runs order by rowid desc limit 1').get()
  } catch {
    return undefined
  }
}

await page.goto(entry, { waitUntil: 'domcontentloaded', timeout: 90_000 })
await page.waitForSelector('style[data-game-panel]', { state: 'attached', timeout: 90_000 })
await page.evaluate(() => {
  const node = [...document.querySelectorAll('button, [role="button"], a')].find(candidate => /^(游戏|game)$/iu.test((candidate.textContent ?? '').trim()))
  node?.click()
})
await page.waitForSelector('.game-panel', { timeout: 30_000 })
await page.waitForTimeout(2_500)
await shot('loop3-01-open')

// --- release the taken claim from the panel --------------------------------
await openTab('委托')
const beforeStop = await panelText()
note('quests before release', beforeStop.slice(0, 320))
if (/取消委托|Cancel quest/u.test(beforeStop)) {
  await clickRowButton('Write the first summary', '取消委托')
  await refresh()
  await shot('loop3-02-cancelled')
  note('after cancel', (await panelText()).slice(0, 320))
}

// --- take the entry quest again and wait for the real Agent ----------------
await openTab('委托')
await clickRowButton('Write the first summary', '接取并运行')
await shot('loop3-03-dispatched')
let run
for (let attempt = 0; attempt < 72; attempt += 1) {
  await page.waitForTimeout(5_000)
  const current = terminalRun()
  if (current !== undefined && ['completed', 'failed', 'cancelled', 'stopped'].includes(String(current.state))) { run = current; break }
}
note('run outcome', JSON.stringify(run))
await refresh()
await openTab('委托')
await shot('loop3-04-quest-state')
note('quests after settlement', (await panelText()).slice(0, 420))
await openTab('角色')
await shot('loop3-05-character')
const character = await panelText()
note('character after settlement', character.slice(0, 500))
await openTab('指标')
note('metrics', (await panelText()).slice(0, 300))
await openTab('计划')
await shot('loop3-06-plan-before-skill')
note('plan before skill', (await panelText()).slice(0, 400))

// --- learn the profession's first skill -----------------------------------
await openTab('角色')
const learnable = await page.evaluate(() => [...document.querySelectorAll('.game-panel button')].some(node => /^(学习|Learn)$/u.test((node.textContent ?? '').trim())))
if (learnable) {
  await page.evaluate(() => {
    const nodes = [...document.querySelectorAll('.game-panel button')].filter(node => /^(学习|Learn)$/u.test((node.textContent ?? '').trim()))
    nodes[0]?.click()
  })
  await page.waitForTimeout(2_500)
  await refresh()
  await shot('loop3-07-skill-learned')
  note('skills after learning', (await panelText()).slice(0, 500))
  await openTab('计划')
  await shot('loop3-08-plan-after-skill')
  note('plan after skill', (await panelText()).slice(0, 400))
}

// --- craft one item and hit the recipe cooldown ----------------------------
await openTab('商店')
await page.evaluate(() => {
  const selects = [...document.querySelectorAll('.game-panel select')]
  const recipe = selects[selects.length - 1]
  const option = [...(recipe?.querySelectorAll('option') ?? [])].find(node => (node.textContent ?? '').includes('recipe-summary'))
  if (recipe !== undefined && option !== undefined) { recipe.value = option.value; recipe.dispatchEvent(new Event('change', { bubbles: true })) }
})
await clickButton('制作')
await page.waitForTimeout(1_500)
await refresh()
await shot('loop3-09-crafted')
note('store after crafting', (await panelText()).slice(0, 500))
await clickButton('制作')
await page.waitForTimeout(1_500)
await refresh()
await shot('loop3-10-cooldown')
note('store after second craft', (await panelText()).slice(0, 500))

evidence.requests = requests
evidence.consoleErrors = consoleErrors
writeFileSync(`${outDir}/loop-stage3.json`, JSON.stringify(evidence, null, 2))
console.log(JSON.stringify(evidence, null, 1).slice(0, 4000))
await browser.close()
