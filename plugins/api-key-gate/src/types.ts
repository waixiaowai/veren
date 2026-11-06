/**
 * Types shared by the api-key gate modules. Types only — no runtime code, per
 * the package rules.
 * api-key 门禁各模块共用的类型。只放类型——按包规范不含任何运行时代码。
 * @module src/types
 */

import type { IncomingMessage } from 'node:http'

/**
 * Request facts this gate reads. Both members are optional exactly like the
 * official `ConnectionIndexRequest`, whose structural contract
 * `ctx.connection.authorizeIndex` accepts.
 * 本门禁读取的请求事实。两个成员与官方 `ConnectionIndexRequest` 一样可选，
 * 其结构化契约正是 `ctx.connection.authorizeIndex` 所接受的。
 */
export type GateRequest = Pick<IncomingMessage, 'headers' | 'method' | 'url'>

/**
 * Minimal response surface the gate writes through. Deliberately structural so
 * handlers stay unit-testable without a real socket.
 * 门禁写响应所用的最小表面。刻意保持结构化，处理器无需真实 socket 即可单测。
 */
export interface GateResponse {
  writeHead(status: number, headers?: Readonly<Record<string, string>>): unknown
  end(body?: string): unknown
}

/** Why a request was refused, as a stable machine-readable code. 请求被拒的原因，稳定机器可读码。 */
export type GateFailureCode =
  /** No key supplied at all. 完全没有提供 key。 */
  | 'API_KEY_MISSING'
  /** A key was supplied but does not match the configured one. 提供了 key 但与配置的不匹配。 */
  | 'API_KEY_INVALID'
  /** No valid official `dsh-auth-*` cookie, so the entry needs a key exchange first. 无有效官方 Cookie，入口需要先做 key 兑换。 */
  | 'ENTRY_UNAUTHENTICATED'
  /** A data-plane request arrived without an admitted browser cookie. 数据面请求未携带已准入的浏览器 Cookie。 */
  | 'API_UNAUTHENTICATED'

/**
 * One structured refusal. Errors carry a stable `code` plus machine-readable
 * fields, per the repository's error convention.
 * 一次结构化拒绝。错误带稳定 `code` 与机器可读字段，符合仓库错误约定。
 */
export interface GateFailure {
  readonly code: GateFailureCode
  readonly status: 401
  /** How the key is expected to arrive; never echoes the key itself. 期望的 key 传递方式；绝不回显 key 本身。 */
  readonly keySource: 'query' | 'header' | 'either'
}
