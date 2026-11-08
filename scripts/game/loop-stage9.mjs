/**
 * The player loop, stage nine: finish the contract flow from the panel — create a two-VC
 * contract for the studio worker and reviewer, fund it so the escrow takes the money,
 * then cancel it and read the refund back. Wallet before and after must match.
 *
 * 玩家闭环第九段：从面板完成合同流程——给工作室执行者与验收人建一份 2 VC 合同、注资让托管收走这笔钱、再取消
 * 合同并读回退款。前后钱包必须一致。
 *
 * Usage: node scripts/game/loop-stage9.mjs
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
const walletOf = text => Number(/钱包\s*(\d+)\s*VC/u.exec(text)?.[1] ?? '-1')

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
const beforeWallet = walletOf(await panelText())
note('wallet before contract', String(beforeWallet))

await typeInput(2, 'Loop two vc')
await typeInput(3, '2')
await page.evaluate(() => {
  const selects = [...document.querySelectorAll('.game-panel select')]
  const pick = (select, wanted) => {
    const option = [...(select?.querySelectorAll('option') ?? [])].find(node => (node.textContent ?? '').includes(wanted))
    if (select !== undefined && option !== undefined) { select.value = option.value; select.dispatchEvent(new Event('change', { bubbles: true })) }
  }
  pick(selects[3], 'Game Tester')
  pick(selects[4], 'Econ Probe')
})
await page.waitForTimeout(400)
await clickButton('创建', 1)
await page.waitForTimeout(1_500)
await shot('loop9-01-contract')
note('after creating contract', (await panelText()).slice(0, 1400))

await clickButton('注资', 1)
await page.waitForTimeout(1_800)
await shot('loop9-02-funded')
const funded = await panelText()
note('after funding', funded.slice(0, 1400))
note('wallet after funding', String(walletOf(funded)))

await clickButton('取消合同', 1)
await page.waitForTimeout(1_800)
await shot('loop9-03-cancelled')
const cancelled = await panelText()
note('after cancelling', cancelled.slice(0, 1400))
note('wallet after cancel', String(walletOf(cancelled)))

evidence.consoleErrors = consoleErrors
writeFileSync(`${outDir}/loop-stage9.json`, JSON.stringify(evidence, null, 2))
console.log(JSON.stringify(evidence, null, 1).slice(0, 5200))
await browser.close()
