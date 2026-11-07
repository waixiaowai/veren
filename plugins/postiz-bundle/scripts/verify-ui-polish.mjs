/**
 * 评审 P1 的真机验收：列表正文优先、三步上手可折叠并被记住、详情动作分区（删除在分隔线下且危险色）、
 * 指标页画真折线并带方向符号、不再重复 KPI 的表格。
 * The real-browser acceptance for the P1 review items: the list leads with the body,
 * the three-step guide folds and is remembered, the detail's actions are split (delete
 * below a divider in the danger colour), and the metrics page draws a real line with a
 * direction sign instead of repeating the KPIs in a table.
 * @module @veren/postiz-bundle/scripts/verify-ui-polish
 */
import { chromium } from 'playwright-core'

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const SHOT = 'docs/evidence/postiz-polish.png'

const checks = []
function check(name, condition, detail = '') {
  checks.push({ name, ok: condition === true })
  console.log(`${condition === true ? 'PASS' : 'FAIL'} ${name}${detail.length > 0 ? ` — ${detail}` : ''}`)
}

/** 主流程 / the walkthrough */
async function main() {
  const entry = process.argv[2]
  if (entry === undefined) throw new Error('用法：node scripts/verify-ui-polish.mjs "http://127.0.0.1:3080/?apiKey=…"')
  const browser = await chromium.launch({ executablePath: EDGE, headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.goto(entry, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  await page.getByText('内容排期', { exact: true }).first().waitFor({ state: 'visible', timeout: 60_000 })
  await page.getByText('内容排期', { exact: true }).first().click()
  await page.locator('h2.pz-title').waitFor({ state: 'visible', timeout: 30_000 })
  await page.waitForTimeout(1200)

  /** 列表：正文是行的第一块，字号更大；时间降到次行 / the list: the body is the row's first block and the moment sits below it */
  const rowOrder = await page.evaluate(() => {
    const row = document.querySelector('button.pz-row')
    if (row === null) return null
    const body = row.querySelector('.pz-row-body')
    const weight = body === null ? '' : getComputedStyle(body).fontWeight
    return { first: row.firstElementChild?.className ?? '', weight, hasBody: body !== null }
  })
  check('the row leads with the body', rowOrder !== null && rowOrder.hasBody && rowOrder.first.includes('pz-row-body'), JSON.stringify(rowOrder))
  check('the body is emphasised', rowOrder !== null && Number(rowOrder.weight) >= 600, rowOrder?.weight ?? '')

  /** 三步上手：可折叠并被记住 / the three-step guide folds and is remembered */
  check('the guide starts open for a new reader', (await page.locator('.pz-guide-step').count()) === 3)
  await page.locator('.pz-guide-toggle').click()
  await page.waitForTimeout(300)
  check('the guide folds into one line', (await page.locator('.pz-guide-step').count()) === 0)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1500)
  /** 刷新后重新进入页面：折叠状态必须仍然记得 / re-enter the page after the reload: the fold must still be remembered */
  await page.getByText('内容排期', { exact: true }).first().waitFor({ state: 'visible', timeout: 60_000 })
  await page.getByText('内容排期', { exact: true }).first().click()
  await page.locator('h2.pz-title').waitFor({ state: 'visible', timeout: 30_000 })
  await page.waitForTimeout(800)
  check('the fold is remembered after a reload', (await page.locator('.pz-guide-step').count()) === 0)
  await page.locator('.pz-guide-toggle').click()
  await page.waitForTimeout(300)
  check('the guide opens again', (await page.locator('.pz-guide-step').count()) === 3)

  /** 详情：改期独占一行，删除在分隔线下方且是危险色 / the detail: reschedule on its own line, delete below a divider in the danger colour */
  await page.locator('button.pz-row').first().click()
  await page.locator('.pz-detail').waitFor({ state: 'visible', timeout: 10_000 })
  const deleteStyle = await page.evaluate(() => {
    const danger = document.querySelector('.pz-detail .pz-danger')
    const primary = document.querySelector('.pz-detail .pz-actions-primary')
    return {
      hasPrimary: primary !== null,
      hasDanger: danger !== null,
      colour: danger === null ? '' : getComputedStyle(danger).color,
      belowDivider: danger === null ? false : danger.closest('.pz-actions-danger') !== null,
    }
  })
  check('reschedule has its own primary row', deleteStyle.hasPrimary)
  check('delete sits below a divider', deleteStyle.hasDanger && deleteStyle.belowDivider)
  check('delete uses the danger colour', /rgb\(2[0-9]{2},\s*[0-9]{2},\s*[0-9]{2}\)/.test(deleteStyle.colour), deleteStyle.colour)
  await page.locator('.pz-detail .pz-danger').first().click()
  await page.waitForTimeout(300)
  check('delete still asks before doing it', (await page.locator('.pz-confirm').count()) === 1)
  await page.getByRole('button', { name: '再想想', exact: true }).click()

  /** 指标：真折线 + 方向符号，没有复读表格 / the metrics: a real line, a direction sign, and no repeated table */
  await page.getByRole('button', { name: '指标', exact: true }).click()
  await page.waitForTimeout(1500)
  const chart = await page.evaluate(() => {
    const svg = document.querySelector('svg.pz-spark')
    const line = svg?.querySelector('polyline')
    const delta = document.querySelector('.pz-kpi-delta')
    return {
      hasSvg: svg !== null,
      points: line?.getAttribute('points')?.split(' ').length ?? 0,
      delta: delta?.textContent ?? '',
      tables: document.querySelectorAll('.pz-table').length,
    }
  })
  check('each KPI draws a real line', chart.hasSvg && chart.points >= 2, `${chart.points} points`)
  check('the change carries a direction sign', /[↑↓→]/.test(chart.delta), chart.delta)
  check('the duplicate table is gone', chart.tables === 0)

  await page.screenshot({ path: SHOT })
  console.log(`SHOT ${SHOT}`)
  check('no page errors', errors.length === 0, errors.slice(0, 2).join(' | '))
  await browser.close()
  const failed = checks.filter((entryCheck) => !entryCheck.ok)
  console.log(`SUMMARY ${checks.length - failed.length}/${checks.length} passed`)
  if (failed.length > 0) process.exitCode = 1
}

await main()
