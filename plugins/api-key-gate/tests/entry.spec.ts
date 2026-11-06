/**
 * Gate handlers: the behaviours a deployment actually depends on.
 * 门禁处理器：部署真正依赖的行为。
 */

import { EventEmitter } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HostConnectionHandle } from '@deepseek-ai/dsh-client-connection'
import {
  dataGateListener, exchangeUrl, handleEntry, hasBrowserCookie, hasExchangeToken,
} from '../src/entry.ts'
import type { EntryPolicy, EntryServices, IndexRenderer } from '../src/entry.ts'
import { DEFAULT_KEY_HEADER } from '../src/key.ts'
import type { GateRequest, GateResponse } from '../src/types.ts'

const KEY = 'fixed-key-for-tests'
const ORIGIN = 'http://127.0.0.1:3080'
const INDEX_HTML = '<!doctype html><html><head><title>t</title></head><body>app</body></html>'

const POLICY: EntryPolicy = { apiKey: KEY, headerName: DEFAULT_KEY_HEADER, allowQuery: true }

let root: string
let distIndex: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'apikey-entry-'))
  distIndex = join(root, 'index.html')
  await writeFile(distIndex, INDEX_HTML, 'utf8')
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

/** A recording response double. 记录写入内容的响应替身。 */
function responseDouble(): GateResponse & { status: number, headers: Record<string, string>, body: string } {
  const record = {
    status: 0,
    headers: {} as Record<string, string>,
    body: '',
    writeHead(status: number, headers?: Readonly<Record<string, string>>) {
      record.status = status
      record.headers = { ...headers }
      return record
    },
    end(body?: string) { record.body = body ?? '' },
  }
  return record
}

/** A request carrying the given URL and headers. 携带给定 URL 与请求头的请求。 */
function request(url: string, headers: GateRequest['headers'] = {}): GateRequest {
  return { url, method: 'GET', headers }
}

/** An index renderer that appends a marker, proving the result is what got served. 追加标记的渲染器，证明服务的就是它的产物。 */
function rendererDouble(): IndexRenderer & { calls: number } {
  const state = { calls: 0 }
  return {
    get calls() { return state.calls },
    renderIndex: (markup: string) => {
      state.calls += 1
      return markup.replace('</body>', '<!--rendered--></body>')
    },
  }
}

/**
 * How the stubbed official authorization answers one request.
 * 桩官方授权对一次请求的应答方式。
 */
type AuthorizeBehaviour =
  /** Admit an already-exchanged browser and serve the index. 放行已兑换浏览器并提供入口页。 */
  | 'admit'
  /** Mint the cookie and redirect, then report false. 铸出 Cookie 并重定向，返回 false。 */
  | 'mint'
  /** Refuse with the official 401 text, then report false. 以官方 401 文本拒绝，返回 false。 */
  | 'refuse'

/**
 * A Connection double with recording authorizeIndex/admit.
 * Connection 替身，记录 authorizeIndex/admit 调用。
 *
 * `admitted`/`authorized` are live readings, so assertions observe calls made
 * through the fake rather than a snapshot taken at construction.
 * `admitted`/`authorized` 是实时读数，断言看到的是经替身发生的调用而非构造时快照。
 */
function connectionDouble(options: { authorize?: AuthorizeBehaviour, admit?: boolean } = {}): {
  connection: HostConnectionHandle
  authorized: string[]
  readonly admitted: number
} {
  const authorized: string[] = []
  const state = { admitted: 0 }
  const behaviour = options.authorize ?? 'refuse'
  const connection = {
    authenticatedUrl: (base: string) => `${base}?token=PROCESS_TOKEN`,
    authorizeIndex: (req: { url?: string }, res: { writeHead: Function, end: Function }) => {
      authorized.push(req.url ?? '')
      if (behaviour === 'admit') return true
      if (behaviour === 'mint') {
        res.writeHead(303, { location: './', 'set-cookie': 'dsh-auth-test=v1.a.b' })
        res.end()
        return false
      }
      res.writeHead(401, { 'content-type': 'text/plain; charset=utf-8' })
      res.end('dsh web authentication required; reopen the URL printed by dsh web.\n')
      return false
    },
    admit: () => {
      state.admitted += 1
      return options.admit === false ? { rejection: 401 as const } : { peer: {} as never }
    },
    browserPeer: {},
  } as unknown as HostConnectionHandle
  return {
    connection,
    authorized,
    get admitted() { return state.admitted },
  }
}

/** The services every handler closes over. 各处理器闭包持有的服务。 */
function servicesOf(connection: HostConnectionHandle, webServer: IndexRenderer = rendererDouble()): EntryServices {
  return { connection, webServer, origin: ORIGIN, distIndex }
}

describe('hasBrowserCookie', () => {
  it('detects the official cookie prefix', () => {
    expect(hasBrowserCookie(request('/', { cookie: 'dsh-auth-abc=v1.x.y' }))).toBe(true)
  })

  it('reports absence for an unrelated cookie jar', () => {
    expect(hasBrowserCookie(request('/', { cookie: 'other=1' }))).toBe(false)
    expect(hasBrowserCookie(request('/'))).toBe(false)
  })
})

describe('hasExchangeToken', () => {
  it('recognizes the official exchange hop', () => {
    expect(hasExchangeToken(request('/?token=abc'))).toBe(true)
  })

  it('ignores keys and other parameters', () => {
    expect(hasExchangeToken(request('/?apiKey=abc'))).toBe(false)
    expect(hasExchangeToken(request('/'))).toBe(false)
  })

  it('reports absence when the request has no url', () => {
    expect(hasExchangeToken({ method: 'GET', headers: {} })).toBe(false)
  })
})

describe('exchangeUrl', () => {
  it('keeps the request authority so the host-scoped cookie travels', () => {
    const { connection } = connectionDouble()
    const url = new URL(exchangeUrl(servicesOf(connection), request('/', { host: 'localhost:3080' })))
    expect(url.host).toBe('localhost:3080')
    expect(url.searchParams.get('token')).toBe('PROCESS_TOKEN')
  })

  it('falls back to the configured authority without a Host header', () => {
    const { connection } = connectionDouble()
    const url = new URL(exchangeUrl(servicesOf(connection), request('/')))
    expect(url.host).toBe('127.0.0.1:3080')
  })
})

describe('handleEntry — key path', () => {
  it('redirects a correct key to the current exchange URL', async () => {
    const { connection } = connectionDouble()
    const res = responseDouble()
    await handleEntry(servicesOf(connection), POLICY, request(`/?apiKey=${KEY}`), res)
    expect(res.status).toBe(303)
    expect(res.headers.location).toBe(`${ORIGIN}/?token=PROCESS_TOKEN`)
    expect(res.headers['cache-control']).toBe('no-store')
  })

  it('never mints a cookie on the key path', async () => {
    const { connection } = connectionDouble()
    const res = responseDouble()
    await handleEntry(servicesOf(connection), POLICY, request(`/?apiKey=${KEY}`), res)
    expect(res.headers).not.toHaveProperty('set-cookie')
  })

  it('answers a browser with the key page when no key was supplied', async () => {
    const { connection } = connectionDouble()
    const res = responseDouble()
    await handleEntry(servicesOf(connection), POLICY, request('/'), res)
    expect(res.status).toBe(401)
    expect(res.headers['content-type']).toBe('text/html; charset=utf-8')
    // The page must carry a submittable field named exactly what the gate reads.
    // 页面必须带有名称与门禁读取项一致的可提交字段。
    expect(res.body).toContain('<form method="get" action="/">')
    expect(res.body).toContain('name="apiKey"')
    expect(res.body).toContain('type="password"')
    expect(res.body).not.toContain('API_KEY_MISSING')
    expect(res.headers).not.toHaveProperty('set-cookie')
  })

  it('tells the user a supplied key was wrong, without echoing it', async () => {
    const { connection } = connectionDouble()
    const res = responseDouble()
    await handleEntry(servicesOf(connection), POLICY, request('/?apiKey=super-secret-value'), res)
    expect(res.status).toBe(401)
    expect(res.body).toContain('Incorrect access key')
    expect(res.body).toContain('密钥不正确')
    expect(res.body).not.toContain('super-secret-value')
  })

  it('shows no error line before the first attempt', async () => {
    const { connection } = connectionDouble()
    const res = responseDouble()
    await handleEntry(servicesOf(connection), POLICY, request('/'), res)
    expect(res.body).not.toContain('Incorrect access key')
  })

  it('keeps the machine-readable refusal for non-navigation methods', async () => {
    const { connection } = connectionDouble()
    const res = responseDouble()
    await handleEntry(servicesOf(connection), POLICY, { url: '/', method: 'POST', headers: {} }, res)
    expect(res.status).toBe(401)
    expect(res.headers['content-type']).toBe('text/plain; charset=utf-8')
    expect(res.body).toContain('API_KEY_MISSING')
  })

  it('sends a bodyless HEAD page answer', async () => {
    const { connection } = connectionDouble()
    const res = responseDouble()
    await handleEntry(servicesOf(connection), POLICY, { url: '/', method: 'HEAD', headers: {} }, res)
    expect(res.status).toBe(401)
    expect(res.headers['content-type']).toBe('text/html; charset=utf-8')
    expect(res.body).toBe('')
  })

  it('accepts a header key when the query string is not used', async () => {
    const { connection } = connectionDouble()
    const res = responseDouble()
    const headerPolicy: EntryPolicy = { apiKey: KEY, headerName: DEFAULT_KEY_HEADER, allowQuery: false }
    await handleEntry(servicesOf(connection), headerPolicy, request('/', { [DEFAULT_KEY_HEADER]: KEY }), res)
    expect(res.status).toBe(303)
  })
})

describe('handleEntry — official delegation', () => {
  it('replays the official mint redirect verbatim', async () => {
    const { connection, authorized } = connectionDouble({ authorize: 'mint' })
    const res = responseDouble()
    await handleEntry(servicesOf(connection), POLICY, request('/?token=PROCESS_TOKEN'), res)
    expect(authorized).toEqual(['/?token=PROCESS_TOKEN'])
    expect(res.status).toBe(303)
    expect(res.headers['set-cookie']).toContain('dsh-auth-')
  })

  it('serves the rendered index after the official authorization admits', async () => {
    const { connection } = connectionDouble({ authorize: 'admit' })
    const renderer = rendererDouble()
    const res = responseDouble()
    await handleEntry(servicesOf(connection, renderer), POLICY, request('/', { cookie: 'dsh-auth-x=v1.a.b' }), res)
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toBe('text/html; charset=utf-8')
    // The served document is the renderer's output with the base href injected.
    // 所服务文档是渲染产物并注入了 base href。
    expect(res.body).toContain('<!--rendered-->')
    expect(res.body).toContain('<base href="./">')
    expect(renderer.calls).toBe(1)
  })

  it('never asks for a key once the official authorization admits', async () => {
    const { connection } = connectionDouble({ authorize: 'admit' })
    const res = responseDouble()
    await handleEntry(servicesOf(connection), POLICY, request('/', { cookie: 'dsh-auth-x=v1.a.b' }), res)
    expect(res.body).not.toContain('API_KEY')
    expect(res.body).not.toContain('name="apiKey"')
  })

  it('falls back to the key page when a stale token is refused', async () => {
    const { connection } = connectionDouble({ authorize: 'refuse' })
    const res = responseDouble()
    await handleEntry(servicesOf(connection), POLICY, request('/?token=STALE_TOKEN'), res)
    // The official 401 text must never be the entry's final answer.
    // 官方 401 文本绝不能成为入口的最终答案。
    expect(res.status).toBe(401)
    expect(res.body).not.toContain('dsh web authentication required')
    expect(res.body).toContain('name="apiKey"')
    expect(res.body).toContain('previous session expired')
  })

  it('falls back to the key page when an expired cookie is refused', async () => {
    const { connection } = connectionDouble({ authorize: 'refuse' })
    const res = responseDouble()
    await handleEntry(servicesOf(connection), POLICY, request('/', { cookie: 'dsh-auth-x=stale' }), res)
    expect(res.status).toBe(401)
    expect(res.body).not.toContain('dsh web authentication required')
    expect(res.body).toContain('name="apiKey"')
  })

  it('lets a verified key win over a stale token, which is the recovery path', async () => {
    const { connection } = connectionDouble({ authorize: 'refuse' })
    const res = responseDouble()
    await handleEntry(servicesOf(connection), POLICY, request(`/?token=STALE&apiKey=${KEY}`), res)
    expect(res.status).toBe(303)
    expect(res.headers.location).toBe(`${ORIGIN}/?token=PROCESS_TOKEN`)
    expect(res.headers).not.toHaveProperty('set-cookie')
  })

  it('keeps the machine-readable refusal for a non-navigation caller with a stale cookie', async () => {
    const { connection } = connectionDouble({ authorize: 'refuse' })
    const res = responseDouble()
    await handleEntry(
      servicesOf(connection),
      POLICY,
      { url: '/', method: 'POST', headers: { cookie: 'dsh-auth-x=stale' } },
      res,
    )
    expect(res.status).toBe(401)
    expect(res.headers['content-type']).toBe('text/plain; charset=utf-8')
    expect(res.body).toContain('API_KEY_MISSING')
  })
})

describe('dataGateListener', () => {
  /** A node request double. node 请求替身。 */
  function nodeRequest(headers: Record<string, string> = {}): IncomingMessage {
    const message = new EventEmitter() as unknown as IncomingMessage
    Object.assign(message, { url: '/api/x', method: 'POST', headers })
    return message
  }

  /** A node response double. node 响应替身。 */
  function nodeResponse(): ServerResponse & { status: number, body: string } {
    const record = {
      status: 0,
      body: '',
      writeHead(status: number) { record.status = status; return record },
      end(body?: string) { record.body = body ?? '' },
    }
    return record as unknown as ServerResponse & { status: number, body: string }
  }

  it('delegates with next() when the request is admitted', async () => {
    const double = connectionDouble({ admit: true })
    const next = vi.fn(async () => {})
    const res = nodeResponse()
    await dataGateListener(servicesOf(double.connection))(nodeRequest(), res, next)
    expect(next).toHaveBeenCalledOnce()
    expect(double.admitted).toBe(1)
    expect(res.status).toBe(0)
  })

  it('short-circuits with 401 and no next() when admission is refused', async () => {
    const { connection } = connectionDouble({ admit: false })
    const next = vi.fn(async () => {})
    const res = nodeResponse()
    await dataGateListener(servicesOf(connection))(nodeRequest(), res, next)
    expect(next).not.toHaveBeenCalled()
    expect(res.status).toBe(401)
    expect(res.body).toContain('API_UNAUTHENTICATED')
  })
})
