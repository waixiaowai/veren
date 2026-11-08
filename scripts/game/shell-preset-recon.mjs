/**
 * Recon the shell composer for the agent-preset selector, so the acceptance can open a
 * second session as a different person (the preset decides the binding policy).
 *
 * 侦察外壳输入区里的 agent preset 选择器，好让验收以第二个人物打开第二个会话（preset 决定绑定策略）。
 *
 * Usage: node scripts/game/shell-preset-recon.mjs
 */
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const entry = readFileSync('deepseek/.dsh/stable-entry.txt', 'utf8').trim()
const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
})
const page = await (await browser.newContext({ viewport: { width: 1480, height: 1000 } })).newPage()
await page.goto(entry, { waitUntil: 'domcontentloaded', timeout: 90_000 })
await page.waitForTimeout(6_000)
const before = await page.evaluate(() => document.body.textContent?.replace(/\s+/gu, ' ').slice(0, 400))
console.log('body before:', before)
const newChat = await page.evaluate(() => {
  const node = [...document.querySelectorAll('button')].find(candidate => /新会话|New chat|New session/.test((candidate.textContent ?? '').trim()))
  node?.click()
  return node === undefined ? '' : (node.textContent ?? '').trim()
})
console.log('new chat button:', JSON.stringify(newChat))
await page.waitForTimeout(4_000)
const prompt = await page.evaluate(() => {
  const buttons = [...document.querySelectorAll('button')].map(node => ({ text: (node.textContent ?? '').replace(/\s+/gu, ' ').trim().slice(0, 40), label: node.getAttribute('aria-label') ?? '', title: node.getAttribute('title') ?? '' }))
  return buttons.filter(item => item.text !== '').slice(0, 40)
})
console.log('buttons:', JSON.stringify(prompt))
const selects = await page.evaluate(() => [...document.querySelectorAll('select')].map((node, index) => ({ index, value: node.value, options: [...node.querySelectorAll('option')].map(option => (option.textContent ?? '').trim()) })))
console.log('selects:', JSON.stringify(selects))
const presetish = await page.evaluate(() => [...document.querySelectorAll('[role="button"], button')].filter(node => /preset|职业|标准|研究员|standard|researcher/iu.test((node.textContent ?? '') + (node.getAttribute('aria-label') ?? ''))).map(node => ({ text: (node.textContent ?? '').replace(/\s+/gu, ' ').trim().slice(0, 60), label: node.getAttribute('aria-label') ?? '' })))
console.log('preset-like:', JSON.stringify(presetish))
const url = page.url()
console.log('url:', url)
await page.screenshot({ path: 'artifacts/game-browser/shell-new-session.png' })
await browser.close()
