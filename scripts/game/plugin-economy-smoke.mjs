#!/usr/bin/env node
/**
 * Plugin-economy smoke: the shortest real-host chain. It reads the live Loader facts
 * through the host's own Remote method, then asks the character service to refresh its
 * plugin drafts and lists them back as the operator. It never invents a draft: when the
 * demo plugin is not installed it says so and reports zero observed drafts.
 *
 * 插件经济冒烟：最短真机链路。先经宿主自己的 Remote 方法读实时 Loader 事实，再让角色服务刷新插件草稿并以
 * operator 身份读回。它绝不编造草稿：demo 插件未安装时明确说明，并报告观察到的草稿为零。
 *
 * Usage:
 *   node scripts/game/plugin-economy-smoke.mjs [--base http://127.0.0.1:3080]
 *     [--home deepseek/.dsh] [--operator local-operator-2026] [--package @veren/game-demo-tool]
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
const HOME = resolve(argOf('home', 'deepseek/.dsh'))
const OPERATOR = argOf('operator', 'local-operator-2026')
const PACKAGE = argOf('package', '@veren/game-demo-tool')
const AUTHORITY = new URL(BASE).host

/** Read the dev home's browser-session signing secret (read-only). 读取 dev home 的浏览器会话签名密钥（只读）。 */
function browserSecret() {
  const lines = readFileSync(resolve(HOME, '.credentials.yaml'), 'utf8').split(/\r?\n/u)
  const start = lines.findIndex(line => line.trim() === 'client-connection/browser-session:')
  if (start === -1) throw new Error('no browser-session record in the dev home')
  for (let index = start; index < lines.length; index += 1) {
    const match = /^\s+secret:\s*(\S+)\s*$/u.exec(lines[index] ?? '')
    if (match?.[1] !== undefined) return Buffer.from(match[1].replaceAll('-', '+').replaceAll('_', '/'), 'base64')
  }
  throw new Error('no secret inside the browser-session record')
}

const b64 = value => Buffer.from(value).toString('base64').replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '')

/** Mint the host browser cookie exactly as the shell signs it. 按外壳规则铸造宿主浏览器 Cookie。 */
function cookieOf() {
  const now = Date.now()
  const body = b64(JSON.stringify({ version: 1, authority: AUTHORITY, issuedAt: now, expiresAt: now + 3_600_000 }))
  const signature = b64(createHmac('sha256', browserSecret()).update(body).digest())
  return `dsh-auth-${b64(createHash('sha256').update(AUTHORITY).digest())}=v1.${body}.${signature}`
}

/** Call one JSON route; a 404/405 is returned as a fact instead of thrown. 调用一个 JSON 路由；404/405 作为事实返回而不是抛出。 */
async function call(path, options = {}) {
  const headers = { ...options.headers }
  const init = { method: options.method ?? 'GET', headers }
  if (options.body !== undefined) {
    headers['content-type'] = 'application/json'
    init.body = JSON.stringify(options.body)
  }
  const response = await fetch(BASE + path, init)
  const text = await response.text()
  let parsed
  try { parsed = JSON.parse(text) } catch { parsed = undefined }
  return { status: response.status, parsed, text }
}

/** Call one Remote endpoint over the host's official HTTP RPC bridge. 经宿主官方 HTTP RPC 桥调用一个 Remote 端点。 */
async function remoteCall(endpoint, payload) {
  const rpcId = `smoke-${String(Date.now())}-${Math.random().toString(16).slice(2)}`
  return await call(`/api/${endpoint}`, {
    method: 'POST', headers: { cookie: cookieOf() },
    body: { type: 'client-request', rpcId, method: endpoint, payload: { args: payload } },
  })
}

/** The operator headers the character API accepts. 角色接口接受的 operator 头。 */
function operatorHeaders() {
  return { 'x-game-token': OPERATOR, cookie: cookieOf() }
}

async function main() {
  console.log(`base=${BASE}  package=${PACKAGE}  operator=${OPERATOR}`)

  const inventory = await remoteCall('pluginInventory/list', {})
  const entries = inventory.parsed?.result?.ok === true ? inventory.parsed.result.value.entries : undefined
  if (entries === undefined) {
    console.error(`pluginInventory/list failed: HTTP ${String(inventory.status)} ${inventory.text.slice(0, 300)}`)
    process.exitCode = 1
    return
  }
  const installed = entries.filter(entry => entry.moduleName === PACKAGE || entry.moduleName.startsWith(`${PACKAGE}/`))
  console.log(`host loader entries: ${String(entries.length)}`)
  if (installed.length === 0) {
    console.log(`observed=${PACKAGE}: NOT INSTALLED (0 drafts expected; nothing is invented)`)
  } else {
    for (const entry of installed) {
      console.log(`observed=${entry.moduleName} enabled=${String(entry.enabled)} fiber=${String(entry.fiberPhase)} entry=${entry.entryId}`)
    }
  }

  const refresh = await call('/game/character/api/plugins/refresh', { method: 'POST', headers: operatorHeaders(), body: {} })
  if (refresh.status === 404 || refresh.status === 405) {
    console.log(`character refresh route: HTTP ${String(refresh.status)} (not wired yet; drafts not refreshed)`)
  } else {
    console.log(`character refresh: HTTP ${String(refresh.status)} ${JSON.stringify(refresh.parsed?.report ?? refresh.parsed ?? refresh.text.slice(0, 300))}`)
  }

  const drafts = await call('/game/character/api/plugins/drafts', { headers: operatorHeaders() })
  const draftRows = Array.isArray(drafts.parsed) ? drafts.parsed : Array.isArray(drafts.parsed?.drafts) ? drafts.parsed.drafts : undefined
  if (draftRows === undefined) {
    console.log(`character drafts: HTTP ${String(drafts.status)} ${drafts.text.slice(0, 300)}`)
  } else if (draftRows.length === 0) {
    console.log('character drafts: 0 observed')
  } else {
    for (const draft of draftRows) {
      console.log(`draft=${String(draft.name ?? draft.offerName ?? '?')} status=${String(draft.status ?? '?')} author=${String(draft.authorPerson ?? '?')}`)
    }
  }

  console.log('next (after the demo plugin is installed and the host restarted): claim then verify, then refresh again')
  console.log('- POST /game/character/api/plugins/' + PACKAGE + '/claims  {requestId, evidence}')
  console.log('- POST /game/character/api/plugins/' + PACKAGE + '/claims/verify  {requestId}')
  console.log('TODO: claim/verify are exercised once the operator claim flow is verified on the stable node.')
}

await main()
