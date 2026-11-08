/**
 * Panel reconnaissance: open the game panel in a real browser and dump every tab,
 * button and input so the end-to-end script clicks real elements instead of guessing.
 *
 * 面板侦察：在真实浏览器里打开游戏面板，导出每个页签、按钮与输入框，让端到端脚本点击真实元素而不是靠猜。
 *
 * Usage: node scripts/game/panel-recon.mjs
 */
import { mkdirSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const entry = readFileSync('deepseek/.dsh/stable-entry.txt', 'utf8').trim()
mkdirSync('artifacts/game-browser', { recursive: true })
const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
})
const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage()
await page.goto(entry, { waitUntil: 'domcontentloaded', timeout: 90_000 })
await page.waitForSelector('style[data-game-panel]', { state: 'attached', timeout: 90_000 })
const clicked = await page.evaluate(() => {
  const buttons = [...document.querySelectorAll('button, [role="button"], a')]
  const target = buttons.find(node => /^(游戏|game)$/iu.test((node.textContent ?? '').trim()))
  if (target === undefined) return false
  target.click()
  return true
})
console.log('opened panel:', String(clicked))
await page.waitForSelector('.game-panel', { timeout: 30_000 })
await page.waitForTimeout(2_000)

const tabs = await page.evaluate(() => [...document.querySelectorAll('.game-panel [role="tab"]')]
  .map(node => ({ text: (node.textContent ?? '').trim(), selected: node.getAttribute('aria-selected') === 'true' })))
console.log('tabs:', JSON.stringify(tabs))

for (const tab of tabs) {
  await page.evaluate(text => {
    const node = [...document.querySelectorAll('.game-panel [role="tab"]')].find(candidate => (candidate.textContent ?? '').trim() === text)
    if (node !== undefined) node.click()
  }, tab.text)
  await page.waitForTimeout(900)
  const dump = await page.evaluate(() => {
    const panel = document.querySelector('.game-panel')
    if (panel === null) return { buttons: [], inputs: [], text: '' }
    return {
      buttons: [...panel.querySelectorAll('button')].map(node => ({
        text: (node.textContent ?? '').replace(/\s+/gu, ' ').trim().slice(0, 40),
        disabled: node.disabled,
      })),
      inputs: [...panel.querySelectorAll('input, select, textarea')].map(node => ({
        tag: node.tagName.toLowerCase(),
        placeholder: node.getAttribute('placeholder') ?? '',
        value: 'value' in node ? String(node.value).slice(0, 30) : '',
        options: node.tagName === 'SELECT' ? [...node.querySelectorAll('option')].map(option => (option.textContent ?? '').trim().slice(0, 30)) : [],
      })),
      text: (panel.textContent ?? '').replace(/\s+/gu, ' ').trim().slice(0, 400),
    }
  })
  console.log(`\n[${tab.text}] buttons=${JSON.stringify(dump.buttons)}`)
  console.log(`[${tab.text}] inputs=${JSON.stringify(dump.inputs)}`)
  console.log(`[${tab.text}] text=${dump.text}`)
}
await page.screenshot({ path: 'artifacts/game-browser/recon-last-tab.png' })
await browser.close()
