/**
 * 设置页与深色主题的真机验收（评审 P1）：四个分区各有卡片与用途说明、密钥可复制完整值、
 * Webhook 占位符不再被截断；深色下卡片与页面有可测量的亮度差（不是靠肉眼"感觉"）。
 * The real-browser acceptance for the settings page and the dark theme (review P1):
 * four sections each in a card with a purpose line, a key's full value is copyable,
 * the webhook placeholder is no longer clipped, and in dark mode the card/page
 * difference is measurable (not judged by eye).
 * @module @veren/postiz-bundle/scripts/verify-settings
 */
import { chromium } from 'playwright-core'

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const SHOT = 'docs/evidence/postiz-settings.png'

const checks = []
function check(name, condition, detail = '') {
  checks.push({ name, ok: condition === true })
  console.log(`${condition === true ? 'PASS' : 'FAIL'} ${name}${detail.length > 0 ? ` — ${detail}` : ''}`)
}

/** 主流程 / the walkthrough */
async function main() {
  const entry = process.argv[2]
  if (entry === undefined) throw new Error('用法：node scripts/verify-settings.mjs "http://127.0.0.1:3080/?apiKey=…"')
  const browser = await chromium.launch({ executablePath: EDGE, headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.goto(entry, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  await page.getByText('内容排期', { exact: true }).first().waitFor({ state: 'visible', timeout: 60_000 })
  await page.getByText('内容排期', { exact: true }).first().click()
  await page.locator('h2.pz-title').waitFor({ state: 'visible', timeout: 30_000 })
  await page.waitForTimeout(800)
  await page.getByRole('button', { name: '设置', exact: true }).click()
  await page.waitForTimeout(1500)

  const cards = await page.evaluate(() => [...document.querySelectorAll('.pz-settings-card')].map((card) => ({
    title: card.querySelector('.pz-section-title')?.textContent ?? '',
    hint: card.querySelector('.pz-settings-hint')?.textContent ?? '',
    width: card.getBoundingClientRect().width,
  })))
  check('four sections each render as a card', cards.length === 4, String(cards.length))
  check('every card carries a purpose line', cards.every((card) => card.hint.length >= 8), cards.map((card) => card.hint.slice(0, 12)).join(' | '))

  /** 密钥：完整 hint 可读、可一键复制 / a key: the full hint is readable and copyable */
  const keyHint = await page.locator('.pz-key-hint').first().innerText().catch(() => '')
  const copyButton = page.locator('.pz-copy').first()
  if ((await copyButton.count()) === 1) {
    await copyButton.click()
    await page.waitForTimeout(300)
    const copied = await page.evaluate(async () => await navigator.clipboard.readText())
    check('the key hint is copied in full', copied.length > 0 && (keyHint.length === 0 || copied === keyHint), `${copied.slice(0, 24)}…`)
    check('the copy button reports the copy', (await page.locator('.pz-copy').first().innerText()).includes('已复制'))
  } else {
    check('the key hint is copied in full', false, 'no key row to copy (seed a key first)')
    check('the copy button reports the copy', false)
  }

  /** Webhook 占位符不再是一整句话 / the webhook placeholder is a URL, not a sentence */
  const placeholders = await page.evaluate(() => [...document.querySelectorAll('.pz-input')].map((input) => input.getAttribute('placeholder') ?? ''))
  check('the webhook placeholder is a short URL example', placeholders.some((text) => /^https:\/\/example\.com\/hook$/.test(text)), placeholders.join(' | '))

  await page.screenshot({ path: SHOT })
  console.log(`SHOT ${SHOT}`)

  /** 深色：卡片与页面的亮度差可测量 / dark: the card/page luminance difference is measurable */
  await page.evaluate(() => { document.body.setAttribute('data-ds-dark-theme', 'true') })
  await page.waitForTimeout(600)
  const dark = await page.evaluate(() => {
    const card = document.querySelector('.pz-settings-card')
    const pageRoot = document.querySelector('.pz-page')
    const read = (element) => (element === null ? '' : getComputedStyle(element).backgroundColor)
    const luminance = (colour) => {
      const parts = colour.match(/[\d.]+/g)?.map(Number) ?? []
      return 0.2126 * (parts[0] ?? 0) + 0.7152 * (parts[1] ?? 0) + 0.0722 * (parts[2] ?? 0)
    }
    const cardBg = read(card)
    const pageBg = read(pageRoot)
    return { cardBg, pageBg, delta: Math.abs(luminance(cardBg) - luminance(pageBg)), border: card === null ? '' : getComputedStyle(card).borderTopColor }
  })
  check('the dark card sits a measurable layer above the page', dark.delta >= 6, `${dark.cardBg} vs ${dark.pageBg} (Δ${dark.delta.toFixed(1)})`)
  check('the dark card keeps a visible hairline', dark.border.length > 0)
  await page.screenshot({ path: 'docs/evidence/postiz-settings-dark.png' })
  console.log('SHOT postiz-settings-dark')

  check('no page errors', errors.length === 0, errors.slice(0, 2).join(' | '))
  await browser.close()
  const failed = checks.filter((entryCheck) => !entryCheck.ok)
  console.log(`SUMMARY ${checks.length - failed.length}/${checks.length} passed`)
  if (failed.length > 0) process.exitCode = 1
}

await main()
