/**
 * 真机走查脚本（SY15–SY17/SY22 的证据来源）：用系统 Edge + Playwright Core 打开稳定节点，
 * 点侧栏「内容排期」进入面板，断言标题、行数、键盘提示与行内容，并截图留证。
 *
 * 只读：不点新建/改期，不写任何存储。跑法（PowerShell）：
 *   $key = ((Get-Content deepseek\.dsh\stable-entry.txt -Raw) -replace '.*apiKey=','').Trim()
 *   node plugins/postiz-bundle/scripts/verify-panel.mjs "http://127.0.0.1:3080/?apiKey=$key"
 * The real-browser walkthrough (the evidence source for SY15–SY17/SY22): opens the
 * stable node in the system Edge through Playwright Core, clicks the sidebar's
 * "内容排期" entry, then asserts the title, the row count, the keyboard hint and the
 * row content, and writes a screenshot. Read-only: it clicks neither 新建 nor 改期
 * and writes nothing to storage.
 * @module @veren/postiz-bundle/scripts/verify-panel
 */
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

/** 系统 Edge（Windows 默认位置）/ the system Edge (its default Windows location) */
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
/** 截图落点（文档证据目录）/ the screenshot destination (the docs evidence directory) */
const SHOT = 'docs/evidence/postiz-panel.png'

/** 断言（失败即退出码 1；通过逐条打印）/ one assertion (a failure exits 1; a pass prints a line) */
const checks = []
function check(name, condition, detail = '') {
  checks.push({ name, ok: condition === true, detail })
  console.log(`${condition === true ? 'PASS' : 'FAIL'} ${name}${detail.length > 0 ? ` — ${detail}` : ''}`)
}

/** 真机走查 / the walkthrough */
async function main() {
  const url = process.argv[2]
  if (url === undefined) throw new Error('用法：node scripts/verify-panel.mjs <带 apiKey 的节点 URL>')
  const browser = await chromium.launch({ executablePath: EDGE, headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const consoleErrors = []
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()) })
  page.on('pageerror', (error) => consoleErrors.push(String(error)))

  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  /** 侧栏入口（面板中文文案 "内容排期"）/ the sidebar entry (the panel's Chinese copy "内容排期") */
  const entry = page.getByText('内容排期', { exact: true }).first()
  await entry.waitFor({ state: 'visible', timeout: 60_000 })
  check('sidebar entry renders', true)
  await entry.click()

  /** 面板标题（中文文案 "内容排期发布"）/ the panel title (the Chinese copy "内容排期发布") */
  const title = page.locator('h2.pz-title')
  await title.waitFor({ state: 'visible', timeout: 30_000 })
  check('panel title renders', (await title.innerText()).includes('内容排期发布'), await title.innerText())

  /** 等真实数据到页（列表出现行才算加载完）/ waits for the real data (the list must have rows before we judge it) */
  await page.waitForFunction(() => document.querySelectorAll('ul.pz-list > li').length > 0, undefined, { timeout: 30_000 })

  /** 三步上手与区块标题：第一次打开的人应当不用问就知道怎么用 */
  /** the three-step guide and the section headings: a first-time reader must not need to ask */
  check('the three-step guide renders', (await page.locator('.pz-guide-step').count()) === 3,
    String(await page.locator('.pz-guide-step').count()))
  const sections = await page.locator('.pz-section-title').allInnerTexts()
  check('the list and channel sections are titled', sections.some((title) => title.includes('内容组')) && sections.some((title) => title.includes('渠道')), sections.join(' | '))

  /** 行数徽标（"共 12 条"）/ the count badge ("共 12 条") */
  const badge = page.locator('.pz-badge').first()
  const badgeText = await badge.innerText()
  check('count badge renders', /共\s*\d+\s*条/.test(badgeText), badgeText)

  /** 列表与行（真实网关数据）。行按钮数必须与徽标数一致——多一个少一个都是数据没对上 */
  /** the list and its rows (real gateway data). The row-button count must equal the badge's — one off either way is a data mismatch */
  const rows = page.locator('button.pz-row')
  const rowCount = await rows.count()
  const badgeCount = Number(/共\s*(\d+)\s*条/.exec(badgeText)?.[1] ?? '0')
  check('rows render from the gateway', rowCount > 0 && rowCount === badgeCount, `${String(rowCount)} row(s) vs badge ${String(badgeCount)}`)
  const firstRow = rows.first().locator('xpath=ancestor::li[1]')
  check('a row shows a moment, a channel and a body', (await firstRow.locator('.pz-moment').count()) === 1
    && (await firstRow.locator('.pz-channel').count()) === 1
    && (await firstRow.locator('.pz-row-body').count()) === 1,
  await firstRow.locator('.pz-channel').innerText())

  /** 布局回归：列表不得溢出自己的盒子，渠道段不得压在行上（真机抓到的缺陷）*/
  /** the layout regression: the list must not overflow its box, and the channel section must not sit on the rows (the defect the real browser caught) */
  const layout = await page.evaluate(() => {
    const rectOf = (selector) => {
      const element = document.querySelector(selector)
      if (element === null) return null
      const rect = element.getBoundingClientRect()
      return { top: rect.top, bottom: rect.bottom, height: rect.height }
    }
    const rows = [...document.querySelectorAll('button.pz-row')].map((row) => row.getBoundingClientRect().bottom)
    return {
      body: rectOf('.pz-body'), wrap: rectOf('.pz-list-wrap'), channels: rectOf('.pz-channels'),
      lastRowBottom: rows.length === 0 ? 0 : Math.max(...rows),
    }
  })
  check('the list does not overflow its box', layout.body !== null && layout.wrap !== null && layout.body.height + 1 >= layout.wrap.height,
    `body ${String(Math.round(layout.body?.height ?? 0))} vs list ${String(Math.round(layout.wrap?.height ?? 0))}`)
  check('the channel section sits below the rows', layout.channels !== null && layout.channels.top + 1 >= layout.lastRowBottom,
    `channels top ${String(Math.round(layout.channels?.top ?? 0))} vs last row ${String(Math.round(layout.lastRowBottom))}`)

  /** 键盘提示（可访问性文案）/ the keyboard hint (the accessibility copy) */
  const hint = await page.locator('.pz-hint').innerText()
  check('keyboard hint renders', hint.includes('Enter') && hint.includes('Esc'), hint.slice(0, 48))

  /** 行可聚焦（键盘导航的前提）/ a row is focusable (the precondition of keyboard navigation) */
  await rows.first().focus()
  const focused = await page.evaluate(() => {
    const active = document.activeElement
    return `${active?.tagName ?? '?'}.${active?.className ?? ''}`
  })
  check('a row takes focus', focused.includes('pz-row'), focused)

  /** 控制台无 error（插件客户端模块在浏览器里干净加载）/ no console errors (the client module loads cleanly) */
  check('no console errors', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '))

  /** 新建内容：对话框打开、Esc 关闭（只开不提交，不写存储）/ 新建内容: the dialog opens and Esc closes it (opened only, never submitted; nothing is written) */
  await page.getByRole('button', { name: '新建内容' }).click()
  const dialog = page.getByRole('dialog')
  const dialogOpen = await dialog.isVisible().catch(() => false)
  check('the compose dialog opens', dialogOpen)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  check('Esc closes the compose dialog', !(await page.getByRole('dialog').isVisible().catch(() => false)))

  /** 详情：点一行打开、Esc 关闭 / detail: one row opens it, Esc closes it */
  await rows.first().click()
  await page.waitForTimeout(500)
  const detailVisible = (await page.locator('.pz-detail-pane').count()) > 0
  check('a row opens its detail', detailVisible)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  check('Esc closes the detail', (await page.locator('.pz-detail-pane').count()) === 0)

  mkdirSync(dirname(SHOT), { recursive: true })
  await page.screenshot({ path: SHOT, fullPage: false })
  console.log(`SHOT ${SHOT}`)
  await browser.close()
  const failed = checks.filter((entryReport) => !entryReport.ok)
  console.log(`SUMMARY ${checks.length - failed.length}/${checks.length} passed`)
  if (failed.length > 0) process.exitCode = 1
}

await main()
