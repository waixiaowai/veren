/**
 * 媒体页与加载骨架的真机验收（评审 P1/P2）：
 * 空态是"标题 + 一句话 + 步骤"而不是一行字；卡片上大小用人类可读单位（1024 → 1.0 KB）；
 * 删除是右上角图标而不是占一行的灰块；入库表单写明"只登记元数据"；读取中有骨架块。
 * The real-browser acceptance for the media page and the loading skeletons (review
 * P1/P2): the empty state is a title + a sentence + steps rather than one line; the
 * card shows a human size (1024 → 1.0 KB); delete is a corner icon instead of a grey
 * full-width block; the ingest form says it records metadata only; and a read in
 * flight shows skeleton blocks.
 * @module @veren/postiz-bundle/scripts/verify-media
 */
import { chromium } from 'playwright-core'

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const SHOT = 'docs/evidence/postiz-media.png'
const API = '/postiz/api'

const checks = []
function check(name, condition, detail = '') {
  checks.push({ name, ok: condition === true })
  console.log(`${condition === true ? 'PASS' : 'FAIL'} ${name}${detail.length > 0 ? ` — ${detail}` : ''}`)
}

/** 网关调用 / a gateway call */
async function call(base, path, body) {
  const response = await fetch(`${base}${API}${path}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  })
  return await response.json()
}

/** 读媒体库（信封）/ reads the media library (the envelope) */
async function media(base) {
  const parsed = await (await fetch(`${base}${API}/media`)).json()
  if (parsed.ok !== true) throw new Error('media read failed')
  return parsed.data.media
}

/** 主流程 / the walkthrough */
async function main() {
  const entry = process.argv[2]
  if (entry === undefined) throw new Error('用法：node scripts/verify-media.mjs "http://127.0.0.1:3080/?apiKey=…"')
  const base = new URL(entry).origin

  /** 先清空媒体库，空态才可验证；结束时也清掉本次造的素材 / clear the library first so the empty state is reachable, and clean up at the end */
  for (const asset of await media(base)) await call(base, '/media-delete', { mediaId: asset.id })

  const browser = await chromium.launch({ executablePath: EDGE, headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.goto(entry, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  await page.getByText('内容排期', { exact: true }).first().waitFor({ state: 'visible', timeout: 60_000 })
  await page.getByText('内容排期', { exact: true }).first().click()
  await page.locator('h2.pz-title').waitFor({ state: 'visible', timeout: 30_000 })
  await page.waitForTimeout(800)

  /** 读取中的骨架：慢网下不再是"读取中"一行字 / a slow read shows skeleton blocks, not one line of text */
  await page.route('**/postiz/api/media**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1200))
    /** 请求可能已经被撤销（页面切走）；此时继续会抛，忽略即可 / the request may be gone (the page moved on); continuing then throws, so ignore it */
    try { await route.continue() } catch { /* already handled by the unroute below */ }
  })
  await page.getByRole('button', { name: '媒体', exact: true }).click()
  await page.waitForTimeout(400)
  const skeletons = await page.locator('.pz-skeleton-card').count()
  check('a slow read shows card skeletons', skeletons >= 1, String(skeletons))
  await page.waitForTimeout(1600)
  await page.unroute('**/postiz/api/media**')

  const emptyTitle = await page.locator('.pz-state-title').first().innerText().catch(() => '')
  check('the empty state leads with a title', emptyTitle.includes('媒体库'), emptyTitle)
  check('the empty state explains the next step', (await page.locator('.pz-empty-steps').count()) === 1)
  const ingestNote = await page.locator('.pz-ingest .pz-note').innerText().catch(() => '')
  check('the ingest form says it records metadata only', ingestNote.includes('只登记') || ingestNote.includes('metadata only'), ingestNote)

  /** 入库一个 1 KB 素材：卡片应显示 1.0 KB / ingest 1 KB: the card must read 1.0 KB */
  const created = await call(base, '/media', { name: 'verify-cover.png', type: 'image', fileSize: 1024 })
  check('the asset is registered', created.ok === true)
  await page.getByRole('button', { name: '日历', exact: true }).click()
  await page.waitForTimeout(300)
  await page.getByRole('button', { name: '媒体', exact: true }).click()
  await page.waitForTimeout(1600)

  const card = page.locator('.pz-media-card').first()
  check('the asset renders as a card', (await card.count()) === 1)
  const meta = await card.locator('.pz-media-meta').first().innerText()
  check('the size is human readable', meta.includes('1.0 KB'), meta)
  const geometry = await page.evaluate(() => {
    const cardNode = document.querySelector('.pz-media-card')
    const remove = cardNode?.querySelector('.pz-media-remove')
    if (cardNode === null || remove === null || remove === undefined) return null
    const cardBox = cardNode.getBoundingClientRect()
    const removeBox = remove.getBoundingClientRect()
    return {
      removeAtRight: removeBox.right >= cardBox.right - 24,
      removeAboveMiddle: removeBox.top <= cardBox.top + cardBox.height / 2,
      label: remove.getAttribute('aria-label') ?? '',
    }
  })
  check('delete is a corner icon, not a full-width block', geometry !== null && geometry.removeAtRight && geometry.removeAboveMiddle, JSON.stringify(geometry))
  check('the delete control is labelled', geometry !== null && geometry.label.includes('删除'))

  await page.screenshot({ path: SHOT })
  console.log(`SHOT ${SHOT}`)
  check('no page errors', errors.length === 0, errors.slice(0, 2).join(' | '))

  /** 自清 / clean up */
  for (const asset of await media(base)) await call(base, '/media-delete', { mediaId: asset.id })
  await browser.close()
  const failed = checks.filter((entryCheck) => !entryCheck.ok)
  console.log(`SUMMARY ${checks.length - failed.length}/${checks.length} passed`)
  if (failed.length > 0) process.exitCode = 1
}

await main()
