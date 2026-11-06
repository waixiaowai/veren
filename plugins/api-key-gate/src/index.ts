/**
 * @veren/web-api-key-gate — reach the dsh Web GUI through one fixed API key
 * instead of the per-launch random token.
 *
 * The official launcher mints a fresh process token on every start, so the
 * printed `/?token=…` URL changes and cannot be bookmarked. This plugin adds a
 * front authorization on the SPA entry: a browser presenting the configured
 * key is redirected to Connection's current exchange URL, and the official
 * token exchange mints the ordinary `dsh-auth-*` cookie exactly as it always
 * would. The token is never read, replaced, or reimplemented — the always
 * current one is obtained from `ctx.connection.authenticatedUrl()` at request
 * time.
 *
 * Composition points only: the free `exact /` and `exact /index.html` seats,
 * `ctx.connection.authenticatedUrl()` / `authorizeIndex()` / `admit()`, and
 * the `connection/request` waterfall. No official package is modified, and no
 * route the official plugins own (`/api`, `/connect`, …) is registered.
 *
 * @veren/web-api-key-gate —— 用固定 API Key 访问 dsh Web GUI，替代每次启动都会
 * 更换的随机 token。
 *
 * 官方启动器在每次启动时都会新铸一个进程 token，因此打印出的 `/?token=…` 链接
 * 每次不同、无法收藏。本插件在 SPA 入口加一道前置授权：携带正确 key 的浏览器被
 * 重定向到 Connection 当次的兑换 URL，由官方 token 兑换照旧铸出普通
 * `dsh-auth-*` Cookie。token 全程不被读取、不被替换、不被重新实现——请求发生时
 * 从 `ctx.connection.authenticatedUrl()` 取永远最新的那一个。
 *
 * 仅使用官方组合点：空闲的 `exact /` 与 `exact /index.html` 路由位、
 * `ctx.connection.authenticatedUrl()` / `authorizeIndex()` / `admit()`，以及
 * `connection/request` waterfall。不修改任何官方包，也不注册官方插件已占用的
 * 路由（`/api`、`/connect` 等）。
 * @module @veren/web-api-key-gate
 */

import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { dataGateListener, handleEntry } from './entry.js'
import type { EntryPolicy, EntryServices, IndexRenderer } from './entry.js'
import { DEFAULT_KEY_HEADER } from './key.js'
import { resolveListenerFacts } from './listener.js'
import type { GateWebServer } from './listener.js'

/** Service token, doubling as the plugin display name. 服务令牌，兼作插件显示名。 */
export const name = 'web-api-key-gate'

/**
 * Dependencies: the web carrier (route seats) and Connection (key exchange,
 * official index authorization, and the data-gate waterfall event).
 * 依赖：Web 载体（路由位）与 Connection（兑换、官方入口授权，以及数据闸门
 * waterfall 事件）。
 */
export const inject = ['webServer', 'connection'] as const

/** Normalized plugin config. 归一化的插件配置。 */
export interface Config {
  /**
   * The fixed access key. Required: an empty or missing key fails the plugin
   * load, so the Web server never degrades to a silently ungated state.
   * 固定访问密钥。必填：空或缺失会让插件加载失败，Web 服务器绝不会静默降级为
   * 无门禁状态。
   */
  apiKey: string
  /**
   * Accept the key from the URL query string (default). Browser bookmarks can
   * only carry it this way, at the cost of it appearing in history and proxy
   * logs; set false to require the header instead.
   * 是否接受查询串携带 key（默认）。浏览器书签只能用这种方式携带，代价是 key 会
   * 出现在历史与反代日志里；置 false 则改为只认请求头。
   */
  allowQueryParam: boolean
  /**
   * Header carrying the key when not using the query string. Empty disables
   * the header path.
   * 不走查询串时承载 key 的请求头。空串表示关闭请求头方式。
   */
  keyHeader: string
  /**
   * Explicit listener origin for host builds without
   * `webServer.getOrigin()`. Only used on such builds.
   * 针对没有 `webServer.getOrigin()` 的宿主构建的显式监听器 origin。仅在此类
   * 构建上使用。
   */
  publicOrigin?: string
  /**
   * Absolute path of index.html inside the frontend dist root. Omit it to let
   * the plugin locate the running runtime's `@deepseek-ai/dsh-web-frontend`
   * package; set it when the deployment replaces that frontend.
   * 前端 dist 根内 index.html 的绝对路径。省略时插件会定位运行中 runtime 的
   * `@deepseek-ai/dsh-web-frontend` 包；部署替换该前端时再显式设置。
   */
  distIndex?: string
}

export const Config: z<Config> = z.object({
  apiKey: z.string().required(),
  allowQueryParam: z.boolean().default(true),
  keyHeader: z.string().default(DEFAULT_KEY_HEADER),
  publicOrigin: z.string(),
  distIndex: z.string(),
})

/**
 * Locate the Web frontend's index through the runtime that composes it.
 *
 * A fixed relative path cannot work across a packaged desktop (app.asar), a
 * source checkout, and a test node, so the package is resolved from the running
 * runtime instead; a deployment that replaces the frontend overrides
 * `config.distIndex`.
 *
 * 通过组合它的运行时定位 Web 前端入口。
 *
 * 固定相对路径无法同时适用于打包桌面端（app.asar）、源码检出与测试节点，因此改为
 * 从运行中 runtime 解析该包；替换前端的部署用 `config.distIndex` 覆盖。
 * @returns the absolute index path, or `''` when the frontend is absent.
 */
function defaultDistIndex(): string {
  try {
    return join(
      dirname(createRequire(import.meta.url).resolve('@deepseek-ai/dsh-web-frontend/package.json')),
      'dist',
      'index.html',
    )
  } catch {
    return ''
  }
}

/**
 * Resolve the SPA entry: use the configured path when given, otherwise locate
 * the running runtime's frontend package. An unresolvable entry fails the load
 * loudly — this plugin owns `exact /` and must never serve a broken index.
 * 解析 SPA 入口：优先使用配置路径，否则定位运行中 runtime 的前端包。解析失败会让
 * 加载显式失败——本插件占用了 `exact /`，绝不能服务一个坏掉的入口页。
 * @param configured - The `distIndex` config value. `distIndex` 配置值。
 * @returns the absolute index path. index.html 的绝对路径。
 */
function resolveDistIndex(configured: string | undefined): string {
  const distIndex = configured === undefined || configured === ''
    ? defaultDistIndex()
    : configured
  if (distIndex === '') {
    throw new Error(
      'web-api-key-gate: cannot locate @deepseek-ai/dsh-web-frontend/dist/index.html; '
      + 'set config.distIndex to the Web frontend entry of this deployment',
    )
  }
  return distIndex
}

/**
 * Resolve the key policy from validated config.
 *
 * The two carriers may not both be switched off: a gate that accepts no key
 * would refuse every entry, which is a misconfiguration worth failing on at
 * load rather than at the first request.
 *
 * 从已校验配置解析 key 策略。
 *
 * 两种传递方式不能同时关闭：不接受任何 key 的门禁会拒绝所有入口，这属于值得在
 * 加载期就失败、而不是等到第一次请求才暴露的配置错误。
 * @param config - the validated plugin config.
 * @returns the policy the handlers enforce.
 */
function resolvePolicy(config: Config): EntryPolicy {
  const headerName = config.keyHeader.trim() === '' ? undefined : config.keyHeader.trim()
  if (!config.allowQueryParam && headerName === undefined) {
    throw new Error(
      'web-api-key-gate: allowQueryParam is off and keyHeader is empty, so no request could ever present a key',
    )
  }
  if (config.apiKey.trim() === '') {
    throw new Error('web-api-key-gate: config.apiKey is empty; set a non-empty fixed access key')
  }
  return { apiKey: config.apiKey, headerName, allowQuery: config.allowQueryParam }
}

/**
 * Install the entry routes and the data gate. Every registration goes through
 * `ctx.effect`, so unloading the plugin removes them in reverse order and
 * leaves no listener behind.
 * 安装入口路由与数据闸门。所有注册都走 `ctx.effect`，因此卸载插件会逆序移除它们，
 * 不残留任何监听器。
 * @param ctx - the plugin context.
 * @param services - the closed-over services.
 * @param policy - the key policy in force.
 */
export function installGate(ctx: Context, services: EntryServices, policy: EntryPolicy): void {
  const handler = (req: Parameters<typeof handleEntry>[2], res: Parameters<typeof handleEntry>[3]): void => {
    // The route handler owns the full lifecycle; a rejection there must not
    // escape as an unhandled rejection.
    // 路由处理器拥有完整生命周期；其中的拒绝绝不能变成未处理的 rejection。
    void handleEntry(services, policy, req, res).catch((error: unknown) => {
      ctx.logger.warn(error instanceof Error ? error : new Error(String(error)))
    })
  }
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/',
    handler,
  }), 'web-api-key-gate: / route')
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/index.html',
    handler,
  }), 'web-api-key-gate: /index.html route')
  ctx.effect(
    () => ctx.on('connection/request', dataGateListener(services)),
    'web-api-key-gate: connection/request data gate',
  )
}

/**
 * Plugin entry: settle the listener facts, resolve the key policy and the SPA
 * entry, then install the gate. Any failure fails the plugin load loudly.
 * 插件入口：确定监听器事实、解析 key 策略与 SPA 入口，然后安装门禁。任何失败都让
 * 插件加载显式失败。
 * @param ctx - plugin context.
 * @param config - validated plugin config.
 */
export const apply = (ctx: Context, config: Config): void => {
  // Source-level surface: newer hosts carry getOrigin()/protocol, older type
  // bundles do not, and resolveListenerFacts handles both.
  // 源码级表面：较新宿主带 getOrigin()/protocol，较旧类型包不带，
  // resolveListenerFacts 兼顾两者。
  const webServer = ctx.webServer as GateWebServer
  const { origin } = resolveListenerFacts(webServer, config.publicOrigin, message => {
    ctx.logger.warn(new Error(message))
  })
  const policy = resolvePolicy(config)
  const distIndex = resolveDistIndex(config.distIndex)
  // A member call, never destructured: cordis's service wrapper resolves the
  // instance through the receiver.
  // 成员调用，绝不解构：cordis 的服务包装靠 receiver 找到实例。
  const renderer: IndexRenderer = {
    renderIndex: (markup, peer) => (webServer as GateWebServer & IndexRenderer).renderIndex(markup, peer),
  }
  installGate(ctx, { connection: ctx.connection, webServer: renderer, origin, distIndex }, policy)
}
