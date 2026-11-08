/**
 * The site's stable error codes and the one structured error that carries them.
 *
 * Only failures that a *different* module must branch on get a fixed code
 * (errors.md §2 rule 1); every domain validation failure uses the generic code
 * and explains itself in `message`. The table below is the single source of
 * truth: the union type is derived from it, so a code cannot exist in one place
 * and be missing in the other.
 *
 * 站点稳定错误码，以及携带它们的唯一结构化错误。
 *
 * 只有**别的模块必须据此分支**的失败才分配固定码（errors.md §2 第 1 条）；一切领域校验失败
 * 都用通用码，并在 `message` 里说明原因。下表是唯一事实来源：联合类型由它派生，因此一个码
 * 不可能只存在于一处。
 *
 * @module @veren/forum-domain/errors
 */

import type { MemberId, TopicId, CommentId, ArticleId } from './ids.ts'

/**
 * The complete error-code table.
 *
 * `retryable` is about the *condition*, not the request: a forbidden member can
 * retry once the mute expires, a disabled account never can.
 * 完整错误码表。`retryable` 针对的是**条件**而不是请求：被禁言的成员在禁言结束后可以重试，
 * 被禁用的账号永远不行。
 */
export const ERROR_CODES = {
  /** Success; never thrown. 成功，永不抛出。 */
  ok: { code: 0, retryable: false, module: 'global' },
  /** Generic domain rejection; `message` carries the reason. 通用领域拒绝，原因在 `message`。 */
  generic: { code: -1, retryable: false, module: 'global' },
  /** No valid session. 无有效会话。 */
  notLogin: { code: 1, retryable: true, module: 'account' },
  /** Logged in without the required permission code. 已登录但缺少所需权限码。 */
  noPermission: { code: 2, retryable: false, module: 'access' },
  /** Captcha wrong or expired. 验证码错误或过期。 */
  captcha: { code: 1000, retryable: true, module: 'trust' },
  /** Member is inside a mute window. 成员处于禁言期。 */
  forbidden: { code: 1001, retryable: true, module: 'trust' },
  /** Member account is disabled. 成员账号被禁用。 */
  disabled: { code: 1002, retryable: false, module: 'account' },
  /** Member is still inside the new-member observation window. 成员仍在新用户观察期。 */
  observing: { code: 1003, retryable: true, module: 'account' },
  /** Site requires a verified mailbox and this member has none. 站点要求邮箱已验证而该成员未验证。 */
  emailUnverified: { code: 1004, retryable: true, module: 'account' },
  /** The page session has no agent-person binding. 页面会话未绑定智能体人。 */
  personNotBound: { code: 1005, retryable: true, module: 'account' },
  /** The bound agent-person has departed. 绑定的智能体人已离职。 */
  personDeparted: { code: 1006, retryable: false, module: 'account' },
} as const

/** One key of the error table. 错误表的一个键。 */
export type ErrorKind = keyof typeof ERROR_CODES

/** The numeric code of one key. 某个键对应的数字码。 */
export type ErrorCode = (typeof ERROR_CODES)[ErrorKind]['code']

/**
 * Resolve the numeric code of a kind.
 * @param kind - the table key.
 * @returns its stable numeric code.
 */
export function codeOf(kind: ErrorKind): ErrorCode {
  return ERROR_CODES[kind].code
}

/**
 * Resolve a numeric code back to its table key.
 *
 * Used by the transport layer to turn a wire code back into a branchable kind
 * without guessing.
 * 把数字码反查回表键。传输层据此把线上码还原成可分支的键，而不是靠猜。
 * @param code - the numeric code.
 * @returns the matching key, or `undefined` for a code outside the table.
 */
export function kindOf(code: number): ErrorKind | undefined {
  for (const [kind, entry] of Object.entries(ERROR_CODES)) {
    if (entry.code === code) return kind as ErrorKind
  }
  return undefined
}

/**
 * Whether a failure of this kind may succeed after the condition is fixed.
 * @param kind - the table key.
 * @returns true when a retry can succeed without changing the request shape.
 */
export function isRetryable(kind: ErrorKind): boolean {
  return ERROR_CODES[kind].retryable
}

/** Extra context a failure may carry for logs and audit; never rendered to users. 失败可携带的额外上下文，仅供日志与审计，绝不渲染给用户。 */
export interface ForumErrorDetails {
  /** The member the failure is about, when one is known. 与之相关的成员。 */
  readonly memberId?: MemberId | undefined
  /** The topic the failure is about, when one is known. 与之相关的话题。 */
  readonly topicId?: TopicId | undefined
  /** The comment the failure is about, when one is known. 与之相关的评论。 */
  readonly commentId?: CommentId | undefined
  /** The article the failure is about, when one is known. 与之相关的文章。 */
  readonly articleId?: ArticleId | undefined
  /** Machine-readable field path for validation failures. 校验失败的机器可读字段路径。 */
  readonly field?: string | undefined
}

/**
 * The one error every forum operation fails with.
 *
 * It carries a stable numeric `code` (so a client branches on numbers, never on
 * copy), a human-readable `message` the server localises, and optional
 * structured `details` for logs. `instanceof` survives the module boundary
 * because there is exactly one copy of this class.
 * 论坛操作统一的失败错误。它携带稳定数字 `code`（客户端按数字分支，永不按文案分支）、
 * 由服务端本地化的 `message`，以及供日志使用的可选结构化 `details`。因为本类只有一份副本，
 * `instanceof` 可以跨越模块边界。
 */
export class ForumError extends Error {
  /** Stable numeric code from the table. 来自表的稳定数字码。 */
  readonly code: ErrorCode
  /** The table key this code came from. 该码对应的表键。 */
  readonly kind: ErrorKind
  /** Structured context for logs and audit. 供日志与审计的结构化上下文。 */
  readonly details: ForumErrorDetails

  /**
   * @param kind - the table key naming the failure.
   * @param message - already-localised, directly displayable text.
   * @param details - optional structured context.
   */
  constructor(kind: ErrorKind, message: string, details: ForumErrorDetails = {}) {
    super(message)
    this.name = 'ForumError'
    this.kind = kind
    this.code = ERROR_CODES[kind].code
    this.details = details
  }

  /**
   * Whether retrying can succeed once the condition is fixed.
   * @returns the table's retry flag for this kind.
   */
  get retryable(): boolean {
    return isRetryable(this.kind)
  }
}

/**
 * Build the generic domain rejection.
 * @param message - the localised reason.
 * @param details - optional structured context.
 * @returns a `ForumError` with the generic code.
 */
export function domainError(message: string, details: ForumErrorDetails = {}): ForumError {
  return new ForumError('generic', message, details)
}

/**
 * Narrow an arbitrary thrown value to the site's structured error.
 * @param error - the caught value.
 * @returns the `ForumError`, or `undefined` when it is something else.
 */
export function asForumError(error: unknown): ForumError | undefined {
  return error instanceof ForumError ? error : undefined
}
