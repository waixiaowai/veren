/**
 * 新建内容与"本地时间"的真机验收（评审 P0-4/P0-5）：
 * 弹窗里正文够大、发布时间是**日期时间选择器**（不用手打 ISO）、快捷项可一键填、
 * 备注行同时说明本地时区与网关收到的 UTC；列表与详情用本地相对时间（今天/明天/周几）
 * 并把 UTC 放在次行。
 * The real-browser acceptance for composing and for local time (review P0-4/P0-5):
 * the body is big enough, the publish moment is a **date-time picker** (no ISO
 * typing), the quick chips fill it in one click, and the note names both the local
 * zone and the UTC the gateway receives; the list and detail read local relative time
 * (today / tomorrow / weekday) with UTC on the second line.
 * @module @veren/postiz-bundle/scripts/verify-compose
 */
import { chromium } from 'playwright-core'

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const API = '/postiz/api'
const SHOT = 'docs/evidence/postiz-compose.png'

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

/** 主流程 / the walkthrough */
async function main() {
  const entry = process.argv[2]
  if (entry === undefined) throw new Error('用法：node scripts/verify-compose.mjs "http://127.0.0.1:3080/?apiKey=…"')
  const base = new URL(entry).origin
  const content = `compose-e2e-${Date.now().toString().slice(-6)}`
  const browser = await chromium.launch({ executablePath: EDGE, headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.goto(entry, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  await page.getByText('内容排期', { exact: true }).first().waitFor({ state: 'visible', timeout: 60_000 })
  await page.getByText('内容排期', { exact: true }).first().click()
  await page.locator('h2.pz-title').waitFor({ state: 'visible', timeout: 30_000 })
  await page.waitForTimeout(1000)

  /** 列表：本地相对时间 + UTC 次行 / the list: local relative time with UTC beneath */
  const firstMoment = page.locator('.pz-row .pz-moment').first()
  const listCopy = await firstMoment.innerText()
  check('the list reads a local moment (relative, or an absolute local date when older)', /今天|明天|昨天|周[一二三四五六日]|\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(listCopy), listCopy.replace(/\n/g, ' · '))
  check('the list keeps UTC as the second line', /UTC \d{2}:\d{2}/.test(await firstMoment.locator('.pz-moment-sub').innerText()))

  await page.getByRole('button', { name: '新建内容', exact: true }).click()
  await page.locator('.pz-dialog').waitFor({ state: 'visible', timeout: 10_000 })
  const bodyBox = await page.locator('.pz-field-textarea').boundingBox()
  check('the body is tall enough for a real post', (bodyBox?.height ?? 0) >= 150, `${Math.round(bodyBox?.height ?? 0)}px`)
  const momentInput = page.locator('input[type="datetime-local"]')
  check('the moment is a date-time picker, not a text field', (await momentInput.count()) === 1)
  check('the ISO field is gone', (await page.locator('.pz-dialog input[placeholder*="YYYY-MM-DD"]').count()) === 0)

  /** 快捷项一键填 / a quick chip fills it in one click */
  await page.getByRole('button', { name: '明天 9:00', exact: true }).click()
  await page.waitForTimeout(300)
  const picked = await momentInput.inputValue()
  check('the quick chip fills tomorrow at nine local', /T09:00$/.test(picked), picked)
  check('the note names the zone and the UTC the gateway gets', /UTC \d{2}:\d{2}/.test(await page.locator('.pz-dialog .pz-note').last().innerText()))

  await page.locator('.pz-field-textarea').fill(content)
  await page.locator('.pz-dialog .pz-check-input').first().check()
  /** 草稿会忽略时刻（按"现在"存），所以这里选"排期"来验证时刻真的被采用 / a draft ignores the moment (stored as "now"), so pick "schedule" to prove the picked moment is used */
  await page.locator('.pz-field-select').selectOption('schedule')
  await page.getByRole('button', { name: '提交', exact: true }).click()
  await page.waitForTimeout(1500)
  check('the submit succeeds and the dialog closes', (await page.locator('.pz-dialog').count()) === 0)
  const expectedMs = new Date(picked).getTime()
  const created = (await (await fetch(`${base}${API}/calendar`)).json()).data.rows.find((row) => row.content === content)
  check('the gateway stored the picked local moment as that exact UTC instant',
    created !== undefined && Date.parse(created.publishAtUtc) === expectedMs, `${created?.publishAtUtc ?? 'missing'} vs ${new Date(expectedMs).toISOString()}`)

  await page.waitForTimeout(300)
  check('no page errors', errors.length === 0, errors.slice(0, 2).join(' | '))
  await page.screenshot({ path: SHOT })
  console.log(`SHOT ${SHOT}`)

  /** 自清 / clean up */
  if (created !== undefined) await call(base, '/post-delete', { rootPostId: created.id })
  await browser.close()
  const failed = checks.filter((entryCheck) => !entryCheck.ok)
  console.log(`SUMMARY ${checks.length - failed.length}/${checks.length} passed`)
  if (failed.length > 0) process.exitCode = 1
}

await main()
