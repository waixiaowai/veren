/** Reproduce the character-create request the panel sends, as the bound browser session. */
import { createHash, createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'

const BASE = 'http://127.0.0.1:3080'
const AUTHORITY = new URL(BASE).host
const SESSION = process.argv[2] ?? ''
const PROFESSION = process.argv[3] ?? ''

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

const response = await fetch(`${BASE}/game/character/api/characters`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', cookie, 'x-game-session': SESSION },
  body: JSON.stringify({ ...PROFESSION === '' ? {} : { profession: PROFESSION }, requestId: `repro-${String(Date.now())}` }),
})
console.log(`${String(response.status)} ${(await response.text()).slice(0, 500)}`)
