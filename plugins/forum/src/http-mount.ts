/**
 * The forum's HTTP surface on the host's web server.
 *
 * The host hands every plugin the same `ctx.webServer.register`, and this module
 * uses it for one prefix: `/forum/api/*`. Two things happen at that boundary and
 * nothing else — a Node request becomes a plain `HttpRequest`, and an `HttpResponse`
 * becomes a Node response. All routing, guarding and enclosing stays in
 * `@veren/forum-http`, which is why this file is a translator rather than a second
 * implementation of the API.
 *
 * 论坛在宿主 Web 服务器上的 HTTP 面。
 *
 * 宿主给每个插件同一个 `ctx.webServer.register`，本模块用它处理一个前缀：`/forum/api/*`。边界上只发生两件事——
 * 一个 Node 请求变成普通 `HttpRequest`，一个 `HttpResponse` 变成 Node 响应。路由、守卫与信封全部留在
 * `@veren/forum-http` 里，这正是本文件是翻译器而不是 API 第二份实现的原因。
 *
 * @module @veren/forum/http-mount
 */

import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
// 类型-only 导入：把宿主的 `ctx.webServer` 服务面（declaration merging）拉进本文件。
// Type-only import: pulls the host's `ctx.webServer` service face (declaration merging)
// into this file.
import type {} from '@deepseek-ai/dsh-host-webserver'
import { runPipeline, type HttpRequest, type RouteEntry } from '@veren/forum-http'
import type { Principal } from '@veren/forum-access'
import type { ForumService } from './service.ts'

/** The prefix every forum route lives under, so it cannot collide with the host's own paths. 论坛路由的公共前缀，因此不会与宿主自己的路径冲突。 */
export const FORUM_HTTP_PREFIX = '/forum'

/** The largest request body the surface accepts, in bytes. 本面接受的请求体上限（字节）。 */
const MAX_BODY_BYTES = 1_024 * 1_024

/**
 * Mount the forum's API on the host's web server.
 *
 * The returned disposer unregisters the prefix, so unloading the plugin leaves no
 * route behind — the same reverse-order discipline every other registration keeps.
 * 把论坛的 API 挂到宿主 Web 服务器上。返回的销毁函数注销该前缀，因此卸载插件不会留下路由——与其他每个注册保持同样的
 * 逆序纪律。
 * @param ctx - the owning context.
 * @param service - the forum service.
 * @param routes - the route entries to serve.
 * @param publicRoutes - the patterns that answer without a session.
 * @param principalOf - resolves the caller from request headers.
 * @returns the disposer.
 */
export function mountHttp(
  ctx: Context,
  service: ForumService,
  routes: readonly RouteEntry[],
  publicRoutes: readonly string[],
  principalOf: (headers: Headers) => Promise<Principal | null>,
): () => void {
  usePublicPatterns(publicRoutes)
  return ctx.effect(() => {
    const disposePrefix = ctx.webServer.register({
      kind: 'prefix',
      path: `${FORUM_HTTP_PREFIX}/api`,
      handler: async (req, res) => { await handle(req, res, service, routes, principalOf) },
    })
    return () => { disposePrefix() }
  }, 'forum:http')
}

/**
 * Answer one Node request.
 *
 * A request that cannot be read is answered with the site's own failure envelope
 * rather than a bare 400, because a client that only knows the envelope should never
 * have to parse two response shapes.
 *
 * The row path the router sees is the **site-relative** one: the host matches the
 * `/forum/api` prefix off the front, while the route table and the install gate's
 * allow-list both speak `/api/...`. Stripping it here — once, at the boundary — is
 * what keeps the table readable as the design writes it.
 * 回答一个 Node 请求。读不出的请求以站点自己的失败信封回答，而不是裸 400，因为只认得信封的客户端不该被迫解析两种响应
 * 形状。
 *
 * 路由器看到的路径是**站点相对**的那一条：宿主把 `/forum/api` 前缀匹配掉，而路由表与安装闸门的放行清单都写
 * `/api/...`。在边界处一次性剥掉它，正是让表保持设计书写形式的原因。
 * @param req - the Node request.
 * @param res - the Node response.
 * @param service - the forum service.
 * @param routes - the route entries.
 * @param principalOf - resolves the caller from request headers.
 */
async function handle(
  req: IncomingMessage,
  res: ServerResponse,
  service: ForumService,
  routes: readonly RouteEntry[],
  principalOf: (headers: Headers) => Promise<Principal | null>,
): Promise<void> {
  let request: HttpRequest
  try {
    request = await readRequest(req)
  } catch (error: unknown) {
    writeJson(res, 413, {
      success: false, data: null,
      message: error instanceof Error ? error.message : '请求无法读取', errorCode: -1,
    })
    return
  }
  const response = await runPipeline({
    installed: () => service.installed(),
    principal: principalOf,
    isPublic: (method, pattern) => isPublicOf(method, pattern),
  }, routes, request).catch((error: unknown) => {
    // 管道自身抛错是装配缺陷而不是业务拒绝，因此把原因写进日志；信封仍保持通用码，客户端不该读到堆栈。
    // A throw from the pipeline itself is a wiring defect, not a business refusal: log
    // the reason, keep the generic code on the wire — a client must not read a stack.
    process.stderr.write(`[forum] pipeline failed: ${error instanceof Error ? error.stack ?? error.message : String(error)}\n`)
    throw error
  })
  // 身份解析失败与「没有会话」在响应上是同一个 401，因此在这里把二者分开记录：探针只在开发期打开。
  // A failed resolution and "no session" are both a 401 on the wire, so they are logged
  // apart here; the probe only runs while a developer asks for it.
  if (process.env.FORUM_DEBUG_IDENTITY === '1') {
    const cookie = request.headers.get('cookie')
    process.stderr.write(`[forum] ${request.method} ${request.path} cookie=${String(cookie)} status=${String(response.status)}\n`)
  }  writeJson(res, response.status, response.body)
}

/**
 * Whether a route is public, read from the route table itself.
 *
 * The table is the single source: this indirection exists only because
 * `@veren/forum-http` takes the answer as a function.
 * 路由是否公开，从路由表本身读取。表是唯一来源：这层间接之所以存在，只因为 `@veren/forum-http` 把答案作为函数接收。
 * @param _method - the request method.
 * @param pattern - the route pattern.
 * @returns true when the route answers without a session.
 */
function isPublicOf(_method: 'GET' | 'POST', pattern: string): boolean {
  return publicPatterns.has(pattern)
}

/** The public patterns, filled by `mountHttp` from the table it is given. 公开模式表，由 `mountHttp` 从它收到的表填入。 */
const publicPatterns = new Set<string>()

/**
 * Read one Node request into the pipeline's shape.
 * @param req - the Node request.
 * @returns the pipeline request.
 */
async function readRequest(req: IncomingMessage): Promise<HttpRequest> {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1')
  const method = req.method === 'POST' ? 'POST' : 'GET'
  const body = method === 'POST' ? await readBody(req) : undefined
  if (process.env.FORUM_DEBUG_IDENTITY === '1') {
    // 原始头是判断「服务端到底收到了什么」的唯一事实来源。raw headers duplicate the same
    // facts the `Headers` object carries; the raw form proves what the socket delivered.
    process.stderr.write(`[forum] raw headers: ${JSON.stringify(req.headers)}\n`)
  }
  return {
    method,
    path: sitePathOf(url.pathname),
    query: Object.fromEntries(url.searchParams),
    body,
    headers: toHeaders(req),
    ip: clientIpOf(req),
  }
}

/**
 * Strip the mount prefix, so the router sees the path the design writes.
 * @param pathname - the request pathname as the host delivered it.
 * @returns the site-relative path.
 */
function sitePathOf(pathname: string): string {
  const prefix = `${FORUM_HTTP_PREFIX}/api`
  return pathname.startsWith(prefix) ? `/api${pathname.slice(prefix.length)}` : pathname
}

/**
 * Read a request body, refusing one over the cap.
 * @param req - the Node request.
 * @returns the parsed body, or the raw text when it is not JSON.
 */
async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))
    size += buffer.length
    if (size > MAX_BODY_BYTES) throw new Error('请求体超过上限')
    chunks.push(buffer)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  if (text === '') return undefined
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

/**
 * Copy the incoming headers into a `Headers` the identity seam can read.
 * @param req - the Node request.
 * @returns the headers.
 */
function toHeaders(req: IncomingMessage): Headers {
  const headers = new Headers()
  for (const [name, value] of Object.entries(req.headers)) {
    if (value === undefined) continue
    headers.set(name, Array.isArray(value) ? value.join(', ') : value)
  }
  return headers
}

/**
 * Resolve the caller's address, honouring a forwarding header only when present.
 * @param req - the Node request.
 * @returns the address, or `''` when unknown.
 */
function clientIpOf(req: IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for']
  if (typeof forwarded === 'string' && forwarded !== '') return forwarded.split(',')[0]?.trim() ?? ''
  return req.socket.remoteAddress ?? ''
}

/**
 * Write one envelope as a JSON response.
 * @param res - the Node response.
 * @param status - the HTTP status.
 * @param body - the envelope.
 */
function writeJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
  })
  res.end(payload)
}

/**
 * Record the public patterns this mount serves.
 *
 * Called once by `mountHttp` so the router's public answer and the table it serves
 * come from one list.
 * 记录本次挂载服务的公开模式。由 `mountHttp` 调用一次，使路由的公开答案与它服务的表来自同一份清单。
 * @param patterns - the public route patterns.
 */
export function usePublicPatterns(patterns: readonly string[]): void {
  publicPatterns.clear()
  for (const pattern of patterns) publicPatterns.add(pattern)
}
