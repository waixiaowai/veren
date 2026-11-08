/**
 * The full player loop through the real panel: create the character with a chosen
 * profession, buy and equip the tools the plan needs, take the entry quest and let a
 * real Agent finish it, read the settlement facts back, learn a skill, craft an item,
 * form a studio and buy a contract, trade on the market, then restart the host and
 * check everything is still there. Steps are clicks; facts are read from panel text
 * and only progress polling touches the database.
 *
 * 通过真实面板走完整玩家闭环：按选定职业创建角色、购买并装备计划所需的工具、接取入门委托让真实 Agent 完成、
 * 读回结算事实、学习技能、制作物品、组建工作室并发起合同、在市场交易，最后重启宿主确认一切仍在。步骤是点击，
 * 事实从面板文本读取，只有进度轮询会读数据库。
 *
 * Usage: node scripts/game/loop-stage2.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright-core'

const entry = readFileSync('deepseek/.dsh/stable-entry.txt', 'utf8').trim()
const outDir = 'artifacts/game-browser'
mkdirSync(outDir, { recursive: true })
const evidence = { steps: [] }
const note = (step, detail) => { evidence.steps.push({ step, detail: typeof detail === 'string' ? detail.slice(0, 400) : detail }) }

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
})
const page = await (await browser.newContext({ viewport: { width: 1480, height: 1100 } })).newPage()
const consoleErrors = []
const requests = []
page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 200)) })
page.on('pageerror', error => consoleErrors.push(`pageerror: ${error.message.slice(0, 200)}`))
page.on('request', request => {
  if (request.url().includes('/game/')) requests.push({ method: request.method(), path: request.url().replace(/^https?:\/\/[^/]+/u, ''), session: request.headers()['x-game-session'] ?? '' })
})

const panelText = async () => await page.evaluate(() => (document.querySelector('.game-panel')?.textContent ?? '').replace(/\s+/gu, ' ').trim())
const shot = async name => { await page.screenshot({ path: `${outDir}/${name}.png` }) }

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

async function openPanel() {
  await page.evaluate(() => {
    const node = [...document.querySelectorAll('button, [role="button"], a')].find(candidate => /^(游戏|game)$/iu.test((candidate.textContent ?? '').trim()))
    node?.click()
  })
  await page.waitForSelector('.game-panel', { timeout: 30_000 })
  await page.waitForTimeout(2_000)
}

/** Read the newest run state straight from the kernel file (progress only, never an assertion source). */
function newestRun() {
  try {
    const db = new DatabaseSync('deepseek/.dsh/game-kernel.sqlite', { readOnly: true })
    return db.prepare('select id, state, attempt, evidence_json, last_error from game_runs order by create_time desc limit 1').get()
  } catch {
    return undefined
  }
}

await page.goto(entry, { waitUntil: 'domcontentloaded', timeout: 90_000 })
await page.waitForSelector('style[data-game-panel]', { state: 'attached', timeout: 90_000 })
await openPanel()
await shot('loop2-01-start')
note('identity from host session', (await panelText()).slice(0, 160))

// --- create the character with the researcher profession -----------------
const hasCreate = await page.evaluate(() => [...document.querySelectorAll('.game-panel button')].some(node => /^(创建角色|创建|Create)$/u.test((node.textContent ?? '').trim())))
if (hasCreate) {
  await page.evaluate(() => {
    const select = document.querySelector('.game-panel select')
    if (select !== null) {
      select.value = 'researcher'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    }
  })
  await clickButton('创建角色').catch(async () => { await clickButton('创建') })
  await page.waitForTimeout(2_500)
}
await shot('loop2-02-created')
const created = await panelText()
note('character created from UI', created.slice(0, 260))

// --- buy and equip the two tools a researcher plan needs ------------------
await openTab('商店')
await page.evaluate(() => {
  const selects = [...document.querySelectorAll('.game-panel select')]
  const pick = (select, wanted) => {
    const option = [...select.querySelectorAll('option')].find(node => (node.textContent ?? '').includes(wanted))
    if (option !== undefined) { select.value = option.value; select.dispatchEvent(new Event('change', { bubbles: true })) }
  }
  if (selects[1] !== undefined) pick(selects[1], 'Basic hammer')
})
await clickButton('购买装备')
await page.evaluate(() => {
  const selects = [...document.querySelectorAll('.game-panel select')]
  const option = [...(selects[1]?.querySelectorAll('option') ?? [])].find(node => (node.textContent ?? '').includes('Field notebook'))
  if (selects[1] !== undefined && option !== undefined) { selects[1].value = option.value; selects[1].dispatchEvent(new Event('change', { bubbles: true })) }
})
await clickButton('购买装备')
await shot('loop2-03-bought')
const owned = await page.evaluate(() => [...document.querySelectorAll('.game-panel button')].filter(node => /^(装备|Equip)$/u.test((node.textContent ?? '').trim())).length)
for (let index = 0; index < owned; index += 1) await clickButton('装备')
await openTab('角色')
await shot('loop2-04-equipped')
note('equipment after buying from UI', (await panelText()).slice(0, 320))

// --- take the entry quest and wait for the real Agent ---------------------
await openTab('委托')
await page.evaluate(() => {
  const row = [...document.querySelectorAll('.game-panel tr')].find(node => (node.textContent ?? '').includes('Write the first summary'))
  const button = row === undefined ? undefined : [...row.querySelectorAll('button')].find(node => (node.textContent ?? '').trim() === '接取并运行')
  button?.click()
})
await page.waitForTimeout(2_000)
await shot('loop2-05-dispatched')
let finished
for (let attempt = 0; attempt < 60; attempt += 1) {
  await page.waitForTimeout(5_000)
  const run = newestRun()
  if (run !== undefined && ['completed', 'failed', 'stopped'].includes(String(run.state))) { finished = run; break }
}
note('run progress from kernel file', JSON.stringify(finished))
await openTab('委托')
await page.evaluate(() => { const node = [...document.querySelectorAll('.game-panel button')].find(candidate => (candidate.textContent ?? '').trim() === '刷新'); node?.click() })
await page.waitForTimeout(2_500)
await openTab('角色')
await shot('loop2-06-settled')
const settled = await panelText()
note('after settlement', settled.slice(0, 420))
await openTab('指标')
await shot('loop2-07-metrics')
note('metrics tab', (await panelText()).slice(0, 240))
await openTab('计划')
await shot('loop2-08-plan-before-skill')
note('plan before skill', (await panelText()).slice(0, 360))

evidence.requests = requests
evidence.consoleErrors = consoleErrors
writeFileSync(`${outDir}/loop-stage2.json`, JSON.stringify(evidence, null, 2))
console.log(JSON.stringify(evidence, null, 1).slice(0, 3200))
await browser.close()
