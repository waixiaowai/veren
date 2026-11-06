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
