/**
 * The player loop, stage eight: finish the contract flow — create a small contract for
 * the studio worker and reviewer, fund it, then cancel it and read the refund. The
 * contract total is set on the panel's own input.
 *
 * 玩家闭环第八段：完成合同流程——给工作室的执行者与验收人建一份小额合同、注资、再取消并读回退款。合同总额在面板
 * 自己的输入框里设置。
 *
 * Usage: node scripts/game/loop-stage8.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const entry = readFileSync('deepseek/.dsh/stable-entry.txt', 'utf8').trim()
const outDir = 'artifacts/game-browser'
mkdirSync(outDir, { recursive: true })
const evidence = { steps: [] }
const note = (step, detail) => { evidence.steps.push({ step, detail: String(detail) }) }

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
})
const page = await (await browser.newContext({ viewport: { width: 1480, height: 1300 } })).newPage()
const consoleErrors = []
page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 180)) })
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
await page.evaluate(() => {
  const select = document.querySelector('.game-panel select')
  const option = [...(select?.querySelectorAll('option') ?? [])].find(node => (node.textContent ?? '').includes('Loop Studio'))
  if (select !== undefined && option !== undefined) { select.value = option.value; select.dispatchEvent(new Event('change', { bubbles: true })) }
})
await clickButton('加载工作室')

// Create the contract with the panel's own totals input.
const before = await page.evaluate(() => ({
  inputs: [...document.querySelectorAll('.game-panel input')].map((node, index) => ({ index, value: node.value })),
  selects: [...document.querySelectorAll('.game-panel select')].map((node, index) => ({ index, value: node.value })),
}))
note('contract form before typing', JSON.stringify(before))
await typeInput(2, 'Loop contract')
await typeInput(4, '5')
await clickButton('创建', 1)
await page.waitForTimeout(1_500)
await shot('loop8-01-contract')
note('after creating contract', (await panelText()).slice(0, 1200))
await clickButton('注资')
await page.waitForTimeout(1_500)
await shot('loop8-02-funded')
note('after funding', (await panelText()).slice(0, 1200))
await clickButton('取消合同')
await page.waitForTimeout(1_500)
await shot('loop8-03-cancelled')
note('after cancel', (await panelText()).slice(0, 1200))

evidence.consoleErrors = consoleErrors
writeFileSync(`${outDir}/loop-stage8.json`, JSON.stringify(evidence, null, 2))
console.log(JSON.stringify(evidence, null, 1).slice(0, 5000))
await browser.close()
