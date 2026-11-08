/**
 * Live identity probe against the stable node: mints the same host browser cookie the
 * shell signs, then asks the running game API who the caller is. It proves the write
 * path accepts only the host-authenticated browser session whose agent session the
 * host bound a person to.
 *
 * 针对稳定节点的真机身份探针：按外壳同样规则铸造宿主浏览器 Cookie，再问运行中的游戏接口"我是谁"。
 * 它证明写入路径只接受宿主已认证、且宿主已给该 agent 会话绑定人物的浏览器会话。
 *
 * Usage: node scripts/game/identity-probe.mjs [--base http://127.0.0.1:3080] [--session <id>]
 */
import { createHash, createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const args = process.argv.slice(2)
const argOf = (name, fallback) => {
  const at = args.indexOf(`--${name}`)
  return at === -1 ? fallback : args[at + 1]
}

const BASE = argOf('base', 'http://127.0.0.1:3080')
const OPERATOR = argOf('operator', '')
const SESSION = argOf('session', '')
const AUTHORITY = new URL(BASE).host

/** Read the host browser-session signing secret out of the dev home's credential copy. */
function browserSecret() {
  const file = resolve('deepseek/.dsh/.credentials.yaml')
  const lines = readFileSync(file, 'utf8').split(/\r?\n/)
  const start = lines.findIndex(line => line.trim() === 'client-connection/browser-session:')
  if (start === -1) throw new Error('no client-connection/browser-session record')
  for (let index = start; index < lines.length; index += 1) {
    const match = /^\s+secret:\s*(\S+)\s*$/u.exec(lines[index] ?? '')
    if (match) return Buffer.from(match[1].replaceAll('-', '+').replaceAll('_', '/'), 'base64')
  }
  throw new Error('no secret inside the browser-session record')
}

const b64 = value => Buffer.from(value).toString('base64').replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '')

/** Mint one host cookie exactly as the shell signs it. */
function cookieHeader(secret) {
  const now = Date.now()
  const body = b64(JSON.stringify({ version: 1, authority: AUTHORITY, issuedAt: now, expiresAt: now + 3_600_000 }))
  const value = `v1.${body}.${b64(createHmac('sha256', secret).update(body).digest())}`
  return `dsh-auth-${b64(createHash('sha256').update(AUTHORITY).digest())}=${value}`
}

/** Call one route and print the status plus the structured body. */
async function call(path, { method = 'GET', headers = {}, body } = {}) {
  const init = { method, headers }
  if (body !== undefined) {
    headers['content-type'] = 'application/json'
    init.body = JSON.stringify(body)
  }
  const response = await fetch(BASE + path, init)
  const text = await response.text()
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    parsed = { raw: text.slice(0, 200) }
  }
  console.log(`${method} ${path} -> ${String(response.status)} ${JSON.stringify(parsed).slice(0, 420)}`)
  return { status: response.status, body: parsed }
}

const secret = browserSecret()
const cookie = cookieHeader(secret)
const forged = cookieHeader(Buffer.alloc(32, 9))
console.log(`authority=${AUTHORITY} session=${SESSION === '' ? '(none)' : SESSION} operator=${OPERATOR === '' ? '(none)' : 'set'}`)

await call('/game/character/api/catalog')
await call('/game/character/api/session')
await call('/game/character/api/session', { headers: { cookie } })
if (SESSION !== '') {
  await call('/game/character/api/session', { headers: { cookie, 'x-game-session': SESSION } })
  await call('/game/character/api/session', { headers: { cookie, 'x-game-session': SESSION, 'x-game-person': 'agent_forged' } })
  await call('/game/character/api/characters', { headers: { cookie, 'x-game-session': SESSION } })
  await call(`/game/character/api/characters/${encodeURIComponent('agent_forged')}/wallet`, { headers: { cookie, 'x-game-session': SESSION } })
}
await call('/game/character/api/session', { headers: { cookie: forged, 'x-game-session': SESSION } })
await call('/game/character/api/session', { headers: { cookie, 'x-game-session': 'session_never_bound' } })
await call('/game/character/api/characters', {
  method: 'POST',
  headers: { cookie, 'x-game-session': SESSION, 'x-game-person': 'agent_forged' },
  body: { profession: 'researcher', requestId: `probe-${String(Date.now())}` },
})
if (SESSION !== '') {
  const principal = await call('/game/character/api/session', { headers: { cookie, 'x-game-session': SESSION } })
  const personId = principal.body?.data?.principal?.personId ?? ''
  console.log(`resolved personId=${personId}`)
  await call('/game/character/api/characters', {
    method: 'POST',
    headers: { cookie, 'x-game-session': SESSION },
    body: { requestId: `probe-create-${String(Date.now())}` },
  })
  await call('/game/character/api/characters', { headers: { cookie, 'x-game-session': SESSION } })
  await call('/game/character/api/characters/' + encodeURIComponent(personId) + '/wallet', { headers: { cookie, 'x-game-session': SESSION } })
}
if (OPERATOR !== '') {
  await call('/game/character/api/session', { headers: { 'x-game-token': OPERATOR, 'x-game-operator-target': 'agent_probe_target' } })
}
