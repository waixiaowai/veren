/**
 * Live read probe: the seeded quests, the people roster and one own-character read,
 * all as the real bound host session. 真机读取探针：以真实绑定会话读种子委托、人物名册与自己的角色。
 */
import { createHash, createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'

const BASE = 'http://127.0.0.1:3080'
const SESSION = process.argv[2] ?? ''
const AUTHORITY = new URL(BASE).host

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

async function get(path) {
  const response = await fetch(BASE + path, { headers: { cookie, 'x-game-session': SESSION } })
  return { status: response.status, body: await response.json() }
}

const quests = await get('/game/character/api/quests')
console.log('quests', quests.status, Array.isArray(quests.body.data) ? quests.body.data.length + ' rows' : JSON.stringify(quests.body).slice(0, 200))
if (Array.isArray(quests.body.data)) console.log('quest ids', quests.body.data.map(row => `${row.id}:${row.status}`).join(','))
const persons = await get('/game/character/api/persons')
console.log('persons', persons.status, JSON.stringify(persons.body.data).slice(0, 400))
const own = await get('/game/character/api/characters')
console.log('characters', own.status, JSON.stringify(own.body.data).slice(0, 260))
