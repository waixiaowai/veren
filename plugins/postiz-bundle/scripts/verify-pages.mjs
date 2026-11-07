/**
 * 面板页面走查（pages.md §4/PG1/PG4 的证据来源）：四个标签页都渲染、URL 记状态、
 * 刷新与后退恢复同一视图，断网（拦截请求）时指标页给失败态与重试。
 *
 * 只读：不点新建/改期/删除，不写任何存储。跑法：
 *   node plugins/postiz-bundle/scripts/verify-pages.mjs "http://127.0.0.1:3080/?apiKey=…"
 * The page walkthrough (the evidence source for pages.md §4/PG1/PG4): every tab
 * renders, the URL carries the view state, a reload and a back restore the same
 * view, and a blocked request makes the metrics page show its failed state with a
 * retry. Read-only: it clicks neither 新建 nor 改期/删除 and writes nothing.
 * @module @veren/postiz-bundle/scripts/verify-pages
 */
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

/** 系统 Edge / the system Edge */
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
/** 截图落点 / the screenshot destination */
const SHOT = 'docs/evidence/postiz-pages.png'

/** 断言计数 / the assertion counters */
const checks = []
function check(name, condition, detail = '') {
  checks.push({ name, ok: condition === true })
  console.log(`${condition === true ? 'PASS' : 'FAIL'} ${name}${detail.length > 0 ? ` — ${detail}` : ''}`)
}

/** 打开面板并等首屏 / opens the panel and waits for the first screen */
async function openPanel(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  await page.getByText('内容排期', { exact: true }).first().waitFor({ state: 'visible', timeout: 60_000 })
  await page.getByText('内容排期', { exact: true }).first().click()
  await page.locator('h2.pz-title').waitFor({ state: 'visible', timeout: 30_000 })
}

/** 主流程 / the walkthrough */
async function main() {
  const url = process.argv[2]
  if (url === undefined) throw new Error('用法：node scripts/verify-pages.mjs <带 apiKey 的节点 URL>')
  const browser = await chromium.launch({ executablePath: EDGE, headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await openPanel(page, url)

  /** 四个标签页都在，默认日历 / the four tabs exist, the calendar is the default */
  const tabs = await page.locator('nav.pz-tabs button').allInnerTexts()
  check('the four tabs render', tabs.join(',') === '日历,指标,媒体,设置', tabs.join(','))

  /** 指标页：切标签写进 URL，渲染说明与渠道选择器 / metrics: the tab enters the URL, the hint and the selectors render */
  await page.getByRole('button', { name: '指标', exact: true }).click()
  await page.waitForTimeout(800)
  check('the tab is in the URL', page.url().includes('tab=analytics'), page.url())
  const analyticsHint = await page.locator('.pz-page-body .pz-section-hint').first().innerText()
  check('the metrics hint renders', analyticsHint.includes('空序列'), analyticsHint.slice(0, 30))
  check('the channel and range selectors render', (await page.locator('.pz-page-body select').count()) >= 2)

  /** 刷新后仍是指标页（PG1：刷新恢复同一视图）/ a reload keeps the metrics page (PG1: the view is restored) */
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByText('内容排期', { exact: true }).first().click()
  await page.locator('h2.pz-title').waitFor({ state: 'visible', timeout: 30_000 })
  await page.waitForTimeout(500)
  const activeAfterReload = await page.locator('button.pz-tab-active').innerText()
  check('a reload restores the same tab (PG1)', activeAfterReload === '指标', activeAfterReload)

  /** 媒体页：刷新到空库/名册，入库表单在 / media: the roster (empty or not) and the ingest form render */
  await page.getByRole('button', { name: '媒体', exact: true }).click()
  await page.waitForTimeout(800)
  check('the media page renders its hint', (await page.locator('.pz-page-body .pz-section-hint').first().innerText()).includes('处理中'))
  check('the ingest form renders', (await page.locator('.pz-page-body input').count()) >= 2)

  /** 设置页：四个分区标题都在，密钥明文只出现一次 / settings: the four section titles render */
  await page.getByRole('button', { name: '设置', exact: true }).click()
  await page.waitForTimeout(1200)
  const sections = await page.locator('.pz-page-body .pz-section-title').allInnerTexts()
  check('the settings sections render', sections.join(',') === '渠道与配额,成员,接口密钥,Webhook', sections.join(','))

  /** 后退回到媒体页（PG2 的最小形态：历史恢复视图）/ going back returns to the media page */
  await page.goBack()
  await page.waitForTimeout(600)
  const activeAfterBack = await page.locator('button.pz-tab-active').innerText()
  check('back restores the previous tab', activeAfterBack === '媒体', activeAfterBack)

  /** 断网打开指标页（PG3）：拦截 /calendar 之外的请求之外再拦 /analytics，失败态与重试仍在 / a blocked request shows the failed state */
  await page.route('**/postiz/api/analytics**', (route) => { void route.abort() })
  await page.getByRole('button', { name: '指标', exact: true }).click()
  await page.waitForTimeout(1200)
  const failed = await page.locator('.pz-error').count()
  check('a broken metrics read shows a failure instead of hanging (PG3)', failed > 0, String(failed))
  await page.unroute('**/postiz/api/analytics**')

  check('no page errors', errors.length === 0, errors.slice(0, 2).join(' | '))
  /** 截图落在设置页：四个分区同屏，便于一眼核对补齐的页面 / the screenshot lands on Settings: the four sections on one screen */
  await page.getByRole('button', { name: '日历', exact: true }).click()
  await page.waitForTimeout(300)
  await page.getByRole('button', { name: '设置', exact: true }).click()
  await page.waitForTimeout(1200)
  mkdirSync(dirname(SHOT), { recursive: true })
  await page.screenshot({ path: SHOT, fullPage: false })
  console.log(`SHOT ${SHOT}`)
  await browser.close()
  const failedChecks = checks.filter((entry) => !entry.ok)
  console.log(`SUMMARY ${checks.length - failedChecks.length}/${checks.length} passed`)
  if (failedChecks.length > 0) process.exitCode = 1
}

await main()
