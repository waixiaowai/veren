/**
 * 一个真实的本地 Mastodon 兼容假服务（node:http）：测试用真 HTTP 打真端点，
 * 而不是 mock fetch——状态码、表单编码、Bearer 头都是真的。
 * A real local Mastodon-compatible fake server (node:http): the tests hit real
 * endpoints over real HTTP instead of mocking fetch — status codes, form encoding
 * and the Bearer header are all real.
 * @module @veren/postiz/tests/helpers/fake-mastodon
 */
import { createServer } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'

/** 一次被记录的请求 / one recorded request */
export interface RecordedCall {
  readonly method: string
  readonly path: string
  readonly authorization: string | undefined
  readonly body: string
}

/** 假实例的行为开关 / the fake instance's behavior switches */
export interface FakeMastodonOptions {
  /** 发帖时返回的状态码（默认 200）/ the status code for a post (200 by default) */
  readonly postStatus?: number
  /** 发帖被拒时的原文 / the raw body when the post is refused */
  readonly postBody?: string
  /** 换取令牌时返回的状态码 / the status code for the token exchange */
  readonly tokenStatus?: number
  /** 续期时的状态码（默认 200）/ the status code for a refresh (200 by default) */
  readonly refreshStatus?: number
  /** 状态查询返回的状态码 / the status code for the status lookup */
  readonly statusLookup?: number
}

/** 假实例句柄 / the fake instance handle */
export interface FakeMastodon {
  readonly baseUrl: string
  readonly calls: RecordedCall[]
  close: () => Promise<void>
}

/** 令牌响应 / the token response */
function tokenPayload(): string {
  return JSON.stringify({ access_token: 'tok-access', refresh_token: 'tok-refresh', expires_in: 3600 })
}

/** 账号响应 / the account payload */
function accountPayload(): string {
  return JSON.stringify({ id: 'acct-42', username: 'alice', display_name: 'Alice', avatar: 'https://example.test/a.png' })
}

/** 帖子响应 / the status payload */
function statusPayload(id = 'status-1'): string {
  return JSON.stringify({ id, url: `https://example.test/@alice/${id}`, uri: `https://example.test/users/alice/statuses/${id}` })
}

/**
 * 起一个假实例（端口 0 = 随机空闲端口）。所有请求都记进 `calls`，测试据此断言
 * 表单字段、Bearer 头与路径。
 * Starts a fake instance (port 0 = a random free port). Every request is recorded
 * into `calls`, so a test can assert form fields, the Bearer header and the path.
 */
export async function startFakeMastodon(options: FakeMastodonOptions = {}): Promise<FakeMastodon> {
  const calls: RecordedCall[] = []
  const server: Server = createServer((request, response) => {
    void handle(request, response, options, calls)
  })
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })
  const address = server.address()
  const port = typeof address === 'object' && address !== null ? address.port : 0
  return {
    baseUrl: `http://127.0.0.1:${String(port)}`,
    calls,
    close: () => new Promise<void>((resolve, reject) => { server.close((error) => { error === undefined ? resolve() : reject(error) }) }),
  }
}

/** 分发一个请求 / dispatches one request */
async function handle(request: IncomingMessage, response: ServerResponse, options: FakeMastodonOptions, calls: RecordedCall[]): Promise<void> {
  const body = await readBody(request)
  const path = (request.url ?? '/').split('?')[0] ?? '/'
  calls.push({ method: request.method ?? 'GET', path, authorization: request.headers.authorization, body })
  response.setHeader('content-type', 'application/json')
  if (path === '/oauth/token') {
    const isRefresh = body.includes('grant_type=refresh_token')
    return answer(response, isRefresh ? (options.refreshStatus ?? 200) : (options.tokenStatus ?? 200), tokenPayload())
  }
  if (path === '/api/v1/accounts/verify_credentials') return answer(response, 200, accountPayload())
  if (path === '/api/v1/statuses' && request.method === 'POST') return answer(response, options.postStatus ?? 200, postPayload(options))
  if (path.startsWith('/api/v1/statuses/')) return answer(response, options.statusLookup ?? 200, statusPayload(decodeURIComponent(path.split('/').pop() ?? 'status-1')))
  answer(response, 404, JSON.stringify({ error: 'not found' }))
}

/** 发帖响应 / the post answer's payload */
function postPayload(options: FakeMastodonOptions): string {
  return options.postStatus !== undefined && options.postStatus >= 400 ? (options.postBody ?? JSON.stringify({ error: 'refused' })) : statusPayload()
}

/** 写一个响应 / writes one answer */
function answer(response: ServerResponse, status: number, body: string): void {
  response.statusCode = status
  response.end(body)
}

/** 读完整请求体 / reads the whole request body */
function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: string[] = []
    request.on('data', (chunk: Buffer) => chunks.push(chunk.toString('utf8')))
    request.on('end', () => resolve(chunks.join('')))
    request.on('error', reject)
  })
}
