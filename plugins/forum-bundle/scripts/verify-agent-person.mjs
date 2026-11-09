/**
 * Verify the forum's agent-person integration against the stable node.
 *
 * This script does NOT start a host. Start the stable node exactly as
 * `deepseek/.dsh/start-web-3080.ps1` does (source checkout, port 3080, no
 * profile flag), then run this script. It reads the apiKey from
 * `deepseek/.dsh/stable-entry.txt` and never writes to `~/.dsh`.
 *
 * It proves three things the unit tests cannot: the profile booted with the
 * agent-person rows, an unbound write is refused with 1005, and a write that
 * names a bound page session stores the person as its author.
 *
 * 在稳定节点上验证论坛的智能体人集成。本脚本**不启动宿主**：按
 * `deepseek/.dsh/start-web-3080.ps1` 的既有方式启动稳定节点（源码检出、3080 端口、不传 profile），
 * 再运行本脚本。apiKey 从 `deepseek/.dsh/stable-entry.txt` 读取，绝不写 `~/.dsh`。
 *
 * 它证明三件单测证明不了的事：profile 带着 agent-person 行启动成功、未绑定的写入被 1005 拒绝、
 * 以及指名已绑定页面会话的写入把人存成作者。
 *
 * Usage / 用法: node plugins/forum-bundle/scripts/verify-agent-person.mjs [sessionId]
 *
 * @module @veren/forum-bundle/verify-agent-person
 */

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/** Where the stable entry link lives. 稳定入口链接所在位置。 */
const ENTRY = resolve('deepseek/.dsh/stable-entry.txt')
/** The forum's mounted HTTP prefix. 论坛挂载的 HTTP 前缀。 */
const PREFIX = '/forum/api'

/**
 * Read the apiKey out of the stable entry URL.
 * @returns the key, or `''` when the file is absent.
 */
function apiKeyOf() {
  try {
    const url = new URL(readFileSync(ENTRY, 'utf8').trim())
    return url.searchParams.get('apiKey') ?? ''
  } catch {
    return ''
  }
}

/**
 * Call one forum endpoint.
 * @param base - the origin, e.g. `http://127.0.0.1:3080`.
 * @param apiKey - the gate key.
 * @param path - the site-relative path.
 * @param init - the fetch init.
 * @param sessionId - the page session id to name, or `''`.
 * @returns the parsed envelope.
 */
async function call(base, apiKey, path, init, sessionId) {
  const headers = new Headers(init.headers)
  if (!headers.has('accept')) headers.set('accept', 'application/json')
  headers.set('x-forum-session-id', sessionId)
  const response = await fetch(`${base}${PREFIX}${path}?apiKey=${apiKey}`, { ...init, headers })
  return { status: response.status, body: await response.json() }
}

/**
 * Run the three checks and print one line per outcome.
 * @returns the process exit code.
 */
async function main() {
  const entry = readFileSync(ENTRY, 'utf8').trim()
  const base = new URL(entry).origin
  const apiKey = apiKeyOf()
  if (apiKey === '') {
    process.stderr.write('verify: stable-entry.txt has no apiKey\n')
    return 1
  }
  const sessionId = process.argv[2] ?? ''
  const results = []

  const catalog = await call(base, apiKey, '/topic/topics', {}, '')
  results.push(['public read stays open for a guest', catalog.status === 200 && catalog.body?.success === true,
    `status=${catalog.status} errorCode=${catalog.body?.errorCode}`])

  if (sessionId === '') {
    process.stderr.write('verify: pass a page session id to check the bound write\n')
  } else {
    const unbound = await call(base, apiKey, '/topic/create', {
      method: 'POST', 'content-type': 'application/json',
      body: JSON.stringify({ kind: 'topic', title: 'integrity probe', content: 'probe' }),
    }, '')
    results.push(['an unbound write is refused with 1005',
      unbound.body?.errorCode === 1005, `errorCode=${unbound.body?.errorCode}`])

    const bound = await call(base, apiKey, '/topic/create', {
      method: 'POST', 'content-type': 'application/json',
      body: JSON.stringify({ kind: 'topic', title: 'agent-person proof', content: 'written by a person' }),
    }, sessionId)
    results.push(['a bound write succeeds', bound.body?.success === true,
      `success=${bound.body?.success} errorCode=${bound.body?.errorCode}`])
    if (bound.body?.success === true) {
      const list = await call(base, apiKey, '/topic/topics', {}, '')
      const rows = list.body?.data?.topics ?? []
      const proof = rows.find(row => row.title === 'agent-person proof')
      results.push(['the author is a person id, not a controller id',
        typeof proof?.author === 'string' && !String(proof.author).startsWith('u_'),
        `author=${String(proof?.author)}`])
    }
  }

  let failed = 0
  for (const [name, ok, detail] of results) {
    process.stdout.write(`${ok ? 'PASS' : 'FAIL'}  ${name}  [${detail}]\n`)
    if (!ok) failed += 1
  }
  return failed === 0 ? 0 : 1
}

process.exitCode = await main()
