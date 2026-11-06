/**
 * 真机网关验收脚本：对一个正在运行的 DSH 节点跑一遍「接渠道 → 提交 → 发布 → 读回」，
 * 把每一步的响应断言出来（不写任何临时节点、不改 profile，只读/写应用自己的发布库）。
 *
 * 用法：node plugins/postiz-bundle/scripts/verify-gateway.mjs [baseUrl]
 * 默认 baseUrl 是 `http://127.0.0.1:3080`。
 *
 * The gateway acceptance script: against an already running DSH node it walks
 * "connect a channel → submit → publish → read back", asserting each answer (it
 * creates no temporary node and touches no profile; it only uses the app's own
 * publishing store).
 *
 * Usage: node plugins/postiz-bundle/scripts/verify-gateway.mjs [baseUrl]
 * @module @veren/postiz-bundle/verify-gateway
 */

/** 被测节点的根地址 / the node's root url */
const baseUrl = (process.argv[2] ?? 'http://127.0.0.1:3080').replace(/\/$/, '')

/** 调一次网关，返回 { status, json } / calls the gateway once */
async function call(method, path, body) {
  const response = await fetch(`${baseUrl}/postiz/api${path}`, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok && response.status !== 200) {
    const text = await response.text()
    throw new Error(`${method} ${path} answered HTTP ${String(response.status)}: ${text}`)
  }
  return { status: response.status, json: await response.json() }
}

/** 断言 / asserts */
function expect(condition, message) {
  if (!condition) throw new Error(`FAIL ${message}`)
  process.stdout.write(`ok   ${message}\n`)
}

/** 主流程 / the main flow */
async function main() {
  const calendar = await call('GET', '/calendar')
  expect(calendar.json.ok === true, 'GET /calendar answers the ok envelope')
  const tokenFree = !JSON.stringify(calendar.json).includes('"token"')
  expect(tokenFree, 'the calendar answer carries no channel token')

  /** 复用一条既有可用渠道；没有才新建（配额是有限资源，重跑不该把它烧光）/
   * reuses an existing usable channel; connects one only when there is none (quota is finite, reruns must not burn it) */
  const existing = calendar.json.data.channels.find((entry) => entry.state === 'ACTIVE')
  const channel = existing ?? await connectFresh()
  expect(channel.state === 'ACTIVE', `channel ${channel.id} is ACTIVE`)

  const submitted = await call('POST', '/submit', {
    content: `gateway acceptance ${new Date().toISOString()}`,
    integrationIds: [channel.id],
    intent: 'now',
  })
  expect(submitted.json.ok === true, 'POST /submit answers the ok envelope')
  expect(submitted.json.data.workflowStarted === true, 'the delivery job registered')

  const rootId = submitted.json.data.rootPostIds[0]
  const deadline = Date.now() + 30_000
  let row
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 1_500))
    const view = await call('GET', '/calendar')
    row = view.json.data.rows.find((entry) => entry.id === rootId)
    if (row?.state === 'PUBLISHED') break
  }
  expect(row?.state === 'PUBLISHED', `row ${rootId} reached PUBLISHED`)
  expect(typeof row.releaseUrl === 'string' && row.releaseUrl.startsWith('http'), 'the row carries a platform link')

  process.stdout.write(`\ngateway acceptance passed against ${baseUrl}\n`)
}

/** 接一条新渠道 / connects a fresh channel */
async function connectFresh() {
  const connected = await call('POST', '/channel-connect', {
    providerIdentifier: 'mock',
    code: `accept-${String(Date.now())}`,
  })
  return connected.json.data.channel
}

try {
  await main()
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
  process.exitCode = 1
}
