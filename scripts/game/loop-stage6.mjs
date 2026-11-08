/**
 * The player loop, stage six: open the studio book and run the cooperation flow from
 * the panel — add a member, contribute VC, create a contract, fund it and cancel it so
 * the escrow comes back. Prints the panel's controls at each step as evidence.
 *
 * 玩家闭环第六段：打开工作室簿并从面板走合作流程——加成员、出资、建合同、注资、取消合同拿回托管。每一步打印
 * 面板控件作为证据。
 *
 * Usage: node scripts/game/loop-stage6.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const entry = readFileSync('deepseek/.dsh/stable-entry.txt', 'utf8').trim()
const outDir = 'artifacts/game-browser'
mkdirSync(outDir, { recursive: true })
const evidence = { steps: [] }
const note = (step, detail) => { evidence.steps.push({ step, detail: detail === undefined ? null : String(detail).slice(0, 700) }) }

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
const survey = async () => await page.evaluate(() => ({
  buttons: [...document.querySelectorAll('.game-panel button')].map(node => (node.textContent ?? '').replace(/\s+/gu, ' ').trim()),
  selects: [...document.querySelectorAll('.game-panel select')].map((node, index) => ({
    index, value: node.value, options: [...node.querySelectorAll('option')].map(option => (option.textContent ?? '').trim()),
  })),
  inputs: [...document.querySelectorAll('.game-panel input')].map((node, index) => ({ index, value: node.value })),
}))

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

async function typeInput(selectorIndex, value) {
  await page.evaluate(({ index, text }) => {
    const input = [...document.querySelectorAll('.game-panel input')][index]
    if (input === undefined) return
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
    setter?.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }, { index: selectorIndex, text: value })
  await page.waitForTimeout(400)
}

async function chooseOption(selectIndex, contains) {
  await page.evaluate(({ index, wanted }) => {
    const select = [...document.querySelectorAll('.game-panel select')][index]
    const option = [...(select?.querySelectorAll('option') ?? [])].find(node => (node.textContent ?? '').includes(wanted))
    if (select !== undefined && option !== undefined) { select.value = option.value; select.dispatchEvent(new Event('change', { bubbles: true })) }
  }, { index: selectIndex, wanted: contains })
  await page.waitForTimeout(400)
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
await shot('loop6-01-book')
note('studio book survey', JSON.stringify(await survey()))
note('studio book text', (await panelText()).slice(0, 600))

evidence.consoleErrors = consoleErrors
writeFileSync(`${outDir}/loop-stage6.json`, JSON.stringify(evidence, null, 2))
console.log(JSON.stringify(evidence, null, 1).slice(0, 4600))
await browser.close()
