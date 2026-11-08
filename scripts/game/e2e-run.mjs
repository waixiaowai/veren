/**
 * Live end-to-end driver: take and dispatch one quest as the operator management
 * plane, poll the run, optionally complete the work by hand and verify it, then read
 * the settlement, the quest state and the wallet. Every step is a real HTTP call
 * against the running stable node.
 *
 * 真机端到端驱动：以操作者管理面接取并派发一个委托、轮询运行、可选地人工完成工作并触发验收，最后读结算、
 * 委托状态与钱包。每一步都是对运行中稳定节点的真实 HTTP 调用。
 *
 * Usage:
 *   node scripts/game/e2e-run.mjs dispatch --person <id> --quest <id> --workspace <dir>
 *   node scripts/game/e2e-run.mjs poll --run <id>
 *   node scripts/game/e2e-run.mjs verify --run <id>
 *   node scripts/game/e2e-run.mjs report --person <id>
 */
import { createHash, createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

const BASE = 'http://127.0.0.1:3080'
const OPERATOR = 'local-operator-2026'
const AUTHORITY = new URL(BASE).host

const args = process.argv.slice(2)
const command = args[0] ?? ''
const argOf = (name, fallback) => {
  const at = args.indexOf(`--${name}`)
  return at === -1 ? fallback : args[at + 1]
}

const PERSON = argOf('person', '')
const QUEST = argOf('quest', 'quest-auto-summary')
const WORKSPACE = argOf('workspace', '')
const RUN = argOf('run', '')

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

/** Mint the host cookie exactly as the shell signs it. */
function cookieHeader() {
  const body = b64(JSON.stringify({ version: 1, authority: AUTHORITY, issuedAt: Date.now(), expiresAt: Date.now() + 3_600_000 }))
  const secret = browserSecret()
  return `dsh-auth-${b64(createHash('sha256').update(AUTHORITY).digest())}=v1.${body}.${b64(createHmac('sha256', secret).update(body).digest())}`
}

/** Call one route through the operator management plane. */
async function operatorCall(path, { method = 'GET', body, target = PERSON } = {}) {
  const headers = { 'x-game-token': OPERATOR, cookie: cookieHeader() }
  if (target !== '') headers['x-game-operator-target'] = target
  const init = { method, headers }
  if (body !== undefined) {
    headers['content-type'] = 'application/json'
    init.body = JSON.stringify(body)
  }
  const response = await fetch(BASE + path, init)
  const parsed = await response.json()
  console.log(`${method} ${path} -> ${String(response.status)} ${JSON.stringify(parsed).slice(0, 500)}`)
  return parsed
}

/** Read the durable facts straight out of the two SQLite files. */
function facts(personId) {
  const kernel = new DatabaseSync('deepseek/.dsh/game-kernel.sqlite', { readOnly: true })
  const character = new DatabaseSync('deepseek/.dsh/game-character.sqlite', { readOnly: true })
  console.log('runs', JSON.stringify(kernel.prepare('select id, state, attempt, session_id, evidence_json, last_error from game_runs order by create_time desc limit 2').all()))
  console.log('goals', JSON.stringify(kernel.prepare('select id, status, created_by, metadata_json from game_goals order by create_time desc limit 2').all()))
  console.log('outbox', JSON.stringify(kernel.prepare('select reference, status, attempts, last_error from game_outbox order by create_time desc limit 2').all()))
  console.log('settlements', JSON.stringify(character.prepare('select kind, business_id, run_id, passed, worker, rule_version, evidence_hash from game_settlement order by create_time desc limit 2').all()))
  console.log('quest states', JSON.stringify(character.prepare('select person_id, quest_id, status from game_quest_states where person_id = ?').all(personId)))
  console.log('wallet', JSON.stringify(character.prepare('select id, available, version from game_wallet_accounts where id = ? or id like ?').all(personId, `quest:${personId}%`)))
  console.log('works', JSON.stringify(character.prepare('select id, owner, goal_id, evidence_json from game_works where owner = ?').all(personId)))
}

if (command === 'dispatch') {
  if (PERSON === '') throw new Error('--person is required')
  await operatorCall(`/game/api/quests/${QUEST}/run`, {
    method: 'POST', body: { createdBy: PERSON, ...WORKSPACE === '' ? {} : { workspace: WORKSPACE } },
  })
} else if (command === 'poll') {
  await operatorCall(`/game/api/runs/${RUN}`)
} else if (command === 'verify') {
  await operatorCall(`/game/api/runs/${RUN}/verify`, { method: 'POST', body: {} })
} else if (command === 'report') {
  facts(PERSON)
} else {
  throw new Error(`unknown command ${command}`)
}
