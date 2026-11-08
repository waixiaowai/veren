/**
 * Open a second host session as a different game person, so the acceptance can act as the
 * buyer while the first session is the author. The shell's preset selector decides which
 * person the binding policy picks; the script proves the identity the panel then shows.
 *
 * 以另一个游戏人物打开第二个宿主会话，让验收能一人做作者、一人做买家。外壳的预设选择器决定绑定策略挑哪个人；
 * 脚本证明面板随后显示的身份。
 *
 * Usage: node scripts/game/open-second-session.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const entry = readFileSync('deepseek/.dsh/stable-entry.txt', 'utf8').trim()
mkdirSync('artifacts/game-browser', { recursive: true })
const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
})
const context = await browser.newContext({ viewport: { width: 1480, height: 1000 } })
const page = await context.newPage()
let session = ''
page.on('request', request => {
  const header = request.headers()['x-game-session']
  if (request.url().includes('/game/character/api/') && header !== undefined) session = header
})
await page.goto(entry, { waitUntil: 'domcontentloaded', timeout: 90_000 })
await page.waitForTimeout(6_000)

await page.evaluate(() => {
  const node = [...document.querySelectorAll('button')].find(candidate => /新会话/.test((candidate.textContent ?? '').trim()))
  node?.click()
})
await page.waitForTimeout(3_000)
const presetButton = await page.evaluate(() => {
  const node = [...document.querySelectorAll('button')].find(candidate => (candidate.getAttribute('title') ?? '').includes('Agent 预设'))
  if (node === undefined) return ''
  node.click()
  return (node.textContent ?? '').trim()
})
console.log('preset button:', JSON.stringify(presetButton))
await page.waitForTimeout(1_500)
const menu = await page.evaluate(() => [...document.querySelectorAll('[role="menuitem"], [role="option"], button, li')]
  .map(node => ({ text: (node.textContent ?? '').replace(/\s+/gu, ' ').trim().slice(0, 60), role: node.getAttribute('role') ?? '' }))
  .filter(item => /研究员|researcher|模式|preset|standard|engineer|artisan|operator/iu.test(item.text) && item.text !== ''))
console.log('preset menu:', JSON.stringify(menu.slice(0, 20)))
const picked = await page.evaluate(() => {
  const node = [...document.querySelectorAll('[role="menuitem"], [role="option"], button, li')]
    .find(candidate => /^Artisan/iu.test((candidate.textContent ?? '').trim()))
  if (node === undefined) return ''
  node.click()
  return (node.textContent ?? '').trim()
})
console.log('picked preset:', JSON.stringify(picked))
await page.waitForTimeout(1_500)

const focused = await page.evaluate(() => {
  const box = document.querySelector('textarea, [contenteditable="true"]')
  if (box === null) return false
  box.focus()
  return true
})
console.log('composer focused:', String(focused))
await page.keyboard.type('你好，请用一句话介绍你自己。', { delay: 30 })
await page.waitForTimeout(600)
const sendClicked = await page.evaluate(() => {
  const node = [...document.querySelectorAll('button')].find(candidate => /发送|send/iu.test((candidate.getAttribute('aria-label') ?? '') + (candidate.getAttribute('title') ?? '')))
  if (node === undefined) return ''
  node.click()
  return (node.getAttribute('aria-label') ?? node.getAttribute('title') ?? '').trim()
})
console.log('send button:', JSON.stringify(sendClicked))
if (sendClicked === '') await page.keyboard.press('Enter')
await page.waitForTimeout(12_000)
const url = page.url()
console.log('url after send:', url)
await page.evaluate(() => {
  const node = [...document.querySelectorAll('button')].find(candidate => /^(游戏|game)$/iu.test((candidate.textContent ?? '').trim()) || (candidate.getAttribute('aria-label') ?? '') === '游戏')
  node?.click()
})
await page.waitForSelector('.game-panel', { timeout: 60_000 })
await page.waitForTimeout(3_000)
const panel = await page.evaluate(() => (document.querySelector('.game-panel')?.textContent ?? '').replace(/\s+/gu, ' ').slice(0, 500))
console.log('panel:', panel)
await page.screenshot({ path: 'artifacts/game-browser/economy-02-second-identity.png' })
writeFileSync('artifacts/game-browser/second-session.json', JSON.stringify({ session, url, panel: panel.slice(0, 600) }, null, 2))
await browser.close()
