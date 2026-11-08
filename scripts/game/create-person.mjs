/**
 * Live person-creation probe: create one agent-person through the host gateway, so a
 * fresh character can walk the whole economy loop with clean state.
 * 真机建人探针：经宿主 gateway 创建一个 agent-person，让新角色能带着干净状态走完整经济闭环。
 *
 * Usage: node scripts/game/create-person.mjs --name <name> --profession researcher
 */
import { createHash, createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'

const BASE = 'http://127.0.0.1:3080'
const AUTHORITY = new URL(BASE).host
const args = process.argv.slice(2)
const argOf = (name, fallback) => {
  const at = args.indexOf(`--${name}`)
  return at === -1 ? fallback : args[at + 1]
}
const NAME = argOf('name', `Probe ${String(Date.now())}`)
const PROFESSION = argOf('profession', 'researcher')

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
const body = b64(JSON.stringify({ version: 1, authority: AUTHORITY, issuedAt: Date.now(), expiresAt: Date.now() + 3_600_000 }))
const secret = browserSecret()
const cookie = `dsh-auth-${b64(createHash('sha256').update(AUTHORITY).digest())}=v1.${body}.${b64(createHmac('sha256', secret).update(body).digest())}`
const entry = readFileSync('deepseek/.dsh/stable-entry.txt', 'utf8')
const apiKey = (entry.split('apiKey=')[1] ?? '').trim()

const envelope = {
  type: 'client-request',
  rpcId: `probe-${String(Date.now())}`,
  namespace: 'agent-person',
  method: 'agent-person/create',
  payload: { args: { request: { name: NAME, professions: [PROFESSION], primaryProfession: PROFESSION } } },
}
const response = await fetch(`${BASE}/api/agent-person/create?apiKey=${apiKey}`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', cookie },
  body: JSON.stringify(envelope),
})
console.log(`create -> ${String(response.status)} ${(await response.text()).slice(0, 700)}`)

const listEnvelope = {
  type: 'client-request',
  rpcId: `probe-list-${String(Date.now())}`,
  namespace: 'agent-person',
  method: 'agent-person/list',
  payload: { args: { request: {} } },
}
const listed = await fetch(`${BASE}/api/agent-person/list?apiKey=${apiKey}`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', cookie },
  body: JSON.stringify(listEnvelope),
})
console.log(`list -> ${String(listed.status)} ${(await listed.text()).slice(0, 700)}`)
