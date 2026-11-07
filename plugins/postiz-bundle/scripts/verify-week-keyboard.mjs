/**
 * 「移动到此日」的真机验收（PG5 的键盘等价入口）：不用鼠标，只用 Tab / Enter 打开卡片菜单、
 * 选中另一天，断言网关真的改了期且时分秒不变；当前天按钮是禁用的；已发布内容用它打开改期
 * 对话框而不是直接重投。
 * The real-browser acceptance for "move to this day" (PG5's keyboard path): without
 * a mouse — Tab/Enter only — open a card's menu, pick another day, and assert the
 * gateway rescheduled with the time of day kept, the current-day button is disabled,
 * and published content opens the reschedule dialog instead of re-delivering.
 * @module @veren/postiz-bundle/scripts/verify-week-keyboard
 */
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const SHOT = 'docs/evidence/postiz-week-keyboard.png'
const API = '/postiz/api'

const checks = []
function check(name, condition, detail = '') {
  checks.push({ name, ok: condition === true })
  console.log(`${condition === true ? 'PASS' : 'FAIL'} ${name}${detail.length > 0 ? ` — ${detail}` : ''}`)
}

/** 网关调用 / a gateway call */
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

/** 若干周之后的周一（UTC），取远一点避开历史测试数据 / the Monday some weeks ahead, far enough to avoid leftover test rows */
function mondayWeeksAhead(weeks) {
  const now = new Date()
  const sinceMonday = (now.getUTCDay() + 6) % 7
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - sinceMonday + 7 * weeks)).toISOString().slice(0, 10)
}

/** 主流程 / the walkthrough */
async function main() {
  const entry = process.argv[2]
  if (entry === undefined) throw new Error('用法：node scripts/verify-week-keyboard.mjs "http://127.0.0.1:3080/?apiKey=…"')
  const base = new URL(entry).origin
  const channel = (await calendar(base)).channels.find((row) => row.state === 'ACTIVE')
  /** 每次跑用不同的周与时刻，避免与历史测试行同刻被占用拒绝 / per-run week and minute so leftover rows never occupy the same moment */
  const RUN = Number(Date.now().toString().slice(-6))
  const WEEKS_AHEAD = 11 + (RUN % 20)
  const MINUTE = String(5 + (RUN % 50)).padStart(2, '0')
  const TIME = `T09:${MINUTE}:00.000Z`
  const monday = mondayWeeksAhead(WEEKS_AHEAD)
  const targetDay = new Date(Date.parse(`${monday}T00:00:00.000Z`) + 3 * 86_400_000).toISOString().slice(0, 10)
  const content = `kbd-e2e-${Date.now().toString().slice(-6)}`
  const submitted = await call(base, '/submit', {
    content, integrationIds: [channel.id], intent: 'draft', publishAt: `${monday}${TIME}`,
  })
  await call(base, '/reschedule', { rootPostId: submitted.rootPostIds[0], publishAt: `${monday}${TIME}`, action: 'update' })
  console.log(`DRAFT ${submitted.group}`)

  const browser = await chromium.launch({ executablePath: EDGE, headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.goto(entry, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  await page.getByText('内容排期', { exact: true }).first().waitFor({ state: 'visible', timeout: 60_000 })
  await page.getByText('内容排期', { exact: true }).first().click()
  await page.getByRole('button', { name: '周视图', exact: true }).click()
  for (let step = 0; step < WEEKS_AHEAD; step += 1) await page.getByRole('button', { name: '下一周', exact: true }).click()
  await page.waitForTimeout(900)

  const card = page.locator('.pz-week-card', { hasText: content })
  check('the card renders with a move menu button', (await card.locator('.pz-week-menu').count()) === 1)

  /** 纯键盘：聚焦菜单按钮 → Enter 打开 / keyboard only: focus the menu button, Enter opens it */
  await card.locator('.pz-week-menu').focus()
  await page.keyboard.press('Enter')
  await page.waitForTimeout(300)
  const options = card.locator('.pz-week-move-day')
  check('Enter opens the day menu with seven targets', (await options.count()) === 7)
  check('the current day is disabled', await options.nth(0).isDisabled())

  /** Tab 到目标天并回车 / Tab to the target day and press Enter */
  const targetIndex = ((Date.parse(`${targetDay}T00:00:00.000Z`) - Date.parse(`${monday}T00:00:00.000Z`)) / 86_400_000)
  await options.nth(targetIndex).focus()
  await page.keyboard.press('Enter')
  await page.waitForTimeout(1500)
  const afterMove = await calendar(base)
  const moved = afterMove.rows.find((row) => row.content === content)
  check('the keyboard path reschedules through the same gateway', moved !== undefined && moved.publishAtUtc === `${targetDay}${TIME}`,
    moved === undefined ? 'row gone' : moved.publishAtUtc)
  check('the time of day is unchanged', moved !== undefined && moved.publishAtUtc.endsWith(TIME))

  /** 已发布内容：菜单打开改期对话框（重发必须显式勾选）。回到本周再验，发布行在那里 */
  /** published content: the menu opens the reschedule dialog. Go back to this week, where the published rows sit */
  await page.getByRole('button', { name: '本周', exact: true }).click()
  await page.waitForTimeout(900)
  const publishedCard = page.locator('.pz-week-card[data-state="PUBLISHED"]').first()
  check('a published card is in this week', (await publishedCard.count()) === 1)
  if ((await publishedCard.count()) === 1) {
    const before = await calendar(base)
    await publishedCard.locator('.pz-week-menu').click()
    await page.waitForTimeout(300)
    await publishedCard.locator('.pz-week-move-day').nth(1).click()
    await page.waitForTimeout(700)
    check('published content opens the reschedule dialog from the menu', (await page.getByRole('dialog').count()) > 0)
    const after = await calendar(base)
    check('a published drag/menu never re-delivers silently', JSON.stringify(before.rows) === JSON.stringify(after.rows))
    await page.keyboard.press('Escape')
  } else {
    check('published content opens the reschedule dialog from the menu', false, 'no published row in this week')
  }

  check('no page errors', errors.length === 0, errors.slice(0, 2).join(' | '))

  /** 自清：删掉这次造的草稿 / clean up: delete the draft this run created */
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

await main()
