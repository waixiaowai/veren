/**
 * The economy's HTTP mount: one prefix, one dispatcher, one response writer.
 *
 * The boundary does two things only — a Node request becomes the router's plain
 * request, and the router's plain response becomes a Node response. Mounting is
 * optional: a headless deployment has no `webServer` and the service still runs.
 *
 * 经济的 HTTP 挂载：一个前缀、一个分发器、一个响应写出。
 *
 * 边界只做两件事——Node 请求变成路由器的普通请求，路由器的普通响应变成 Node 响应。挂载是可选的：
 * 无界面部署没有 `webServer`，服务照常运行。
 *
 * @module @veren/economy/http
 */

import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
// 类型-only：把宿主的 `ctx.webServer` 服务面（declaration merging）拉进本文件。
// Type-only: pull the host's `ctx.webServer` service face (declaration merging) into this file.
import type {} from '@deepseek-ai/dsh-host-webserver'
import { fail } from './http-helpers.ts'
import { ActorDirectory } from './http-actors.ts'
import { findRoute } from './http-router.ts'
import type { ApiRequest, ApiResponse } from './http-router.ts'
import { economyRoutes } from './http-routes.ts'
import type { EconomyService } from './service.ts'

/** The prefix every economy route lives under. 经济路由的公共前缀。 */
export const ECONOMY_HTTP_PREFIX = '/economy/api'

/** The largest request body the surface accepts, in bytes. 本面接受的请求体上限（字节）。 */
const MAX_BODY_BYTES = 1_024 * 1_024

/** One dispatcher over one service and one actor seam. 一个建立在服务与执行者接缝之上的分发器。 */
export class EconomyHttp {
  /** The route table. 路由表。 */
  private readonly routes

  /**
   * @param service - the economy service.
   * @param actors - the caller seam.
   */
  constructor(service: EconomyService, actors: ActorDirectory) {
    this.routes = economyRoutes(service, actors)
  }

  /**
   * Answer one plain request.
   * @param request - the router's request.
   * @returns the router's response.
   */
  async handle(request: ApiRequest): Promise<ApiResponse> {
    const found = findRoute(this.routes, request)
    if (found === undefined) {
      return { status: 404, body: { ok: false, code: 'ECON_NOT_FOUND', message: `no route ${request.method} ${request.path}` } }
    }
    try {
      return await found.route.handle(request, found.params)
    } catch (error: unknown) {
      return fail(error)
    }
  }
}

/**
 * Mount the economy API on the host's web server.
 * @param ctx - the owning context; must carry `webServer`.
 * @param service - the economy service.
 * @param actors - the caller seam.
 * @returns the disposer unregistering the prefix.
 */
export function mountEconomyHttp(ctx: Context, service: EconomyService, actors: ActorDirectory): () => void {
  const http = new EconomyHttp(service, actors)
  return ctx.effect(() => {
    const dispose = ctx.webServer.register({
      kind: 'prefix',
      path: ECONOMY_HTTP_PREFIX,
      handler: async (req, res) => { await answer(http, req, res) },
    })
    return () => { dispose() }
  }, 'economy:http')
}

/**
 * Read one Node request, dispatch it and write the response.
 * @param http - the dispatcher.
 * @param req - the Node request.
 * @param res - the Node response.
 */
async function answer(http: EconomyHttp, req: IncomingMessage, res: ServerResponse): Promise<void> {
  let request: ApiRequest
  try {
    request = await readRequest(req)
  } catch (error: unknown) {
    writeJson(res, 413, { ok: false, code: 'ECON_QUERY_INVALID', message: error instanceof Error ? error.message : 'unreadable request' })
    return
  }
  const response = await http.handle(request)
  writeJson(res, response.status, response.body)
}

/**
 * Read one Node request into the router's shape.
 * @param req - the Node request.
 * @returns the router request.
 */
async function readRequest(req: IncomingMessage): Promise<ApiRequest> {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1')
  const method = req.method === 'POST' ? 'POST' : 'GET'
  const body = method === 'POST' ? await readBody(req) : undefined
  return { method, path: pathOf(url.pathname), query: Object.fromEntries(url.searchParams), headers: headersOf(req), body }
}

/**
 * Strip the mount prefix, so the router sees the design's paths.
 * @param pathname - the pathname the host delivered.
 * @returns the mount-relative path.
 */
function pathOf(pathname: string): string {
  return pathname.startsWith(ECONOMY_HTTP_PREFIX) ? pathname.slice(ECONOMY_HTTP_PREFIX.length) || '/' : pathname
}

/**
 * Read one request body, refusing one over the cap.
 * @param req - the Node request.
 * @returns the parsed body.
 */
async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))
    size += buffer.length
    if (size > MAX_BODY_BYTES) throw new Error('request body exceeds the cap')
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
 * Copy the incoming headers into a lower-cased record.
 * @param req - the Node request.
 * @returns the headers.
 */
function headersOf(req: IncomingMessage): Readonly<Record<string, string>> {
  const headers: Record<string, string> = {}
  for (const [name, value] of Object.entries(req.headers)) {
    if (value === undefined) continue
    headers[name.toLowerCase()] = Array.isArray(value) ? value.join(', ') : value
  }
  return headers
}

/**
 * Write one response.
 * @param res - the Node response.
 * @param status - the HTTP status.
 * @param body - the JSON body.
 */
function writeJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(payload) })
  res.end(payload)
}
