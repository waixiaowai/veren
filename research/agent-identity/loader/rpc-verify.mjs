#!/usr/bin/env node
/**
 * 真机 RPC 验证：用 client 同款传输信封（POST /api/<endpoint>，client-request 信封）
 * 打稳定节点的六个 agent-person 端点，按验收顺序断言。
 * Host RPC verification: the client's exact transport envelope against the
 * stable node's six agent-person endpoints, asserted in acceptance order.
 *
 * 用法两步：先从 live 启动脚本 tee 的 stdout（deepseek\.dsh\web-3080-stdout.log）取
 * launch token，再跑断言。本脚本一条龙完成：兑换（GET /connect?token=）→ 六端点断言。
 * Two steps: take the launch token from the live boot's teed stdout
 * (deepseek\.dsh\web-3080-stdout.log), then run the assertions. One script does
 * both: exchange (GET /connect?token=) then the endpoint rows.
 *
 * Usage: node research/agent-identity/loader/rpc-verify.mjs <launchToken>
 */
const BASE = 'http://127.0.0.1:3080'
const launchToken = process.argv[2]
let cookie
let rpcSeq = 0

/** Exchange the launch token for the signed API cookie (the /connect hop). */
async function exchange() {
  const response = await fetch(`${BASE}/connect?token=${launchToken}`, { redirect: 'manual' })
  const raw = response.headers.get('set-cookie')
  if (raw === null || !raw.includes('dsh-auth-')) throw new Error(`exchange failed: HTTP ${response.status}`)
  cookie = raw.split(';')[0]
}

/** One client-request call; returns the envelope result or throws the Host message. */
async function call(endpoint, payload) {
  const response = await fetch(`${BASE}/api/${endpoint}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ type: 'client-request', rpcId: `rpc-${++rpcSeq}`, method: endpoint, payload: { args: payload } }),
  })
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${endpoint}`)
  const full = await response.json()
  if (full.rpcId === undefined) throw new Error(`no rpcId for ${endpoint}: ${JSON.stringify(full).slice(0, 200)}`)
  if (!full.result.ok) throw new Error(`${endpoint}: ${full.result.error?.code} ${full.result.error?.message}`)
  return full.result.value
}

const failures = []
async function row(name, fn) {
  try {
    const value = await fn()
    console.log(`PASS ${name}`, value === undefined ? '' : JSON.stringify(value).slice(0, 160))
  } catch (error) {
    failures.push(name)
    console.log(`FAIL ${name}: ${String(error).slice(0, 220)}`)
  }
}

if (launchToken === undefined) {
  console.error('usage: node rpc-verify.mjs <launchToken> (from the live boot log)')
  process.exit(2)
}
await exchange()
console.log('exchanged cookie ok')

const stamp = Date.now().toString(36)

await row('list (request envelope)', async () => {
  const persons = await call('agent-person/list', { request: {} })
  if (!Array.isArray(persons)) throw new Error('not an array')
  return `${persons.length} person(s)`
})

let createdId
await row('create Ada', async () => {
  const view = await call('agent-person/create', { request: {
    name: `Ada Verify ${stamp}`, professions: ['standard'], story: 'She wrote the first algorithm.',
    avatarUrl: 'https://example.com/ada.png', age: 36,
  } })
  createdId = view.id
  if (!String(view.id).startsWith('agent_')) throw new Error(`bad id ${view.id}`)
  return view.id
})

await row('read Ada', async () => {
  const view = await call('agent-person/read', { request: { id: createdId } })
  if (view.name !== `Ada Verify ${stamp}`) throw new Error(`name mismatch ${view.name}`)
})

await row('update Ada (flat wire object)', async () => {
  const view = await call('agent-person/update', { request: { id: createdId, nickname: 'Addie' } })
  if (view.nickname !== 'Addie') throw new Error(`nickname ${view.nickname}`)
})

await row('create Grace (same profession, different person)', async () => {
  const view = await call('agent-person/create', { request: {
    name: `Grace Verify ${stamp}`, professions: ['standard'], story: 'She invented the compiler.',
  } })
  if (view.id === createdId) throw new Error('id collision')
})

await row('depart then restore', async () => {
  const departed = await call('agent-person/depart', { request: { id: createdId } })
  if (departed.departedAt === undefined) throw new Error('no departedAt')
  const restored = await call('agent-person/restore', { request: { id: createdId } })
  if (restored.departedAt !== undefined) throw new Error('departedAt survived restore')
})

await row('final list carries both persons', async () => {
  const persons = await call('agent-person/list', { request: {} })
  if (persons.length < 2) throw new Error(`only ${persons.length}`)
  return `${persons.length} person(s)`
})

console.log(failures.length === 0 ? '\nALL PASS' : `\nFAILURES: ${failures.join(', ')}`)
process.exit(failures.length === 0 ? 0 : 1)
