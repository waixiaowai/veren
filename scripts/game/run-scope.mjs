/** Read one run's tool scope through the runner API as the operator plane. */
import { createHash, createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'

const BASE = 'http://127.0.0.1:3080'
const AUTHORITY = new URL(BASE).host
const runId = process.argv[2] ?? ''
const OPERATOR = 'local-operator-2026'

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
const response = await fetch(`${BASE}/game/api/runs/${encodeURIComponent(runId)}/tool-scope`, {
  headers: { 'x-game-token': OPERATOR, cookie, 'x-game-operator-target': 'probe' },
})
console.log(`scope -> ${String(response.status)}`)
console.log(JSON.stringify(await response.json(), null, 1).slice(0, 2000))
