/**
 * The entry handler: turns a fixed-key request into an official browser
 * session.
 *
 * The launch token is generated inside the official Connection service for
 * every process start and is not exposed for reading. This plugin therefore
 * never touches it: when the key verifies, the handler asks Connection for the
 * current exchange URL (`authenticatedUrl`) and redirects the browser there.
 * The official `authorizeIndex` then verifies that always-current token and
 * mints the ordinary `dsh-auth-*` cookie. Nothing about token generation,
 * verification, or cookie format is reimplemented here.
 *
 * 入口处理器：把固定 key 请求转成官方浏览器会话。
 *
 * launch token 由官方 Connection 服务在每个进程启动时生成，且不对外开放读取。
 * 因此本插件完全不碰它：key 校验通过后，处理器向 Connection 索要当次的兑换
 * URL（`authenticatedUrl`）并把浏览器重定向过去，由官方 `authorizeIndex` 校验
 * 这个永远最新的 token 并铸出普通 `dsh-auth-*` Cookie。token 的生成、校验与
 * Cookie 格式一律不在此重新实现。
 * @module src/entry
 */

import { readFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { HostConnectionHandle } from '@deepseek-ai/dsh-client-connection'
import { admitsKey, carriesKey } from './key.js'
import { renderKeyPage } from './key-page.js'
import { html, page, refuse, redirect } from './respond.js'
import type { GateFailureCode, GateRequest, GateResponse } from './types.js'

/** What the entry handler needs from the surrounding plugin. 入口处理器所需的外围事实。 */
export interface EntryPolicy {
  /** The configured fixed key. 配置的固定 key。 */
  readonly apiKey: string
  /** Header consulted for the key, when header keys are enabled. 启用请求头方式时读取 key 的头名。 */
  readonly headerName: string | undefined
  /** Whether the query string may carry the key. 是否允许查询串携带 key。 */
  readonly allowQuery: boolean
}

/**
 * The index renderer this gate serves through.
 *
 * The official `renderIndex` takes `(html, peer)` on the running host while the
 * published type bundle declares one argument, so the pair is named here once.
 *
 * 本门禁据以提供入口页的渲染器。
 *
 * 运行中宿主的官方 `renderIndex` 取 `(html, peer)`，而已发布类型包只声明一个参数，
 * 因此在这里一次性指明这对参数。
 */
export interface IndexRenderer {
  renderIndex(html: string, peer?: unknown): string
}

/** The services the entry handler closes over. 入口处理器闭包持有的服务。 */
export interface EntryServices {
  readonly connection: HostConnectionHandle
  /** The web carrier, for rendering the served index. Web 载体，用于渲染所服务的入口页。 */
  readonly webServer: IndexRenderer
  /** Absolute listener origin; the exchange base must be absolute. 绝对监听器 origin；兑换 base 必须绝对。 */
  readonly origin: string
  /** Absolute path of index.html inside the frontend dist root. 前端 dist 根内 index.html 的绝对路径。 */
  readonly distIndex: string
}

/**
 * Build the structured refusal for a failed key check.
 * @param req - the request being refused.
 * @param policy - the key policy in force.
 * @returns the failure to report.
 */
function keyFailure(req: GateRequest, policy: EntryPolicy): { code: GateFailureCode, status: 401, keySource: 'query' | 'header' | 'either' } {
  const options = { headerName: policy.headerName, allowQuery: policy.allowQuery }
  const source = policy.allowQuery && policy.headerName !== undefined
    ? 'either'
    : policy.allowQuery ? 'query' : 'header'
  return { code: carriesKey(req, options) ? 'API_KEY_INVALID' : 'API_KEY_MISSING', status: 401, keySource: source }
}

/**
 * Build the absolute exchange URL on the authority the browser is actually
 * browsing.
 *
 * The minted cookie is host-scoped, so redirecting to the configured origin
 * (say `127.0.0.1`) from a `localhost` visit would drop the cookie and bounce
 * the user straight back. The request's own `Host` header names the authority
 * that must carry it.
 *
 * 以浏览器实际访问的 authority 构造绝对兑换 URL。
 *
 * 铸出的 Cookie 按主机隔离：若从 `localhost` 访问却重定向到配置的 origin
 * （如 `127.0.0.1`），Cookie 不会被携带，用户会被立刻弹回。请求自身的 `Host`
 * 头指明了那个必须保留的 authority。
 * @param services - the closed-over services.
 * @param req - the entry request.
 * @returns an absolute tokenized URL on the request's own authority.
 */
export function exchangeUrl(services: EntryServices, req: GateRequest): string {
  const tokenized = new URL(services.connection.authenticatedUrl(`${services.origin}/`))
  const host = req.headers.host
  if (typeof host === 'string' && host.length > 0) {
    tokenized.protocol = new URL(services.origin).protocol
    tokenized.host = host
  }
  return tokenized.toString()
}

/** Report whether the request already carries an exchanged browser cookie. 判断请求是否已携带兑换后的浏览器 Cookie。 */
export function hasBrowserCookie(req: GateRequest): boolean {
  return String(req.headers.cookie ?? '').includes('dsh-auth-')
}

/**
 * Report whether the request is the official launch-token exchange hop.
 *
 * Connection's exchange arrives as `GET /?token=<process token>`; this gate
 * must hand that hop to the official authorization, never judge it by key.
 *
 * 判断请求是否是官方 launch-token 兑换的那一跳。
 *
 * Connection 的兑换以 `GET /?token=<进程 token>` 到达；本门禁必须把这一跳交给
 * 官方授权，绝不用 key 去判定它。
 * @param req - the incoming request.
 * @returns true when the URL carries a `token` query parameter.
 */
export function hasExchangeToken(req: GateRequest): boolean {
  if (req.url === undefined) return false
  return new URL(req.url, 'http://dsh.invalid').searchParams.has('token')
}

/**
 * Serve the rendered SPA index for the owner's shared browser Peer.
 *
 * This plugin claims `exact /`, so the official fallback never runs for it and
 * the index must be rendered here. The `<base href="./">` goes in after all
 * index transforms, so it precedes every reference they insert.
 *
 * 为所有者的共享浏览器 Peer 提供渲染后的 SPA 入口页。
 *
 * 本插件占用了 `exact /`，官方 fallback 因此不会为它运行，入口页必须在这里渲染。
 * `<base href="./">` 在所有 index 变换之后插入，从而先于它们新增的任何引用。
 * @param services - the closed-over services.
 * @param res - the response to own.
 */
async function serveIndex(services: EntryServices, res: GateResponse): Promise<void> {
  const rendered = services.webServer.renderIndex(
    await readFile(services.distIndex, 'utf8'),
    services.connection.browserPeer,
  )
  html(res, rendered.replace(/<head(?:\s[^>]*)?>/i, open => `${open}<base href="./">`))
}

/**
 * Report whether a request is a browser navigation, which should receive the
 * key page rather than a plain-text refusal.
 *
 * The entry route only serves an HTML document, so a GET there is a navigation
 * worth answering with a form. Any other method is a programmatic caller and
 * keeps the machine-readable text body.
 *
 * 判断请求是否是浏览器导航——它应收到密钥页而不是纯文本拒绝。
 *
 * 入口路由只服务一个 HTML 文档，因此该路径上的 GET 是值得用表单回应的导航。
 * 其余方法属于程序化调用方，保留机器可读的文本正文。
 * @param req - the incoming request.
 * @returns true for GET and HEAD. GET 与 HEAD 返回 true。
 */
function isNavigation(req: GateRequest): boolean {
  return req.method === undefined || req.method === 'GET' || req.method === 'HEAD'
}

/** One response the official authorization produced. 官方授权产生的一次响应。 */
interface CapturedWrite {
  readonly status: number
  readonly headers: Readonly<Record<string, string>>
  readonly body: string | undefined
}

/**
 * Wrap the official authorization's response so its decision can be inspected
 * before it is committed.
 *
 * The official `authorizeIndex` writes either a redirect (mint or bounce) or a
 * bare 401 and returns a boolean. A 401 there must not be the entry's final
 * answer — a browser holding a stale token or an expired cookie would be
 * stranded with no way to present its key. Capturing the write lets this gate
 * replay a redirect verbatim and replace a refusal with the key page.
 *
 * 包装官方授权的响应，使其决定在提交前可被检视。
 *
 * 官方 `authorizeIndex` 要么写重定向（铸造或跳转），要么写裸 401，并返回布尔值。
 * 那里的 401 绝不能成为入口的最终答案——否则持旧 token 或过期 Cookie 的浏览器会
 * 被困住，无法提交密钥。捕获写入后，本门禁可以原样重放重定向，并把拒绝换成密钥页。
 * @returns the response to hand the official authorization, plus a reader for what it wrote.
 */
function captureOfficialResponse(): {
  response: ServerResponse
  read: () => CapturedWrite | undefined
} {
  let written: CapturedWrite | undefined
  const response = {
    writeHead(status: number, headers?: Readonly<Record<string, string>>) {
      written = { status, headers: headers ?? {}, body: undefined }
      return response
    },
    end(body?: string) {
      if (written !== undefined) written = { ...written, body }
    },
  }
  return {
    response: response as unknown as ServerResponse,
    read: () => written,
  }
}

/**
 * Replay a captured redirect onto the real response.
 * 把捕获的重定向原样重放到真实响应上。
 * @param res - the real response to own.
 * @param write - what the official authorization wrote.
 */
function replay(res: GateResponse, write: CapturedWrite): void {
  res.writeHead(write.status, write.headers)
  res.end(write.body)
}

/**
 * Answer an entry request whose key has not been accepted yet.
 *
 * A verified key always wins, even when the browser still carries an old token
 * or a stale cookie: that is the recovery path. Otherwise a navigation sees the
 * key page, and a programmatic caller keeps the machine-readable refusal.
 *
 * 处理密钥尚未通过的入口请求。
 *
 * 校验通过的密钥永远优先，即使浏览器仍带着旧 token 或过期 Cookie：这正是恢复
 * 路径。其余情况下，导航请求看到密钥页，程序化调用方保留机器可读拒绝。
 * @param services - closed-over services.
 * @param policy - the key policy in force.
 * @param req - the incoming request.
 * @param res - the response to own.
 * @param expired - a stale token or cookie was just refused. 旧 token 或 Cookie 刚被拒。
 */
function answerKeyEntry(
  services: EntryServices,
  policy: EntryPolicy,
  req: GateRequest,
  res: GateResponse,
  expired: boolean,
): void {
  const options = { headerName: policy.headerName, allowQuery: policy.allowQuery }
  if (admitsKey(req, policy.apiKey, options)) {
    redirect(res, exchangeUrl(services, req))
    return
  }
  const failure = keyFailure(req, policy)
  if (!isNavigation(req)) {
    refuse(res, failure)
    return
  }
  page(
    res,
    renderKeyPage({ failed: failure.code === 'API_KEY_INVALID', expired }),
    failure.status,
    req.method === 'HEAD',
  )
}

/**
 * Handle one SPA entry request.
 *
 * Requests holding the launch token or a `dsh-auth-*` cookie are offered to the
 * official authorization first: its redirect is replayed verbatim and its
 * admission serves the index. When it refuses, the entry does not dead-end —
 * the key page takes over, so a browser with a stale link or an expired cookie
 * can still get in. Requests without either go straight to the key decision.
 *
 * 处理一次 SPA 入口请求。
 *
 * 携带 launch token 或 `dsh-auth-*` Cookie 的请求先交给官方授权：它的重定向原样
 * 重放，它的放行则用于提供入口页。它拒绝时入口不会走进死路——由密钥页接管，持旧
 * 链接或过期 Cookie 的浏览器因此仍能进入。两者皆无的请求直接进入密钥裁定。
 * @param services - closed-over services.
 * @param policy - the key policy in force.
 * @param req - the incoming request.
 * @param res - the response to own.
 */
export async function handleEntry(
  services: EntryServices,
  policy: EntryPolicy,
  req: GateRequest,
  res: GateResponse,
): Promise<void> {
  if (!hasExchangeToken(req) && !hasBrowserCookie(req)) {
    answerKeyEntry(services, policy, req, res, false)
    return
  }
  const official = captureOfficialResponse()
  const admitted = services.connection.authorizeIndex(req as IncomingMessage, official.response)
  if (admitted) {
    await serveIndex(services, res)
    return
  }
  const write = official.read()
  if (write !== undefined && write.status === 303) {
    replay(res, write)
    return
  }
  // The official check refused a stale link or an expired cookie.
  // 官方校验拒绝了旧链接或过期 Cookie。
  answerKeyEntry(services, policy, req, res, true)
}

/**
 * The data-gate listener for the `connection/request` waterfall.
 *
 * The official admission already refused anything without a valid credential,
 * so this listener is the second proof: it re-admits every request and refuses
 * the ones the key gate must not let through. It always calls `next()` when it
 * admits, because a waterfall listener that returns without `next()`
 * short-circuits the whole chain.
 *
 * `connection/request` waterfall 的数据闸门监听器。
 *
 * 官方准入已拒绝任何无有效凭证的请求，因此本监听器是第二道证明：重新准入每条
 * 请求，拒绝 key 门禁不该放行的那些。放行时必定调用 `next()`——不调 `next()`
 * 的 waterfall 监听器会短路整条链。
 * @param services - closed-over services.
 * @returns the waterfall listener.
 */
export function dataGateListener(services: EntryServices): (
  req: IncomingMessage, res: ServerResponse, next: () => Promise<void>,
) => Promise<void> {
  return async (req, res, next) => {
    const admission = services.connection.admit(req)
    if ('rejection' in admission) {
      refuse(res, { code: 'API_UNAUTHENTICATED', status: 401, keySource: 'either' })
      return
    }
    await next()
  }
}
