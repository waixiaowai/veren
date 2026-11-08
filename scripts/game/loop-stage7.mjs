/**
 * The player loop, stage seven: run the whole cooperation flow from the studio book —
 * add a worker and a reviewer, put VC into the studio, open a contract, fund it, then
 * cancel it and read the refund back from the panel. Every step is a click.
 *
 * 玩家闭环第七段：从工作室簿走完整合作流程——加执行者与验收人、向工作室出资、建合同、注资、再取消合同并从面板
 * 读回退款。每一步都是点击。
 *
 * Usage: node scripts/game/loop-stage7.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const entry = readFileSync('deepseek/.dsh/stable-entry.txt', 'utf8').trim()
const outDir = 'artifacts/game-browser'
mkdirSync(outDir, { recursive: true })
const evidence = { steps: [] }
const note = (step, detail) => { evidence.steps.push({ step, detail: detail === undefined ? null : String(detail) }) }

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
})
const page = await (await browser.newContext({ viewport: { width: 1480, height: 1200 } })).newPage()
const consoleErrors = []
page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 180)) })
page.on('pageerror', error => consoleErrors.push(`pageerror: ${error.message.slice(0, 180)}`))

const panelText = async () => await page.evaluate(() => (document.querySelector('.game-panel')?.textContent ?? '').replace(/\s+/gu, ' ').trim())
const shot = async name => { await page.screenshot({ path: `${outDir}/${name}.png` }) }

async function clickButton(text, occurrence = 0) {
  const clicked = await page.evaluate(({ wanted, index }) => {
    const targets = [...document.querySelectorAll('.game-panel button')]
      .filter(node => (node.textContent ?? '').replace(/\s+/gu, ' ').trim() === wanted && !node.disabled)
    const target = targets[Math.min(index, targets.length - 1)]
    if (target === undefined) return false
    target.click()
    return true
  }, { wanted: text, index: occurrence })
  await page.waitForTimeout(2_200)
  return clicked
}

async function refresh() {
  await page.evaluate(() => {
    const node = [...document.querySelectorAll('.game-panel button')].find(candidate => (candidate.textContent ?? '').trim() === '刷新')
    node?.click()
  })
  await page.waitForTimeout(2_200)
}

async function typeInput(index, value) {
  await page.evaluate(({ at, text }) => {
    const input = [...document.querySelectorAll('.game-panel input')][at]
    if (input === undefined) return
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
    setter?.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }, { at: index, text: value })
  await page.waitForTimeout(300)
}

async function chooseOption(index, contains) {
  await page.evaluate(({ at, wanted }) => {
    const select = [...document.querySelectorAll('.game-panel select')][at]
    const option = [...(select?.querySelectorAll('option') ?? [])].find(node => (node.textContent ?? '').includes(wanted))
    if (select !== undefined && option !== undefined) { select.value = option.value; select.dispatchEvent(new Event('change', { bubbles: true })) }
  }, { at: index, wanted: contains })
  await page.waitForTimeout(300)
}

await page.goto(entry, { waitUntil: 'domcontentloaded', timeout: 90_000 })
await page.waitForSelector('style[data-game-panel]', { state: 'attached', timeout: 90_000 })
await page.evaluate(() => {
  const node = [...document.querySelectorAll('button, [role="button"], a')].find(candidate => /^(游戏|game)$/iu.test((candidate.textContent ?? '').trim()))
  node?.click()
})
await page.waitForSelector('.game-panel', { timeout: 30_000 })
await page.waitForTimeout(2_500)
await page.evaluate(() => {
  const node = [...document.querySelectorAll('.game-panel [role="tab"]')].find(candidate => (candidate.textContent ?? '').trim() === '工作室')
  node?.click()
})
await page.waitForTimeout(1_500)
await chooseOption(0, 'Loop Studio')
await clickButton('加载工作室')

// --- add one worker and one reviewer --------------------------------------
await chooseOption(1, 'Game Tester')
await chooseOption(2, '执行者')
await clickButton('添加成员')
await chooseOption(1, 'Econ Probe')
await chooseOption(2, '验收人')
await clickButton('添加成员')
await refresh()
await shot('loop7-01-members')
note('members after adding', (await panelText()).slice(0, 700))

// --- put VC into the studio ------------------------------------------------
const inputs = await page.evaluate(() => [...document.querySelectorAll('.game-panel input')].map((node, index) => ({ index, value: node.value })))
note('inputs before contribute', JSON.stringify(inputs))
await typeInput(1, '10')
await clickButton('出资')
await refresh()
await shot('loop7-02-contributed')
note('after contributing', (await panelText()).slice(0, 700))

// --- create a contract and fund it ----------------------------------------
const afterContributeInputs = await page.evaluate(() => [...document.querySelectorAll('.game-panel input')].map((node, index) => ({ index, value: node.value })))
note('inputs before contract', JSON.stringify(afterContributeInputs))
await typeInput(2, 'Loop contract')
await chooseOption(3, 'Game Tester')
await chooseOption(4, 'Econ Probe')
await typeInput(3, '10')
await clickButton('创建', 1)
await refresh()
await shot('loop7-03-contract-created')
note('after creating the contract', (await panelText()).slice(0, 800))

await clickButton('注资')
await refresh()
await shot('loop7-04-funded')
note('after funding', (await panelText()).slice(0, 800))

await clickButton('取消合同')
await page.waitForTimeout(1_500)
await refresh()
await shot('loop7-05-cancelled')
note('after cancelling the contract', (await panelText()).slice(0, 800))

evidence.consoleErrors = consoleErrors
writeFileSync(`${outDir}/loop-stage7.json`, JSON.stringify(evidence, null, 2))
console.log(JSON.stringify(evidence, null, 1).slice(0, 5200))
await browser.close()
