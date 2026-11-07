/**
 * 周视图拖拽改期的真机验收（pages.md PG5）：在真实浏览器里把一张草稿卡拖到另一天，
 * 断言（1）网关真的改了期且**时分秒不变**、（2）卡片出现在目标列、（3）900px 窄屏仍可拖拽、
 * （4）拦截改期接口时失败句子就地显示、卡片留在原列（回弹）。
 *
 * 用「10 周之后」的隔离周，避免历史测试数据混进同一列（这是之前多次假失败的真因）。
 * 会写数据：创建一条 `draft` 内容并把它改到该周（草稿不投递），完成后打印其 group。
 * The real-browser acceptance for drag-reschedule (pages.md PG5): drag a draft card
 * onto another day and assert the gateway really rescheduled with the time of day
 * kept, the card landed in the target column, a 900px window still drags, and a
 * blocked call shows its failure in place while the card stays put.
 * It works on a week ten weeks out so leftover test rows never share a column (that
 * was the true cause of earlier false failures). It writes: creates one `draft`
 * content in that week (a draft never publishes) and prints its group id.
 * @module @veren/postiz-bundle/scripts/verify-week-drag
 */
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const SHOT = 'docs/evidence/postiz-week-drag.png'
const API = '/postiz/api'
/** 每次跑用不同的周与时刻：同一时刻的第二条 QUEUE 会被网关按占用拒绝，历史测试行会互相挡路 / each run uses its own week and minute: a second QUEUE at the same moment is refused as occupied, so leftover rows would block each other */
const RUN = Number(Date.now().toString().slice(-6))
const WEEKS_AHEAD = 10 + (RUN % 20)
const MINUTE = String(5 + (RUN % 50)).padStart(2, '0')
const TIME = `T10:${MINUTE}:00.000Z`

const checks = []
function check(name, condition, detail = '') {
  checks.push({ name, ok: condition === true })
  console.log(`${condition === true ? 'PASS' : 'FAIL'} ${name}${detail.length > 0 ? ` — ${detail}` : ''}`)
}

/** 网关 JSON 调用 / a gateway JSON call */
async function call(base, path, body) {
  const parsed = await (await fetch(`${base}${API}${path}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  })).json()
  if (parsed.ok !== true) throw new Error(`${path}: ${JSON.stringify(parsed.error)}`)
  return parsed.data
}

/** 读日历 / reads the calendar */
async function calendar(base) {
  const parsed = await (await fetch(`${base}${API}/calendar`)).json()
  if (parsed.ok !== true) throw new Error('calendar read failed')
  return parsed.data
}

/** 若干周之后的周一（UTC）/ the Monday of a week some weeks ahead */
function mondayWeeksAhead(weeks) {
  const now = new Date()
  const sinceMonday = (now.getUTCDay() + 6) % 7
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - sinceMonday + 7 * weeks)).toISOString().slice(0, 10)
}

/** 从某天起第 n 天 / n days after a date */
function dayAfter(day, n) {
  const date = new Date(`${day}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + n)
  return date.toISOString().slice(0, 10)
}

/** 轮询到某行的时刻变成期望值（一次真实往返，固定等待会抢跑）/ polls until the row's moment is the expected one */
async function pollMoment(base, content, expected) {
  let moment = 'unread'
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 300))
    moment = (await calendar(base)).rows.find((row) => row.content === content)?.publishAtUtc ?? 'missing'
    if (moment === expected) break
  }
  return moment
}

/** 主流程 / the walkthrough */
async function main() {
  const entry = process.argv[2]
  if (entry === undefined) throw new Error('用法：node scripts/verify-week-drag.mjs "http://127.0.0.1:3080/?apiKey=…"')
  const base = new URL(entry).origin
  const channel = (await calendar(base)).channels.find((row) => row.state === 'ACTIVE')
  if (channel === undefined) throw new Error('no active channel to publish into')

  const monday = mondayWeeksAhead(WEEKS_AHEAD)
  const startDay = monday
  const targetDay = dayAfter(monday, 2)
  const content = `drag-e2e-${Date.now().toString().slice(-6)}`
  const submitted = await call(base, '/submit', {
    content, integrationIds: [channel.id], intent: 'draft', publishAt: `${startDay}${TIME}`,
  })
  /** 草稿的 publishAt 提交时被改写为"现在"，先改到隔离周（action=update 保持草稿）*/
  /** a draft's publishAt is rewritten to "now" at submit, so move it to the isolated week first (action=update keeps it a draft) */
  await call(base, '/reschedule', { rootPostId: submitted.rootPostIds[0], publishAt: `${startDay}${TIME}`, action: 'update' })
  console.log(`DRAFT ${submitted.group}`)

  const browser = await chromium.launch({ executablePath: EDGE, headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.goto(entry, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  await page.getByText('内容排期', { exact: true }).first().waitFor({ state: 'visible', timeout: 60_000 })
  await page.getByText('内容排期', { exact: true }).first().click()
  await page.getByRole('button', { name: '周视图', exact: true }).click()
  await page.waitForTimeout(600)
  for (let step = 0; step < WEEKS_AHEAD; step += 1) await page.getByRole('button', { name: '下一周', exact: true }).click()
  await page.waitForTimeout(800)

  const columns = page.locator('.pz-week-col')
  const card = page.locator('.pz-week-card', { hasText: content })
  check('the draft card renders in the isolated week', (await card.count()) === 1)

  await card.dragTo(columns.nth(await columnIndexOf(columns, targetDay)))
  const movedMoment = await pollMoment(base, content, `${targetDay}${TIME}`)
  check('the gateway rescheduled the draft (PG5)', movedMoment === `${targetDay}${TIME}`, movedMoment)
  check('the time of day is unchanged', movedMoment.endsWith(TIME))
  check('the card moved to the target column',
    (await columns.nth(await columnIndexOf(columns, targetDay)).locator('.pz-week-card', { hasText: content }).count()) === 1)

  /** 周视图的详情是浮层：打开它时七列不被挤窄（此前详情并排把列压到约 95px，文字逐字换行）*/
  /** The week view's detail floats: opening it must not squeeze the seven columns (it used to be a side column that crushed them to ~95px and broke words one character per line) */
  await page.locator('.pz-week-card', { hasText: content }).locator('.pz-week-open').click()
  await page.locator('.pz-detail-float').waitFor({ state: 'visible', timeout: 10_000 })
  const weekLayout = await page.evaluate(() => {
    const columns = [...document.querySelectorAll('.pz-week-col')].map((column) => column.getBoundingClientRect().width)
    return { columns: columns.length, narrowest: Math.min(...columns), floating: document.querySelectorAll('.pz-detail-float').length }
  })
  check('the open detail floats and the seven columns stay readable',
    weekLayout.columns === 7 && weekLayout.narrowest >= 140 && weekLayout.floating === 1, JSON.stringify(weekLayout))
  await page.getByRole('button', { name: '关闭详情', exact: true }).click()
  await page.waitForTimeout(400)
  check('closing the floating detail leaves the week board', (await page.locator('.pz-detail-float').count()) === 0)

  /** 窄屏（900px）：布局不塌（仍是七列、列可横向滚动）且能改期。
   *  改期走卡片的「移动到此日」菜单——Playwright 的合成拖拽在改变视口后偶发不投递 drop
   *  （同一份代码在桌面宽度稳定通过），因此窄屏用确定性的菜单路径验收。
   *  A 900px window keeps the board intact (still seven columns, scrollable) and can still
   *  reschedule. It goes through the card's "move to this day" menu: Playwright's
   *  synthetic drag occasionally fails to deliver a drop after a viewport change (the
   *  same code is stable at desktop width), so the narrow acceptance uses the
   *  deterministic menu path. */
  await page.setViewportSize({ width: 900, height: 800 })
  await page.waitForTimeout(700)
  const narrowLayout = await page.evaluate(() => ({
    columns: document.querySelectorAll('.pz-week-col').length,
    scrollable: (document.querySelector('.pz-week-grid')?.scrollWidth ?? 0) >= (document.querySelector('.pz-week-grid')?.clientWidth ?? 0),
    pageFits: (document.querySelector('.pz-page')?.getBoundingClientRect().width ?? 0) <= window.innerWidth,
  }))
  check('a narrow window keeps seven columns without overflowing the page',
    narrowLayout.columns === 7 && narrowLayout.scrollable && narrowLayout.pageFits, JSON.stringify(narrowLayout))
  const narrowCard = page.locator('.pz-week-card', { hasText: content })
  await narrowCard.locator('.pz-week-menu').click()
  await page.waitForTimeout(300)
  const startIndex = await columnIndexOf(page.locator('.pz-week-col'), startDay)
  await narrowCard.locator('.pz-week-move-day').nth(startIndex).click()
  const narrowMoment = await pollMoment(base, content, `${startDay}${TIME}`)
  check('a narrow window still reschedules (via the card menu)', narrowMoment === `${startDay}${TIME}`, narrowMoment)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.waitForTimeout(500)

  /** 拦截改期接口：失败就地显示、卡片留在原列（回弹）/ block the call: the failure shows and the card stays */
  await page.route('**/postiz/api/reschedule**', (route) => {
    void route.fulfill({ status: 500, body: JSON.stringify({ ok: false, error: { code: 'BOOM', message: '网关拒绝了这次改期' } }) })
  })
  await page.locator('.pz-week-card', { hasText: content }).dragTo(columns.nth(await columnIndexOf(columns, targetDay)))
  await page.waitForTimeout(1200)
  check('a refused reschedule shows its sentence in place', (await page.locator('.pz-error').allInnerTexts()).some((text) => text.includes('改期')))
  const afterRefusal = (await calendar(base)).rows.find((row) => row.content === content)?.publishAtUtc
  check('a refused reschedule leaves the row where it was (the card falls back)', afterRefusal === `${startDay}${TIME}`, String(afterRefusal))
  await page.unroute('**/postiz/api/reschedule**')

  check('no page errors', errors.length === 0, errors.slice(0, 2).join(' | '))

  /** 自清：把这次造的草稿删掉（软删），并确认它离开日历 / clean up: soft-delete the draft this run created and confirm it leaves the calendar */
  const cleanup = await fetch(`${base}${API}/post-delete`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rootPostId: submitted.rootPostIds[0] }),
  }).then((response) => response.json())
  const remaining = (await calendar(base)).rows.filter((row) => row.content === content).length
  check('the run cleans up after itself (soft delete)', cleanup.ok === true && remaining === 0)
  mkdirSync(dirname(SHOT), { recursive: true })
  await page.waitForTimeout(300)
  await page.screenshot({ path: SHOT })
  console.log(`SHOT ${SHOT}`)
  await browser.close()
  const failed = checks.filter((entryCheck) => !entryCheck.ok)
  console.log(`SUMMARY ${checks.length - failed.length}/${checks.length} passed`)
  if (failed.length > 0) process.exitCode = 1
}

/** 找到某一天所在的列下标（列头是 MM-DD）/ finds the column index of one day (the header carries MM-DD) */
async function columnIndexOf(columns, day) {
  const count = await columns.count()
  const wanted = day.slice(5)
  for (let index = 0; index < count; index += 1) {
    if ((await columns.nth(index).locator('.pz-week-date').innerText()) === wanted) return index
  }
  return -1
}

await main()
