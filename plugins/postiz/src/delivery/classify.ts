/**
 * 失败分类（errors.md §3 的五类）：分类结果是"是否再投递"的唯一依据。
 * mock 与未来真实适配器的异常在这里归一——通用代码永不认识平台字样。
 * The failure classification (the five classes): the class is the only basis
 * for "should we deliver again". Adapter errors (mock today, real ones later)
 * normalize here — generic code never recognizes a platform name.
 * @module @veren/postiz/delivery/classify
 */
import type { FailureClass } from '../domain/errors.ts'

/** 分类结果：分类 + 面向用户的码 + 可附的平台原文 / the classified outcome: class + user-facing code + optional raw platform body */
export interface ClassifiedFailure {
  readonly classification: FailureClass
  readonly code: string
  readonly message: string
  readonly platformBody?: string
}

/** 投递侧的三类判定前缀（mock 的错误由适配器造出，真实渠道换成各适配器实现）/
 * the delivery-side prefixes (the mock mints these errors; each real adapter replaces them) */
const REJECTED_PREFIX = 'MOCK_REJECTED'
const UNKNOWN_PREFIX = 'MOCK_TIMEOUT'
const UNAUTHORIZED_PREFIX = 'MOCK_UNAUTHORIZED'

/**
 * 分类一次投递异常。
 * - `retry`：平台说不认识这个令牌 → 刷新一次再试一次（C6）；
 * - `rejected`：平台明确拒绝 → 失败落定，引用平台原因；
 * - `unknown`：超时不可判定 → 结果未确认，不再投递；
 * - 其余：未知异常 → 失败落定（不自动重试）。
 * Classifies one delivery error. `retry` means the platform did not accept the
 * token, so the caller refreshes once and retries once (C6); `rejected` lands
 * as a failure with the platform reason; `unknown` marks the outcome
 * unconfirmed and never redelivers; anything else lands as a plain failure.
 */
export function classifyDeliveryError(error: unknown): ClassifiedFailure {
  const text = errorTextOf(error)
  if (text.startsWith(UNAUTHORIZED_PREFIX)) {
    return { classification: 'retry', code: 'TOKEN_EXPIRED', message: '平台未接受当前令牌，已尝试刷新后重投' }
  }
  if (text.startsWith(REJECTED_PREFIX)) {
    return {
      classification: 'rejected',
      code: 'PLATFORM_REJECTED',
      message: '平台拒绝了这条内容，请修正后重新提交',
      platformBody: platformBodyOf(text),
    }
  }
  if (text.startsWith(UNKNOWN_PREFIX)) {
    return {
      classification: 'unknown',
      code: 'UNCONFIRMED_OUTCOME',
      message: '无法确认是否已发布：投递超出时限且结果未知，请先到平台核对，再决定是否重发',
    }
  }
  return { classification: 'unknown', code: 'UNCONFIRMED_OUTCOME', message: `投递失败：${sanitize(text)}` }
}

/** 异常文本（Error 取 message，其余 String）/ the error text (message for an Error, String otherwise) */
function errorTextOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** 平台原文抽取：保留的第一行在 200 字内（排查视图用，不上抛用户）/
 * extracts the platform body: the first line within 200 chars (diagnostics only, never user-facing) */
function platformBodyOf(text: string): string {
  const firstLine = text.split('\n')[0] ?? text
  return firstLine.slice(0, 200)
}

/** 用户可见文案的净化：剥离内部标识与链接 / sanitizes user-facing copy: strips internal markers and links */
function sanitize(text: string): string {
  return text.replace(/https?\S+/g, '…').replace(/MOCK_\w+/g, '平台内部错误').slice(0, 300)
}
