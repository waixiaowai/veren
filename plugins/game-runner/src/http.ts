/**
 * The runner's small JSON surface, so a real host can start and inspect goals
 * without a browser page: this is the trigger RT-01 needs.
 *
 * 运行器的小型 JSON 面：真实宿主无需浏览器页面即可启动与检查目标——这正是 RT-01 需要的触发器。
 *
 * @module @veren/game-runner/http
 */

import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-host-webserver'
import type { GameRunnerService } from './service.ts'

/** The prefix every runner route lives under. 运行器路由的公共前缀。 */
export const RUNNER_HTTP_PREFIX = '/game/api'

/** One tiny route. 一条小型路由。 */
interface Route {
  readonly method: 'GET' | 'POST'
  readonly pattern: string
  readonly handle: (service: GameRunnerService, params: Readonly<Record<string, string>>, body: unknown) => Promise<unknown>
}

/** The route table. 路由表。 */
const ROUTES: readonly Route[] = [
  { method: 'POST', pattern: '/goals', handle: async (service, _params, body) => await service.start(goalInputOf(body)) },
  { method: 'GET', pattern: '/goals/:id', handle: async (service, params) => await service.kernel.goal(params['id'] ?? '') },
  { method: 'GET', pattern: '/runs/:id', handle: async (service, params) => await service.kernel.run(params['id'] ?? '') },
  { method: 'POST', pattern: '/runs/:id/verify', handle: async (service, params) => await service.verifyRun(params['id'] ?? '') },
  { method: 'POST', pattern: '/tick', handle: async service => await service.dispatch() },
]

/** Read the goal fields out of an untrusted body. 从不可信请求体读目标字段。 */
function goalInputOf(body: unknown): Parameters<GameRunnerService['start']>[0] {
  if (typeof body !== 'object' || body === null) throw new Error('a goal body is required')
  const record = body as Readonly<Record<string, unknown>>
  const acceptance = record['acceptance']
  if (typeof record['title'] !== 'string' || typeof record['description'] !== 'string') {
    throw new Error('title and description are required')
  }
  if (!Array.isArray(acceptance) || acceptance.some(item => typeof item !== 'string')) {
    throw new Error('acceptance must be a string array')
  }
  const metadata = metadataOf(record['metadata'])
  const budgetVc = integerOf(record, 'budgetVc')
  const budgetTokens = integerOf(record, 'budgetTokens')
  return {
    title: record['title'], description: record['description'], acceptance,
    ...typeof record['workspace'] === 'string' ? { workspace: record['workspace'] } : {},
    ...typeof record['createdBy'] === 'string' ? { createdBy: record['createdBy'] } : {},
    ...metadata === undefined ? {} : { metadata },
    ...budgetVc === undefined ? {} : { budgetVc },
    ...budgetTokens === undefined ? {} : { budgetTokens },
  }
}

/** Read one optional non-negative integer field. 读取一个可选的非负整数字段。 */
function integerOf(record: Readonly<Record<string, unknown>>, key: string): number | undefined {
  const value = record[key]
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined
}

/** Read an optional metadata map from an untrusted body. 从不可信请求体读取可选元数据。 */
function metadataOf(value: unknown): Record<string, string> | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const result: Record<string, string> = {}
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === 'string') result[key] = entry
  }
  return result
}

/** Split one pattern into its static and parameter segments. 把模式拆成静态段与参数段。 */
function segmentsOf(pattern: string): readonly string[] {
  return pattern.split('/').filter(segment => segment !== '')
}

/**
 * Match one path against one pattern.
 * @param pattern - the route pattern.
 * @param pathname - the mount-relative path.
 * @returns the captured parameters, or undefined.
 */
function match(pattern: string, pathname: string): Readonly<Record<string, string>> | undefined {
  const wanted = segmentsOf(pattern)
  const actual = segmentsOf(pathname)
  if (wanted.length !== actual.length) return undefined
  const params: Record<string, string> = {}
  for (const [index, segment] of wanted.entries()) {
    const value = actual[index] ?? ''
    if (segment.startsWith(':')) params[segment.slice(1)] = decodeURIComponent(value)
    else if (segment !== value) return undefined
  }
  return params
}

/** Whether one request arrived over TLS. 一次请求是否经 TLS 到达。 */
function secureRequest(req: IncomingMessage): boolean {
  return (req.socket as { readonly encrypted?: boolean }).encrypted === true
}

/** Read one request header as a string. 把一个请求头读成字符串。 */
function headerOf(req: IncomingMessage, name: string): string | undefined {
  const value = req.headers[name]
  return Array.isArray(value) ? value[0] : value
}

/** Read one JSON body with a hard cap. 带硬上限读取 JSON 体。 */
async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))
    size += buffer.length
    if (size > 256 * 1024) throw new Error('request body exceeds the cap')
    chunks.push(buffer)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  return text === '' ? undefined : JSON.parse(text)
}

/** Write one JSON response. 写出 JSON 响应。 */
function writeJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(payload) })
  res.end(payload)
}

/**
 * Mount the runner API.
 * @param ctx - the owning context; must carry `webServer`.
 * @param service - the runner service.
 * @returns the disposer unregistering the prefix.
 */
export function mountRunnerHttp(ctx: Context, service: GameRunnerService): () => void {
  return ctx.effect(() => {
    const dispose = ctx.webServer.register({
      kind: 'prefix', path: RUNNER_HTTP_PREFIX, handler: async (req, res) => { await answer(service, req, res) },
    })
    return () => { dispose() }
  }, 'game-runner:http')
}

/** Read, dispatch and write one request. 读取、分发并写出一个请求。 */
async function answer(service: GameRunnerService, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1')
  const path = url.pathname.startsWith(RUNNER_HTTP_PREFIX) ? url.pathname.slice(RUNNER_HTTP_PREFIX.length) || '/' : url.pathname
  const method = req.method === 'POST' ? 'POST' : 'GET'
  try {
    const token = headerOf(req, 'x-game-token')
    if (method === 'POST' && !service.authorize(token, req.headers, secureRequest(req))) {
      writeJson(res, 401, { ok: false, code: 'GAME_AUTH_REQUIRED', message: 'a write identity is required' })
      return
    }
    const body = method === 'POST' ? await readJson(req) : undefined
    const route = ROUTES.find(candidate => candidate.method === method && match(candidate.pattern, path) !== undefined)
    if (route === undefined) { writeJson(res, 404, { ok: false, message: `no route ${method} ${path}` }); return }
    const data = await route.handle(service, match(route.pattern, path) ?? {}, body)
    writeJson(res, 200, { ok: true, data })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    writeJson(res, 400, { ok: false, message })
  }
}
