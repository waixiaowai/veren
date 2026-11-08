/**
 * The character routes over a real HTTP listener. Authentication happens once per
 * request, before the route runs: a public route serves game content, and a private
 * route resolves the principal from the host's own browser session and binds the
 * request to that person.
 *
 * 角色路由的真实 HTTP 监听面。认证在请求进入路由之前完成一次：公开路由提供游戏内容，私有路由从宿主自己的浏览器
 * 会话解析主体，并把请求绑定到该人。
 *
 * @module @veren/game-character/http
 */

import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-host-webserver'
import type { HeaderMap } from '@veren/game-auth'
import { GameError, refuse } from './errors.ts'
import type { Principal } from './principal.ts'
import { ROUTES, type RequestView, type Route } from './routes.ts'
import type { GameCharacterService } from './service.ts'

/** The prefix every character route lives under. 角色路由的公共前缀。 */
export const CHARACTER_HTTP_PREFIX = '/game/character/api'

/** The principal a public route runs as; it reaches no private resource. 公开路由使用的主体；它触不到任何私有资源。 */
const PUBLIC_PRINCIPAL: Principal = { source: 'operator', personId: '', canActForAny: false }

/** What one HTTP surface needs to authenticate a request. 一个 HTTP 面认证请求所需的最小面。 */
export interface PrincipalResolver {
  /**
   * Resolve the principal of one request.
   * @param token - the `x-game-token` header.
   * @param headers - every request header.
   * @param secure - whether the listener serves TLS.
   * @returns the accepted principal.
   */
  principalOfRequest(token: string | undefined, headers: HeaderMap, secure: boolean): Promise<Principal>
}

/** Split one pattern into its static and parameter segments. 把模式拆成静态段与参数段。 */
function segmentsOf(pattern: string): readonly string[] {
  return pattern.split('/').filter(segment => segment !== '')
}

/** Match one path against one pattern. 把路径与模式匹配。 */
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
    if (size > 64 * 1024) throw refuse('GAME_INVALID_INPUT', 'request body exceeds the cap')
    chunks.push(buffer)
  }
  const body = Buffer.concat(chunks).toString('utf8')
  return body === '' ? undefined : JSON.parse(body)
}

/** Write one JSON response. 写出 JSON 响应。 */
function writeJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(payload) })
  res.end(payload)
}

/** Resolve the principal of one route, once, before it runs. 在路由运行前解析一次主体。 */
export async function principalOfRoute(
  resolver: PrincipalResolver, access: Route['access'], req: IncomingMessage,
): Promise<Principal> {
  if (access === 'public') return PUBLIC_PRINCIPAL
  return await resolver.principalOfRequest(headerOf(req, 'x-game-token'), req.headers, secureRequest(req))
}

/** Answer one request: pick the route, authenticate it, run it, serialize the outcome. 处理一次请求：选路由、认证、执行、序列化结果。 */
async function answer(service: GameCharacterService, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1')
  const path = url.pathname.startsWith(CHARACTER_HTTP_PREFIX)
    ? url.pathname.slice(CHARACTER_HTTP_PREFIX.length) || '/'
    : url.pathname
  const method = req.method === 'POST' ? 'POST' : 'GET'
  try {
    const matched = ROUTES.find(candidate => candidate.method === method && match(candidate.pattern, path) !== undefined)
    if (matched === undefined) throw refuse('GAME_NOT_FOUND', `no route ${method} ${path}`)
    const principal = await principalOfRoute(service, matched.access, req)
    const body = method === 'POST' ? await readJson(req) : undefined
    const view: RequestView = { method, params: match(matched.pattern, path) ?? {}, body, query: url.searchParams, principal }
    writeJson(res, 200, { ok: true, data: await matched.handle(service, view) })
  } catch (error: unknown) {
    if (error instanceof GameError) {
      writeJson(res, error.status, { ok: false, code: error.code, message: error.message, details: error.details })
      return
    }
    writeJson(res, 500, { ok: false, code: 'GAME_INTERNAL', message: error instanceof Error ? error.message : String(error) })
  }
}

/**
 * Mount the character API.
 * @param ctx - the owning context; must carry `webServer`.
 * @param service - the character service.
 * @returns the disposer unregistering the prefix.
 */
export function mountCharacterHttp(ctx: Context, service: GameCharacterService): () => void {
  return ctx.effect(() => {
    const dispose = ctx.webServer.register({
      kind: 'prefix', path: CHARACTER_HTTP_PREFIX, handler: async (req, res) => { await answer(service, req, res) },
    })
    return () => { dispose() }
  }, 'game-character:http')
}
