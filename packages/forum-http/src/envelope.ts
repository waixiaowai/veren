/**
 * The response envelope and the two page shapes every endpoint returns.
 *
 * api.md §1.1 fixes both, and the two decisions inside them are what make clients
 * simple: the HTTP status code carries *transport* facts only (success, not found,
 * install gate), while the business result — including its numeric error code —
 * lives inside the envelope. A client therefore reads one shape and branches on
 * `errorCode`, never on the status line.
 *
 * 每个端点都返回的响应信封与两种分页形状。
 *
 * api.md §1.1 固定了两者，而它们内部的两个决策正是让客户端简单的原因：HTTP 状态码只承载**传输**事实（成功、
 * 未找到、安装闸门），而业务结果——包括其数字错误码——活在信封里。因此客户端只读一种形状，按 `errorCode` 分支，
 * 永不按状态行分支。
 *
 * @module @veren/forum-http/envelope
 */

import { asForumError, ERROR_CODES, type ErrorCode } from '@veren/forum-domain'

/** The uniform response body (api.md §1.1). 统一响应体（api.md §1.1）。 */
export interface Envelope<T> {
  readonly success: boolean
  readonly data: T
  /** Localised text; on failure it is what the member reads. 本地化文案；失败时就是成员读到的那句。 */
  readonly message: string
  /** `0` means success; every other value is a stable code from the table. `0` 表示成功；其余都是表中的稳定码。 */
  readonly errorCode: ErrorCode
}

/** A cursor page, used by every public list (api.md §1.4). 游标分页，所有前台列表使用（api.md §1.4）。 */
export interface CursorPage<T> {
  readonly results: readonly T[]
  /** Opaque cursor for the next page; `''` when exhausted. 下一页的不透明游标；穷尽时 `''`。 */
  readonly cursor: string
  readonly hasMore: boolean
}

/** An offset page, used by every console list (api.md §1.4). 页式分页，所有运营台列表使用（api.md §1.4）。 */
export interface OffsetPage<T> {
  readonly results: readonly T[]
  readonly page: { readonly page: number; readonly limit: number; readonly total: number }
}

/**
 * Build a success envelope.
 * @param data - the payload.
 * @param message - an optional localised note; empty by default.
 * @returns the envelope.
 */
export function ok<T>(data: T, message = ''): Envelope<T> {
  return { success: true, data, message, errorCode: ERROR_CODES.ok.code }
}

/**
 * Build a failure envelope from a structured refusal.
 * @param error - the refusal.
 * @returns the envelope carrying its code and message.
 */
export function fail(error: { readonly code: ErrorCode; readonly message: string }): Envelope<null> {
  return { success: false, data: null, message: error.message, errorCode: error.code }
}

/**
 * Convert any thrown value into the envelope a client should see.
 *
 * An error that is *not* a structured refusal is deliberately reported as the
 * generic code with a fixed message: a stack trace or a driver error must never
 * reach a browser, and inventing a specific code for it would make clients branch
 * on something that has no meaning.
 * 把任何抛出值转换成客户端该看到的信封。**不是**结构化拒绝的错误一律被报为通用码加固定文案：堆栈或驱动错误绝不能
 * 到达浏览器，为一个没有意义的错误编造专用码只会让客户端按无意义的东西分支。
 * @param error - the caught value.
 * @returns the envelope, plus whether it was a known refusal.
 */
export function envelopeOf(error: unknown): { readonly body: Envelope<null>; readonly known: boolean } {
  const known = asForumError(error)
  if (known !== undefined) return { body: fail(known), known: true }
  // 通用码是报文该有的样子，但开发期需要知道**是哪个**异常被归到了通用码：否则一个装配缺陷会看起来像「站点坏了」。
  // The generic code is right for the wire, but a developer still needs to know *which* throw
  // became generic: otherwise a wiring defect looks like "the site is broken".
  if (process.env.FORUM_DEBUG_ERRORS === '1') {
    process.stderr.write(`[forum] uncaught: ${error instanceof Error ? error.stack ?? error.message : String(error)}\n`)
  }
  return {
    body: { success: false, data: null, message: '服务器内部错误，请稍后再试', errorCode: ERROR_CODES.generic.code },
    known: false,
  }
}

/**
 * Build one cursor page.
 *
 * The cursor is opaque by design: callers must not parse it, which is what lets
 * the underlying ordering change without breaking a client.
 * 构建一页游标分页。游标不透明是刻意的：调用方不得解析它，这正是底层排序可以改变而不破坏客户端的原因。
 * @param results - the rows of this page.
 * @param cursor - the cursor for the next page, or `''`.
 * @returns the page.
 */
export function cursorPage<T>(results: readonly T[], cursor: string): CursorPage<T> {
  return { results, cursor, hasMore: cursor !== '' }
}

/**
 * Build one offset page.
 * @param results - the rows of this page.
 * @param page - the one-based page number.
 * @param limit - the page size.
 * @param total - the total row count.
 * @returns the page.
 */
export function offsetPage<T>(
  results: readonly T[],
  page: number,
  limit: number,
  total: number,
): OffsetPage<T> {
  return { results, page: { page, limit, total } }
}
