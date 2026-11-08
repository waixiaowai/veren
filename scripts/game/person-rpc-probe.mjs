/**
 * Probe the host's agent-person RPC through the browser session: it finds the endpoint the
 * web client uses, lists persons, and (when a session id is given) attempts an explicit
 * person binding so the acceptance can act as a second person from a second session.
 *
 * 通过浏览器会话探测宿主 agent-person RPC：找到 Web 客户端使用的端点、列出人物，并在给了会话 id 时尝试显式绑定，
 * 好让验收能从第二个会话以第二个人物行动。
 *
 * Usage: node scripts/game/person-rpc-probe.mjs [sessionId]
 */
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const entry = readFileSync('deepseek/.dsh/stable-entry.txt', 'utf8').trim()
const targetSession = process.argv[2] ?? ''
const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
})
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
const page = await context.newPage()
await page.goto(entry, { waitUntil: 'domcontentloaded', timeout: 90_000 })
await page.waitForSelector('style[data-game-panel]', { state: 'attached', timeout: 90_000 })
const cookies = (await context.cookies()).map(item => `${item.name}=${item.value}`).join('; ')

async function rpc(endpoint, args) {
  const response = await fetch(`http://127.0.0.1:3080/api/${endpoint}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: cookies },
    body: JSON.stringify({ type: 'client-request', rpcId: `probe-${String(Date.now())}-${String(Math.random()).slice(2, 8)}`, method: endpoint, payload: { args } }),
  })
  return { status: response.status, body: (await response.text()).slice(0, 700) }
}

for (const endpoint of ['agentPerson/list', 'agent-person/list', 'persons/list', 'personAgent/list']) {
  console.log(endpoint, '->', JSON.stringify(await rpc(endpoint, {})))
}
if (targetSession !== '') {
  for (const endpoint of ['agentPerson/bind', 'agent-person/bind']) {
    console.log(endpoint, '->', JSON.stringify(await rpc(endpoint, { sessionId: targetSession, personId: 'agent_f7065a10-362e-47b3-8a93-855180e32893', professionId: 'researcher' })))
  }
}
await browser.close()
