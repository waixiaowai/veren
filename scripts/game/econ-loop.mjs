/**
 * Live economy-loop driver: as the operator plane, create one character, buy and equip
 * the real tool items, then read the derived plan so the effects of equipment and
 * skills are visible before any work runs.
 *
 * 真机经济闭环驱动：以操作者身份创建角色、购买并装备真实工具，再读推导出的执行计划，让装备与技能的效果在工作
 * 运行前就可见。
 *
 * Usage: node scripts/game/econ-loop.mjs <personId> [equipmentKey ...]
 */
import { createHash, createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'

const BASE = 'http://127.0.0.1:3080'
const AUTHORITY = new URL(BASE).host
const OPERATOR = 'local-operator-2026'
const [personId, ...keys] = process.argv.slice(2)
if (!personId) throw new Error('person id is required')
const equipmentKeys = keys.length > 0 ? keys : ['basic-hammer', 'field-notebook']

/** Read the host browser-session signing secret from the dev home. */
function browserSecret() {
  const lines = readFileSync('deepseek/.dsh/.credentials.yaml', 'utf8').split(/\r?\n/)
  const start = lines.findIndex(line => line.trim() === 'client-connection/browser-session:')
  for (let index = start; index < lines.length; index += 1) {
    const match = /^\s+secret:\s*(\S+)\s*$/u.exec(lines[index] ?? '')
    if (match) return Buffer.from(match[1].replaceAll('-', '+').replaceAll('_', '/'), 'base64')
  }
  throw new Error('no browser-session secret')
}

const b64 = value => Buffer.from(value).toString('base64').replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '')
const secret = browserSecret()
const body = b64(JSON.stringify({ version: 1, authority: AUTHORITY, issuedAt: Date.now(), expiresAt: Date.now() + 3_600_000 }))
const cookie = `dsh-auth-${b64(createHash('sha256').update(AUTHORITY).digest())}=v1.${body}.${b64(createHmac('sha256', secret).update(body).digest())}`

/** Call one route through the operator plane and return the parsed envelope. */
async function call(path, { method = 'GET', body: payload, target = personId } = {}) {
  const headers = { 'x-game-token': OPERATOR, cookie }
  if (target !== '') headers['x-game-operator-target'] = target
  const init = { method, headers }
  if (payload !== undefined) {
    headers['content-type'] = 'application/json'
    init.body = JSON.stringify(payload)
  }
  const response = await fetch(BASE + path, init)
  const parsed = await response.json()
  console.log(`${method} ${path} -> ${String(response.status)} ${JSON.stringify(parsed).slice(0, 420)}`)
  return { status: response.status, body: parsed }
}

const base = `/game/character/api/characters/${encodeURIComponent(personId)}`
await call('/game/character/api/characters', {
  method: 'POST', body: { personId, profession: 'researcher', requestId: `create-${personId}` },
})
for (const key of equipmentKeys) {
  const bought = await call(`${base}/buy-equipment`, { method: 'POST', body: { key, requestId: `buy-${key}-${personId}` } })
  const itemId = bought.body?.data?.owned?.id
  if (typeof itemId === 'string' && itemId !== '') {
    await call(`${base}/equip`, { method: 'POST', body: { itemId } })
  }
}
await call(`${base}/plan`)
await call(`${base}/owned-equipment`)
