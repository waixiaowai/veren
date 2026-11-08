/**
 * Real browser end-to-end check for the game panel: boot the shell in Edge through
 * playwright-core, prove our client bundle loaded (it installs a <style data-game-panel>
 * marker), open the game panel from the sidebar and record what the panel renders,
 * every request it issued (including the host-session header) and every console error.
 *
 * 游戏面板的真实浏览器端到端检查：用 playwright-core 在 Edge 里启动外壳，证明我们的客户端包真的加载（它会注入
 * `<style data-game-panel>` 标记），从侧栏打开游戏面板并记录面板渲染内容、它发出的每个请求（含宿主会话头）与
 * 所有控制台错误。
 *
 * Usage: node scripts/game/browser-e2e.mjs
 */
import { mkdirSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const entry = readFileSync('deepseek/.dsh/stable-entry.txt', 'utf8').trim()
const outDir = 'artifacts/game-browser'
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
})
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await context.newPage()
const errors = []
const gameRequests = []
page.on('console', message => { if (message.type() === 'error') errors.push(message.text().slice(0, 200)) })
page.on('pageerror', error => errors.push(`pageerror: ${error.message.slice(0, 200)}`))
page.on('request', request => {
  const url = request.url()
  if (!url.includes('/game/')) return
  gameRequests.push({
    method: request.method(),
    path: url.replace(/^https?:\/\/[^/]+/u, '').slice(0, 120),
    session: request.headers()['x-game-session'] ?? '',
    token: request.headers()['x-game-token'] === undefined ? '' : 'operator',
  })
})

await page.goto(entry, { waitUntil: 'domcontentloaded', timeout: 90_000 })
await page.waitForSelector('style[data-game-panel]', { state: 'attached', timeout: 90_000 })
console.log('client bundle loaded: yes (style[data-game-panel] present)')
await page.screenshot({ path: `${outDir}/01-shell.png` })

// The sidebar entry is labelled from the game locale; click whichever text appears.
const label = await page.evaluate(() => {
  const buttons = [...document.querySelectorAll('button, [role="button"], a')]
  const wanted = buttons.filter(node => /^(游戏|game)$/iu.test((node.textContent ?? '').trim()) || /^(游戏|game)$/iu.test(node.getAttribute('aria-label') ?? '') || /^(游戏|game)$/iu.test(node.getAttribute('title') ?? ''))
  const target = wanted[0]
  if (target === undefined) return ''
  target.click()
  return (target.textContent ?? target.getAttribute('aria-label') ?? '').trim()
})
console.log('sidebar entry clicked:', label === '' ? '(not found)' : label)

await page.waitForTimeout(3_000)
await page.screenshot({ path: `${outDir}/02-panel.png` })
const panel = await page.evaluate(() => {
  const root = document.querySelector('.game-panel')
  return root === null ? { present: false, text: '' } : { present: true, text: (root.textContent ?? '').replace(/\s+/gu, ' ').slice(0, 600) }
})
console.log('panel present:', String(panel.present))
console.log('panel text:', panel.text)
const tabs = await page.evaluate(() => [...document.querySelectorAll('.game-panel [role="tab"]')].map(node => (node.textContent ?? '').trim()))
console.log('panel tabs:', JSON.stringify(tabs))

// Exercise one real write from the browser: rest one hour and read what the panel says.
const rested = await page.evaluate(() => {
  const button = [...document.querySelectorAll('.game-panel button')].find(node => /开始休息|^Rest$/u.test((node.textContent ?? '').trim()))
  if (button === undefined) return false
  button.click()
  return true
})
if (rested) await page.waitForTimeout(2_500)
await page.screenshot({ path: `${outDir}/03-rest.png` })
const afterRest = await page.evaluate(() => {
  const status = document.querySelector('.game-status')
  const panelRoot = document.querySelector('.game-panel')
  return {
    status: status === null ? '' : (status.textContent ?? '').replace(/\s+/gu, ' ').slice(0, 200),
    energy: (panelRoot?.textContent ?? '').match(/精力\s*(\d+)/u)?.[1] ?? '',
  }
})
console.log('rest clicked:', String(rested), 'status:', afterRest.status, 'energy:', afterRest.energy)
console.log('write requests:', JSON.stringify(gameRequests.filter(entry => entry.method === 'POST')))
console.log('game requests:', JSON.stringify(gameRequests))
console.log('console errors:', errors.length === 0 ? 'none' : JSON.stringify(errors.slice(0, 8)))

await browser.close()
