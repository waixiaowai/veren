/**
 * 一个极小的平台 HTTP 客户端（真实适配器共用）：JSON 请求 + 超时 + 状态码归类。
 *
 * 它把"HTTP 世界"翻译成领域词汇——401→unauthorized、429→rate_limited、
 * 4xx→rejected、5xx/网络/超时→unavailable/unknown_outcome。适配器只写平台语义，
 * 不再各自处理状态码；通用层只按 `PlatformFailure.kind` 分类。
 * A minimal platform HTTP client shared by real adapters: a JSON request, a
 * timeout, and status-code classification. It translates the HTTP world into
 * domain vocabulary — 401→unauthorized, 429→rate_limited, 4xx→rejected,
 * 5xx/network/timeout→unavailable/unknown_outcome — so adapters only write
 * platform semantics and generic code classifies on `PlatformFailure.kind`.
 * @module @veren/postiz/channel/http
 */
import { PlatformFailure } from '../domain/errors.ts'

/** 一次平台请求 / one platform request */
export interface PlatformRequest {
  readonly url: string
  readonly method?: 'GET' | 'POST'
  /** Bearer 令牌（授权换取时不带）/ the bearer token (absent during the code exchange) */
  readonly token?: string
  /** JSON 体 / the JSON body */
  readonly body?: unknown
  /** 表单体（OAuth 换取用 application/x-www-form-urlencoded）/ a form body (the OAuth exchange uses form encoding) */
  readonly form?: Readonly<Record<string, string>>
  /** 超时（毫秒，默认 20s）/ the timeout (ms, 20s by default) */
  readonly timeoutMs?: number
}

/** 平台客户端 / the platform client */
export interface PlatformHttp {
  /** 发一次请求并解析 JSON（失败即抛 PlatformFailure）/ sends one request and parses JSON (a failure throws PlatformFailure) */
  readonly send: <T>(request: PlatformRequest) => Promise<T>
}

/** 默认超时 / the default timeout */
const DEFAULT_TIMEOUT_MS = 20_000

/**
 * 构造一个平台客户端。`fetchImpl` 与 `now` 注入只为测试（生产用全局 fetch 与真实时钟）。
 * Builds a platform client. `fetchImpl` and `now` exist for tests only
 * (production uses the global fetch and the real clock).
 */
export function createPlatformHttp(fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis)): PlatformHttp {
  return { send: (request) => sendOnce(fetchImpl, request) }
}

/** 发一次并在非 2xx 时归类 / sends once and classifies a non-2xx answer */
async function sendOnce<T>(fetchImpl: typeof fetch, request: PlatformRequest): Promise<T> {
  const controller = new AbortController()
  const timer = globalThis.setTimeout(() => { controller.abort() }, request.timeoutMs ?? DEFAULT_TIMEOUT_MS)
  try {
    const response = await fetchImpl(request.url, initOf(request, controller.signal))
    if (!response.ok) throw await failureOf(response)
    return await response.json() as T
  } catch (error: unknown) {
    if (error instanceof PlatformFailure) throw error
    /** 网络层异常与超时都不可判定：结果未知，绝不重投 / network errors and timeouts are unjudgeable: unknown outcome, never redelivered */
    throw new PlatformFailure('unknown_outcome', `平台请求未能完成：${describe(error)}`)
  } finally {
    globalThis.clearTimeout(timer)
  }
}

/** 请求 init / the request init */
function initOf(request: PlatformRequest, signal: AbortSignal): RequestInit {
  const headers: Record<string, string> = { accept: 'application/json' }
  if (request.token !== undefined) headers.authorization = `Bearer ${request.token}`
  if (request.form !== undefined) {
    headers['content-type'] = 'application/x-www-form-urlencoded'
    return { method: request.method ?? 'POST', headers, body: new URLSearchParams(request.form).toString(), signal }
  }
  if (request.body === undefined) return { method: request.method ?? 'GET', headers, signal }
  headers['content-type'] = 'application/json'
  return { method: request.method ?? 'POST', headers, body: JSON.stringify(request.body), signal }
}

/** 非 2xx → 类型化失败（读一次原文，只进错误账）/ a non-2xx → a typed failure (reads the body once; it lands in the error ledger only) */
async function failureOf(response: Response): Promise<PlatformFailure> {
  const platformBody = await response.text().catch(() => '')
  const status = response.status
  const kind = status === 401 || status === 403 ? 'unauthorized'
    : status === 429 ? 'rate_limited'
      : status >= 500 ? 'unavailable'
        : 'rejected'
  return new PlatformFailure(kind, `平台返回 HTTP ${String(status)}`, { platformBody: platformBody.slice(0, 200), statusCode: status })
}

/** 异常文本化 / text-izes an error */
function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
