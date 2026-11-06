/**
 * Listener fact resolution.
 *
 * The running host's WebServer sometimes carries `getOrigin()`/`protocol`
 * (source-level surface) and sometimes does not (the published rc.2 type
 * bundle). The gate needs only two facts: an absolute base URL for the token
 * exchange and whether the listener serves TLS. Those are resolved here once,
 * so every handler downstream reads settled values.
 *
 * 监听器事实解析。
 *
 * 运行中的宿主 WebServer 有时带 `getOrigin()`/`protocol`（源码级表面），有时
 * 不带（已发布的 rc.2 类型包）。门禁只需要两个事实：token 兑换用的绝对 base
 * URL，以及监听器是否走 TLS。二者在此一次性解析，下游处理器只读已定值。
 * @module src/listener
 */

import type { WebServer } from '@deepseek-ai/dsh-host-webserver'

/**
 * The WebServer service plus the origin/protocol facts newer host builds
 * carry. Both members are optional on purpose: older builds expose neither.
 * WebServer 服务加上较新宿主构建携带的 origin/protocol 事实。两个成员都有意
 * 设为可选：更旧的构建两者皆无。
 */
export type GateWebServer = WebServer & {
  /** Root URL of the bound listener, e.g. `http://127.0.0.1:3080`. 监听器根 URL。 */
  getOrigin?: () => string
  /** The protocol the listener speaks, from TLS config only. 监听器协议，仅由 TLS 配置决定。 */
  readonly protocol?: 'http:' | 'https:'
  /** Listening port (present on every host build). 监听端口（所有宿主构建都有）。 */
  readonly port?: number
  /** Configured bind address (present on every host build). 配置的绑定地址。 */
  readonly host?: string
}

/** The two listener facts every handler depends on. 所有处理器依赖的两个监听器事实。 */
export interface ListenerFacts {
  /** Absolute base URL used to build the tokenized exchange URL. 用于构造带 token 兑换 URL 的绝对 base。 */
  readonly origin: string
}

/**
 * Resolve the listener origin across host builds.
 *
 * Order: the live `getOrigin()` reading, then the caller's explicit
 * `publicOrigin`, then a plain-HTTP derivation from the port/host getters.
 * A build exposing none of them fails loudly rather than serving a gate that
 * points at the wrong authority.
 *
 * 跨宿主构建解析监听器 origin。
 *
 * 顺序：实时 `getOrigin()` 读数 → 调用方显式 `publicOrigin` → 由 port/host
 * getter 推导纯 HTTP origin。三者皆无的构建显式失败，而不是让门禁指向错误的
 * authority。
 * @param webServer - the web carrier service.
 * @param publicOrigin - explicit origin override from config, or undefined.
 * @param warn - diagnostic sink for the fallback derivation.
 * @returns the settled listener facts.
 */
export function resolveListenerFacts(
  webServer: GateWebServer,
  publicOrigin: string | undefined,
  warn: (message: string) => void,
): ListenerFacts {
  if (typeof webServer.getOrigin === 'function') {
    return { origin: webServer.getOrigin() }
  }
  if (publicOrigin !== undefined && publicOrigin !== '') {
    return { origin: publicOrigin }
  }
  if (webServer.port === undefined || webServer.host === undefined) {
    throw new Error(
      'web-api-key-gate: this host build exposes neither webServer.getOrigin()/protocol nor port/host — '
      + 'set the plugin config publicOrigin explicitly',
    )
  }
  warn('web-api-key-gate: this host build has no webServer.getOrigin(); deriving a plain-HTTP origin from '
    + `host/port (${webServer.host}:${String(webServer.port)}) — set config publicOrigin for HTTPS deployments`)
  return { origin: `http://${webServer.host}:${String(webServer.port)}` }
}
