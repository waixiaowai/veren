/**
 * The gate itself: route handlers and the data-gate waterfall. Unauthenticated
 * browsers only ever reach `/login`, `/auth/**` (the auth framework) and public
 * static assets; a valid auth session re-triggers the official launch
 * token exchange and then serves the SPA index; every authenticated `/api`
 * request is re-checked against the auth session before the bridge.
 * 门禁本体：路由处理器与数据闸门 waterfall。未登录浏览器只能到达 `/login`、
 * `/auth/**`（认证框架）与公开静态资源；持有效认证会话后由插件
 * 代为触发官方 launch token 兑换再提供 SPA 入口；每条已认证的 `/api` 请求在
 * 进入桥接前都要再过一次认证会话校验。
 * @module src/gate
 */

import { readFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import type { HostConnectionHandle } from '@deepseek-ai/dsh-client-connection'
import type { WebServer } from '@deepseek-ai/dsh-host-webserver'
import type { Auth } from '@veren/auth-core'
import { renderLoginPage } from './login-page.js'

/** HTML index response content type. HTML 入口响应的 content type。 */
const HTML_TYPE = 'text/html; charset=utf-8'

/** Login page path. 登录页路径。 */
export const LOGIN_PATH = '/login'

/** Minimal cache policy shared by every gate response. 门禁响应共用的最简缓存策略。 */
const NO_STORE = { 'cache-control': 'no-store' }

/**
 * The WebServer service plus the origin/protocol facts newer host builds
 * carry. Both members are optional: host 0.2.0-rc.2 exposes neither, and
 * {@link resolveListenerFacts} falls back to the port/host getters then.
 * WebServer 服务加上较新宿主构建携带的 origin/protocol 事实。两个成员均可选：
 * 0.2.0-rc.2 宿主两者皆无，此时由 {@link resolveListenerFacts} 回退到
 * port/host getter。
 */
export type GateWebServer = WebServer & {
  /** Root URL of the bound listener, e.g. `http://127.0.0.1:3080`. 监听器根 URL。 */
  getOrigin?: () => string
  /**
   * Render the index for one Peer. The published rc.2 type bundle still
   * declares the one-argument form while the running host takes
   * `(html, peer)` — the same source-level gap as `getOrigin`/`protocol`.
   * 为某个 Peer 渲染入口页。已发布的 rc.2 类型包仍声明单参形态，而运行中宿主取
   * `(html, peer)`——与 `getOrigin`/`protocol` 同一类源码级缺口。
   */
  renderIndex?: (html: string, peer?: unknown) => string
  /** The protocol the listener speaks, from TLS config only. 监听器协议，仅由 TLS 配置决定。 */
  readonly protocol?: 'http:' | 'https:'
  /** Listening port (present on every host build). 监听端口（所有宿主构建都有）。 */
  readonly port?: number
  /** Configured bind address (present on every host build). 配置的绑定地址（所有宿主构建都有）。 */
  readonly host?: string
}

/**
 * Resolve the listener origin and TLS fact across host builds. Newer hosts
 * expose `getOrigin()`/`protocol`; rc.2 exposes neither, so the caller's
 * explicit `publicOrigin` config wins there, and the last resort derives a
 * plain-HTTP origin from the port/host getters.
 * 跨宿主构建解析监听器 origin 与 TLS 事实。较新宿主暴露 `getOrigin()`/
 * `protocol`；rc.2 两者皆无，此时调用方显式的 `publicOrigin` 配置优先，
 * 最后手段是从 port/host getter 推导纯 HTTP origin。
 * @param webServer - The web carrier service.
 * @param publicOrigin - Explicit origin override from config, or undefined.
 * @param warn - Diagnostic sink for the fallback derivation.
 * @returns the origin and whether cookies must carry `Secure`.
 */
export function resolveListenerFacts(
  webServer: GateWebServer,
  publicOrigin: string | undefined,
  warn: (message: string) => void,
): { origin: string, secure: boolean } {
  if (typeof webServer.getOrigin === 'function') {
    return { origin: webServer.getOrigin(), secure: webServer.protocol === 'https:' }
  }
  if (publicOrigin !== undefined && publicOrigin !== '') {
    return { origin: publicOrigin, secure: publicOrigin.startsWith('https:') }
  }
  if (webServer.port === undefined || webServer.host === undefined) {
    throw new Error(
      'web-login-gate: this host build exposes neither webServer.getOrigin()/protocol nor port/host — '
      + 'set the plugin config publicOrigin explicitly',
    )
  }
  warn('web-login-gate: this host build has no webServer.getOrigin()/protocol; '
    + `deriving plain-HTTP origin from host/port (${webServer.host}:${String(webServer.port)}) — `
    + 'set config publicOrigin for HTTPS deployments')
  return { origin: `http://${webServer.host}:${String(webServer.port)}`, secure: false }
}

/** Services the gate closes over. 门禁闭包持有的服务。 */
export interface GateServices {
  readonly webServer: GateWebServer
  readonly connection: HostConnectionHandle
  readonly auth: Auth
  /** Absolute path of index.html inside the dist root. dist 根内 index.html 的绝对路径。 */
  readonly distIndex: string
}

/** Convert node request headers to a fetch Headers object. node 请求头转 fetch Headers。 */
function headersOf(req: IncomingMessage): Headers {
  const headers = new Headers()
  for (const [name, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) value.forEach(entry => headers.append(name, entry))
    else if (value !== undefined) headers.set(name, value)
  }
  return headers
}

/** Read the whole request body (auth payloads are tiny JSON). 读取整个请求体（认证载荷都是小 JSON）。 */
async function bodyOf(req: IncomingMessage): Promise<Uint8Array | undefined> {
  if (req.method === 'GET' || req.method === 'HEAD') return undefined
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks)
}

/** Translate one node request into the fetch Request the framework expects. 将 node 请求翻译为认证框架期望的 fetch Request。 */
async function toWebRequest(req: IncomingMessage, origin: string): Promise<Request> {
  return new Request(origin + (req.url ?? '/'), {
    method: req.method,
    headers: headersOf(req),
    body: await bodyOf(req),
    // undici requires the duplex hint whenever a streaming body is present.
    // 只要存在流式 body，undici 就要求 duplex 提示。
    ...(req.method === 'GET' || req.method === 'HEAD' ? {} : { duplex: 'half' }),
  } as RequestInit)
}

/** Write one fetch Response onto the node response, Set-Cookie list included. 将 fetch Response 写回 node 响应，含 Set-Cookie 列表。 */
async function writeResponse(res: ServerResponse, response: Response): Promise<void> {
  const headers: Record<string, string | string[]> = {}
  response.headers.forEach((value, name) => {
    if (name === 'set-cookie') return
    headers[name] = value
  })
  const cookies = response.headers.getSetCookie()
  if (cookies.length > 0) headers['set-cookie'] = cookies
  res.writeHead(response.status, headers)
  res.end(response.body === null ? undefined : Buffer.from(await response.arrayBuffer()))
}

/** 303 redirect with the gate's no-store policy. 带门禁 no-store 策略的 303 重定向。 */
function redirect(res: ServerResponse, location: string): void {
  res.writeHead(303, { ...NO_STORE, location, 'referrer-policy': 'no-referrer' })
  res.end()
}

/** 401 that never distinguishes missing session from expired session. 不区分“无会话/会话过期”的 401。 */
function unauthorized(res: ServerResponse): void {
  res.writeHead(401, { ...NO_STORE, 'content-type': 'text/plain; charset=utf-8' })
  res.end('login required\n')
}

/** Resolve the auth-framework session of one request, if any. 解析请求的认证框架会话（若有）。 */
export async function sessionOf(services: GateServices, req: IncomingMessage): Promise<unknown> {
  const session = await services.auth.api.getSession({ headers: headersOf(req) }) as { session?: unknown } | null
  return session?.session ?? null
}

/** Serve the framework handler for one `/auth/**` request. 将 `/auth/**` 请求交给认证框架处理。 */
export async function handleAuth(services: GateServices, req: IncomingMessage, res: ServerResponse, origin: string): Promise<void> {
  await writeResponse(res, await services.auth.handler(await toWebRequest(req, origin)))
}

/** Serve the public login page. 提供公开登录页。 */
export function handleLoginPage(res: ServerResponse, origin: string): void {
  res.writeHead(200, { ...NO_STORE, 'content-type': HTML_TYPE })
  res.end(renderLoginPage())
}

/**
 * Serve the rendered SPA index after Connection authorized it.
 *
 * The host's `renderIndex` takes the Peer the page speaks for; a browser
 * admitted by the launch-token exchange is the owner's shared browser Peer,
 * which is exactly how `frontend-static` calls it. Passing no Peer leaves the
 * injection collector without a scope, and the host answers 400.
 * 在 Connection 授权后提供渲染好的 SPA 入口。
 *
 * 宿主的 `renderIndex` 需要「这页所代表的 Peer」：经启动 token 兑换放行的浏览器
 * 就是所有者的共享浏览器 Peer，官方 `frontend-static` 正是这样调用。不传 Peer
 * 会让注入收集器失去作用域，宿主回 400。
 */
async function serveIndex(services: GateServices, res: ServerResponse): Promise<void> {
  // 成员调用，绝不解构：cordis 的服务包装靠 receiver 找到实例，`const f =
  // webServer.renderIndex` 之后 `this` 就是 undefined（真机 500 的根因）。
  // 类型面：宿主取 (html, peer)，已发布类型包仍只有单参形态。
  // A member call, never destructured: cordis's service wrapper resolves the
  // instance through the receiver, so `const f = webServer.renderIndex` leaves
  // `this` undefined (the root cause of the live 500). The type face is the
  // source-level (html, peer) pair; the published bundle still declares one.
  const withPeer = services.webServer as GateWebServer & {
    renderIndex: (html: string, peer?: unknown) => string
  }
  const html = withPeer.renderIndex(await readFile(services.distIndex, 'utf8'), services.connection.browserPeer)
  const body = html.replace(/<head(?:\s[^>]*)?>/i, (open: string) => `${open}<base href="./">`)
  res.writeHead(200, { ...NO_STORE, 'content-type': HTML_TYPE })
  res.end(body)
}

/**
 * Build the tokenized exchange URL on the authority the browser is actually
 * browsing. The session cookie is host-scoped, so redirecting to
 * `authenticatedUrl`'s configured origin (e.g. `127.0.0.1`) from a `localhost`
 * visit would drop the cookie and bounce the user back to the login page —
 * the request's own Host header names the authority that carries it.
 * 以浏览器实际访问的 authority 构造带 token 的兑换 URL。会话 Cookie 按
 * 主机隔离：若从 `localhost` 访问却重定向到 `authenticatedUrl` 配置的 origin
 * （如 `127.0.0.1`），Cookie 不会被携带，用户会被弹回登录页——请求自身的
 * Host 头指明了应保留的 authority。
 * @param services - The gate services.
 * @param req - The incoming entry request.
 * @param origin - The configured listener origin (protocol + fallback authority).
 * @returns an absolute tokenized URL on the request's own authority.
 */
export function sameAuthorityTokenUrl(services: GateServices, req: IncomingMessage, origin: string): string {
  // `authenticatedUrl` requires an absolute base (`new URL(baseUrl)`).
  // `authenticatedUrl` 要求绝对地址作为 base（内部 `new URL(baseUrl)`）。
  const tokenized = new URL(services.connection.authenticatedUrl(`${origin}/`))
  const configured = new URL(origin)
  const host = req.headers.host
  if (typeof host === 'string' && host.length > 0) {
    tokenized.protocol = configured.protocol
    tokenized.host = host
  }
  return tokenized.toString()
}

/**
 * Gate one SPA entry request (`/` or `/index.html`):
 * 1. no auth session → 303 to the login page (the launch token in the
 *    URL is dropped, so no `dsh-auth-*` cookie can ever be minted here);
 * 2. session but no token in the URL → re-trigger the official exchange by
 *    redirecting to the tokenized URL Connection produces;
 * 3. session + token → `authorizeIndex` mints the `dsh-auth-*` cookie and
 *    redirects to the clean path, or an existing cookie lets us serve index.
 * 门禁处理 SPA 入口请求（`/` 或 `/index.html`）：
 * 1. 无认证会话 → 303 到登录页（丢弃 URL 中的 launch token，因此这里
 *    永远不会铸出 `dsh-auth-*` Cookie）；
 * 2. 有会话但 URL 无 token → 重定向到 Connection 生成的带 token URL，
 *    代为重新触发官方兑换；
 * 3. 会话 + token → `authorizeIndex` 铸出 `dsh-auth-*` Cookie 并重定向到干净
 *    路径；已有 Cookie 时直接提供入口页。
 */
export async function handleIndex(services: GateServices, req: IncomingMessage, res: ServerResponse, origin: string): Promise<void> {
  if (await sessionOf(services, req) === null) {
    redirect(res, LOGIN_PATH)
    return
  }
  const url = new URL(req.url ?? '/', 'http://dsh.invalid')
  // An already-exchanged browser carries a `dsh-auth-*` cookie (Connection's
  // stable prefix): delegate to Connection, which serves authorization for it.
  // Without token and cookie, re-trigger the official exchange by redirecting
  // to the tokenized URL; with a token, Connection owns the mint response.
  // 已兑换的浏览器携带 `dsh-auth-*` Cookie（Connection 的稳定前缀）：委托
  // Connection 判定。既无 token 也无 Cookie 时重定向到带 token URL 代为触发
  // 兑换；有 token 时铸造响应归 Connection。
  const exchanged = String(req.headers.cookie ?? '').includes('dsh-auth-')
  if (!url.searchParams.has('token') && !exchanged) {
    // The exchange URL keeps the request's own authority so the session
    // cookie travels with the redirect (host-scoped cookies).
    // 兑换 URL 保持请求自身的 authority，会话 Cookie 才能随跳转携带
    // （Cookie 按主机隔离）。
    redirect(res, sameAuthorityTokenUrl(services, req, origin))
    return
  }
  if (!services.connection.authorizeIndex(req, res)) return
  await serveIndex(services, res)
}

/**
 * The data-gate waterfall listener: every admitted `/api` request re-proves
 * the auth session before its body transfers; denial short-circuits
 * the waterfall on purpose (the 401 response is fully owned here).
 * 数据闸门 waterfall 监听器：每条已准入的 `/api` 请求在传输 body 前再次证明
 * 认证会话；拒绝时有意短路 waterfall（401 响应完全由本监听器负责）。
 * @param services - The gate services.
 * @returns the waterfall listener.
 */
export function dataGateListener(services: GateServices): (
  req: IncomingMessage, res: ServerResponse, next: () => Promise<void>,
) => Promise<void> {
  return async (req, res, next) => {
    if (await sessionOf(services, req) === null) {
      unauthorized(res)
      return
    }
    await next()
  }
}

/**
 * Register every gate route and the data-gate waterfall on one context; all
 * registrations are effects so unloading disposes them in reverse order.
 * @param ctx - The plugin context.
 * @param services - The gate services.
 * @param origin - Listener origin for auth framework requests.
 */
export function installGate(ctx: Context, services: GateServices, origin: string): void {
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact', path: '/',
    handler: (req, res) => handleIndex(services, req, res, origin),
  }), 'web-login-gate: / route')
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact', path: '/index.html',
    handler: (req, res) => handleIndex(services, req, res, origin),
  }), 'web-login-gate: /index.html route')
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact', path: LOGIN_PATH,
    handler: (_req, res) => handleLoginPage(res, origin),
  }), `web-login-gate: ${LOGIN_PATH} route`)
  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix', path: '/auth',
    handler: (req, res) => handleAuth(services, req, res, origin),
  }), 'web-login-gate: /auth prefix route')
  ctx.effect(() => ctx.on('connection/request', dataGateListener(services)), 'web-login-gate: connection/request data gate')
}
