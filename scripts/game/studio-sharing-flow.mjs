/**
 * Real-machine studio sharing loop: the licence owner shares a precise plugin version with a
 * studio, a member sees it in its effective licences, revocation removes it for new runs, and
 * leaving the studio does the same — while the source licence and history stay untouched.
 *
 * 工作室共享真机闭环：授权所有者把精确插件版本共享给工作室，成员在有效授权里看到它，撤销/离开后新运行不再包含，
 * 源授权与历史不受影响。
 *
 * Usage: node scripts/game/studio-sharing-flow.mjs <offer> <version>
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const offer = process.argv[2] ?? '@veren/game-demo-tool'
const version = process.argv[3] ?? '0.2.0'
const API = 'http://127.0.0.1:3080/game/character/api'
const entry = readFileSync('deepseek/.dsh/stable-entry.txt', 'utf8').trim()
const fixture = JSON.parse(readFileSync('artifacts/game-browser/economy-buyer-fixture.json', 'utf8'))
const rawSession = fixture.lastBuyerSession ?? fixture.sessionId
const buyerSession = typeof rawSession === 'string' ? rawSession : rawSession.sessionId
const buyerPerson = fixture.buyer?.personId ?? 'agent_bb014800-c9d5-445c-b6a2-dbcbb91022cc'
const authorPerson = 'agent_b2913013-2506-4184-92a8-902d522f04a3'

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
})
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
const page = await context.newPage()
let authorSession = ''
page.on('request', request => {
  const header = request.headers()['x-game-session']
  if (request.url().includes('/game/character/api/') && header !== undefined) authorSession = header
})
await page.goto(entry, { waitUntil: 'domcontentloaded', timeout: 90_000 })
await page.waitForSelector('style[data-game-panel]', { state: 'attached', timeout: 90_000 })
await page.evaluate(() => {
  const node = [...document.querySelectorAll('button, [role="button"], a')].find(candidate => /^(游戏|game)$/iu.test((candidate.textContent ?? '').trim()))
  node?.click()
})
await page.waitForSelector('.game-panel', { timeout: 30_000 })
await page.waitForTimeout(2_500)
const cookie = (await context.cookies()).map(item => `${item.name}=${item.value}`).join('; ')

async function call(session, method, path, body) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { 'content-type': 'application/json', cookie, 'x-game-session': session },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: response.status, body: JSON.parse(await response.text()) }
}

const licensesOf = async session => {
  const result = await call(session, 'GET', '/licenses')
  return (result.body?.data ?? []).filter(item => item.offerName === offer)
}
const stamp = String(Date.now())
const created = await call(buyerSession, 'POST', '/studios', { name: `Acceptance Studio ${stamp.slice(-5)}`, requestId: `studio-${stamp}` })
const studioId = created.body?.data?.studio?.id ?? created.body?.data?.id ?? ''
console.log('studio ::', created.status, studioId)
const added = await call(buyerSession, 'POST', `/studios/${studioId}/members`, { personId: authorPerson, role: 'reviewer' })
console.log('add member ::', added.status, JSON.stringify(added.body).slice(0, 160))
const shared = await call(buyerSession, 'POST', `/studios/${studioId}/licenses`, { offer, version, requestId: `share-${stamp}-1` })
const sharedAgain = await call(buyerSession, 'POST', `/studios/${studioId}/licenses`, { offer, version, requestId: `share-${stamp}-2` })
const grantId = shared.body?.data?.id ?? shared.body?.data?.grant?.id ?? ''
console.log('share ::', shared.status, sharedAgain.status, 'grant', grantId)
const list = await call(buyerSession, 'GET', `/studios/${studioId}/licenses`)
console.log('grant list ::', list.status, JSON.stringify(list.body).slice(0, 300))
const memberBefore = await licensesOf(authorSession)
console.log('member shared licences ::', JSON.stringify(memberBefore.map(item => ({ version: item.version, sharedFrom: item.sharedFrom }))))
const revoked = await call(buyerSession, 'POST', `/studios/${studioId}/licenses/${grantId}/revoke`, { requestId: `revoke-${stamp}` })
console.log('revoke ::', revoked.status, JSON.stringify(revoked.body).slice(0, 160))
const memberAfterRevoke = await licensesOf(authorSession)
const left = await call(authorSession, 'POST', `/studios/${studioId}/leave`, { requestId: `leave-${stamp}` })
const leftAgain = await call(authorSession, 'POST', `/studios/${studioId}/leave`, { requestId: `leave-again-${stamp}` })
const memberAfterLeave = await licensesOf(authorSession)
const ownerLicenses = await licensesOf(buyerSession)
console.log('after revoke ::', JSON.stringify(memberAfterRevoke.map(item => item.version)))
console.log('leave ::', left.status, JSON.stringify(left.body).slice(0, 120), 'again ::', JSON.stringify(leftAgain.body).slice(0, 120))
console.log('after leave ::', JSON.stringify(memberAfterLeave.map(item => item.version)))
console.log('owner licences intact ::', JSON.stringify(ownerLicenses.map(item => item.version)))
writeFileSync('artifacts/game-browser/studio-sharing.json', JSON.stringify({
  studioId, share: shared.body, shareAgain: sharedAgain.body, list: list.body,
  memberBefore, memberAfterRevoke, memberAfterLeave, revoke: revoked.body, leave: left.body, ownerLicenses,
}, null, 2))
await browser.close()
