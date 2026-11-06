/**
 * 网关 HTTP 面的响应信封（与 forum 判例同形）：`{ ok, data }` 或 `{ ok:false, error }`。
 * 客户端据此分支，不靠 HTTP 状态猜业务结果（状态码只表达传输层语义）。
 * The gateway HTTP face's envelope (the forum precedent): `{ ok, data }` or
 * `{ ok:false, error }`. The client branches on this, never on an HTTP status
 * guess (status codes carry transport semantics only).
 * @module @veren/postiz/http/envelope
 */
import { HTTP_STATUS, DomainError } from '../domain/errors.ts'

/** 成功信封 / the success envelope */
export interface OkEnvelope<T> {
  readonly ok: true
  readonly data: T
}

/** 失败信封 / the failure envelope */
export interface FailEnvelope {
  readonly ok: false
  readonly error: { readonly code: string, readonly message: string }
}

/** 一次网关响应（状态码 + 信封）/ one gateway response (status plus envelope) */
export interface GatewayResponse {
  readonly status: number
  readonly body: OkEnvelope<unknown> | FailEnvelope
}

/** 成功 / success */
export function ok<T>(data: T): GatewayResponse {
  return { status: 200, body: { ok: true, data } }
}

/** 失败（领域错误取稳定码与 HTTP 映射）/ failure (a domain error keeps its stable code and HTTP mapping) */
export function fail(error: unknown): GatewayResponse {
  if (error instanceof DomainError) {
    return {
      status: HTTP_STATUS[error.code] ?? 500,
      body: { ok: false, error: { code: error.code, message: error.message } },
    }
  }
  return {
    status: 500,
    body: { ok: false, error: { code: 'INTERNAL_ERROR', message: error instanceof Error ? error.message : String(error) } },
  }
}
