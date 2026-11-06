/**
 * 领域错误码与结构化错误（与设计稿 errors.md 一一对应）。
 * 发布链路所有模块只引用这里的码，不重复定义语义；HTTP 映射集中在 api.ts。
 * Domain error codes and the structured error (one-to-one with errors.md).
 * Every module of the publishing chain only cites codes from here; the HTTP
 * mapping is centralized in the api layer.
 * @module @veren/postiz/domain/errors
 */

/** 码 → HTTP 状态（稳定映射，见 errors.md §4）/ code → HTTP status (the stable mapping) */
export const HTTP_STATUS: Readonly<Record<string, number>> = {
  VALIDATION_FAILED: 422,
  EMPTY_CONTENT: 422,
  TOO_LONG: 422,
  SETTINGS_INVALID: 422,
  MEDIA_INVALID: 422,
  ALREADY_PUBLISHED: 403,
  CHANNEL_NOT_FOUND: 404,
  POST_NOT_FOUND: 404,
  CROSS_ORG_DENIED: 404,
  CHANNEL_DISABLED: 403,
  RECONNECT_REQUIRED: 403,
  OAUTH_STATE_INVALID: 400,
  QUOTA_EXCEEDED: 402,
  UNCONFIRMED_OUTCOME: 500,
  PLATFORM_REJECTED: 500,
  PENDING_UNRESOLVED: 500,
  WORKFLOW_START_FAILED: 503,
}

/** 面向用户的失败分类（errors.md §3 的五类闭集）/ the user-facing failure classification (the five closed classes) */
export type FailureClass = 'retry' | 'stop' | 'rejected' | 'unknown' | 'never_started'

/**
 * 内容复核拒绝项（一条一行，界面按渠道逐条标注）。
 * One per-channel rejection line; the editor renders them per channel.
 */
export interface Rejection {
  readonly integrationId: string
  readonly providerName: string
  readonly code:
    | 'EMPTY_CONTENT'
    | 'SETTINGS_INVALID'
    | 'MEDIA_INVALID'
    | 'TOO_LONG'
    | 'ALREADY_PUBLISHED'
    | 'CHANNEL_NOT_FOUND'
  readonly field?: string
  readonly message: string
}

/**
 * 结构化领域错误：码稳定 + 机器可读补充 fields，misconfiguration fails loud。
 * The structured domain error: a stable code plus machine-readable fields.
 */
export class DomainError extends Error {
  readonly code: string
  readonly rejection?: Rejection
  readonly rejections?: readonly Rejection[]

  constructor(code: string, fields: { message: string; rejection?: Rejection; rejections?: readonly Rejection[] }) {
    super(fields.message)
    this.name = 'DomainError'
    this.code = code
    this.rejection = fields.rejection
    this.rejections = fields.rejections
  }
}

/** 归 HTTP 状态 / maps to its HTTP status */
export function httpStatusOf(error: unknown): number {
  if (error instanceof DomainError) return HTTP_STATUS[error.code] ?? 500
  return 500
}

/**
 * 平台失败的**类型化**原因（errors.md §3 的"错误约定"：令牌相关失败必须抛专用类型，
 * 使发布执行能区分"可刷新"与"需重连"）。
 *
 * 适配器抛它，通用代码只按 `kind` 分类——通用层里不允许出现任何平台字样。
 * The typed platform-failure reason (errors.md §3: token failures must throw a
 * dedicated type so the delivery run can tell "refreshable" from "reconnect
 * needed"). Adapters throw it; generic code classifies only by `kind` — no
 * platform name may appear in a generic layer.
 */
export type PlatformFailureKind =
  /** 平台不认当前令牌 → 可刷新后重投 / the platform rejected the token → refresh then retry */
  | 'unauthorized'
  /** 平台限流 → 等一会儿再试（不刷新令牌）/ the platform throttled us → wait and retry (no refresh) */
  | 'rate_limited'
  /** 平台明确拒绝这条内容 → 失败落定 / the platform rejected the content → land as failed */
  | 'rejected'
  /** 平台不可达/5xx → 结果未确认（不重投）/ the platform was unreachable or 5xx → unknown outcome (no redelivery) */
  | 'unavailable'
  /** 适配器自己判定结果未知（超时）/ the adapter itself judged the outcome unknown (timeout) */
  | 'unknown_outcome'

/** 平台失败：稳定 kind + 可选平台原文 + 可选 HTTP 状态 / the platform failure: a stable kind, optional raw body, optional HTTP status */
export class PlatformFailure extends Error {
  readonly kind: PlatformFailureKind
  /** 平台原文（只进错误账与排查视图，不上抛用户）/ the raw platform body (ledger and diagnostics only, never user-facing) */
  readonly platformBody?: string
  readonly statusCode?: number

  constructor(kind: PlatformFailureKind, message: string, extra: { platformBody?: string, statusCode?: number } = {}) {
    super(message)
    this.name = 'PlatformFailure'
    this.kind = kind
    this.platformBody = extra.platformBody
    this.statusCode = extra.statusCode
  }
}
