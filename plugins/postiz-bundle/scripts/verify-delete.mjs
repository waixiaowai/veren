/**
 * 删除内容的真机验收：在面板详情里删除一条草稿（详情接口是软删），断言
 * （1）日历里不再出现、（2）成功后详情关闭并给出"历史仍保留"的提示、
 * （3）重复删除同一组会得到 POST_NOT_FOUND（结构化拒绝，不是 500）、
 * （4）删除不会影响同组的其它行（这里每个内容组只有一行，改由"只剩一行时组消失"验证）。
 * 会写数据：创建并删除一条 `draft` 内容，结束后不留行。
 * The real-browser acceptance for deleting content: delete one draft from the panel's
 * detail (the endpoint soft-deletes), then assert it leaves the calendar, the detail
 * closes with a "history stays" note, deleting the same group again answers
 * POST_NOT_FOUND (a structured refusal, not a 500), and the group's rows go away
 * together. It writes: creates and deletes one `draft`, leaving no row behind.
 * @module @veren/postiz-bundle/scripts/verify-delete
 */
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const SHOT = 'docs/evidence/postiz-detail-delete.png'
const API = '/postiz/api'

const checks = []
function check(name, condition, detail = '') {
  checks.push({ name, ok: condition === true })
  console.log(`${condition === true ? 'PASS' : 'FAIL'} ${name}${detail.length > 0 ? ` — ${detail}` : ''}`)
}

/** 网关调用（返回信封，不抛）/ a gateway call (answers the envelope, never throws) */
async function post(base, path, body) {
  const response = await fetch(`${base}${API}${path}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  })
  return { status: response.status, body: await response.json() }
}

/** 读日历 / reads the calendar */
async function calendar(base) {
  const parsed = await (await fetch(`${base}${API}/calendar`)).json()
  if (parsed.ok !== true) throw new Error('calendar read failed')
  return parsed.data
}

/** 主流程 / the walkthrough */
async function main() {
  const entry = process.argv[2]
  if (entry === undefined) throw new Error('用法：node scripts/verify-delete.mjs "http://127.0.0.1:3080/?apiKey=…"')
  const base = new URL(entry).origin
  const channel = (await calendar(base)).channels.find((row) => row.state === 'ACTIVE')
  if (channel === undefined) throw new Error('no active channel')

  const content = `del-e2e-${Date.now().toString().slice(-6)}`
  const submitted = await post(base, '/submit', {
    content, integrationIds: [channel.id], intent: 'draft', publishAt: new Date().toISOString(),
  })
  if (submitted.body.ok !== true) throw new Error(`submit failed: ${JSON.stringify(submitted.body)}`)
  const rootPostId = submitted.body.data.rootPostIds[0]
  console.log(`DRAFT ${submitted.body.data.group}`)

  const browser = await chromium.launch({ executablePath: EDGE, headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.goto(entry, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  await page.getByText('内容排期', { exact: true }).first().waitFor({ state: 'visible', timeout: 60_000 })
  await page.getByText('内容排期', { exact: true }).first().click()
  await page.locator('h2.pz-title').waitFor({ state: 'visible', timeout: 30_000 })
  await page.waitForTimeout(1200)

  /** 按正文找到这一行并打开详情 / find this row by its body and open its detail */
  const row = page.locator('button.pz-row', { hasText: content }).first()
  await row.waitFor({ state: 'visible', timeout: 20_000 })
  await row.click()
  await page.locator('.pz-detail').waitFor({ state: 'visible', timeout: 10_000 })
  check('the row opens a detail card', (await page.locator('.pz-detail').count()) === 1)

  /** 删除要二次确认 / deleting asks twice */
  await page.getByRole('button', { name: '删除这条内容', exact: true }).click()
  check('the delete button asks for confirmation first', (await page.locator('.pz-confirm').count()) === 1)
  mkdirSync(dirname(SHOT), { recursive: true })
  await page.screenshot({ path: SHOT })

  await page.getByRole('button', { name: '确认删除', exact: true }).click()
  await page.waitForTimeout(1200)
  const rowsAfter = (await calendar(base)).rows.filter((row) => row.content === content)
  check('the row leaves the calendar (soft delete)', rowsAfter.length === 0)
  check('the detail closes after a successful delete', (await page.locator('.pz-detail').count()) === 0)
  check('a note says the history is still kept', (await page.locator('.pz-done').allInnerTexts()).some((text) => text.includes('历史')))

  /** 再删同一组：结构化的 POST_NOT_FOUND，不是 500 / deleting the same group again answers POST_NOT_FOUND, not a 500 */
  const again = await post(base, '/post-delete', { rootPostId })
  check('deleting an already deleted group answers POST_NOT_FOUND', again.status === 404 && again.body.ok === false && again.body.error.code === 'POST_NOT_FOUND',
    `${again.status} ${JSON.stringify(again.body.error ?? {})}`)
  check('a delete without a root id is a validation refusal, not a crash', (await post(base, '/post-delete', {})).status === 422)
  check('no page errors', errors.length === 0, errors.slice(0, 2).join(' | '))

  console.log(`SHOT ${SHOT}`)
  await browser.close()
  const failed = checks.filter((entryCheck) => !entryCheck.ok)
  console.log(`SUMMARY ${checks.length - failed.length}/${checks.length} passed`)
  if (failed.length > 0) process.exitCode = 1
}

await main()
