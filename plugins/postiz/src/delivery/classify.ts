/**
 * 失败分类（errors.md §3 的五类）：分类结果是"是否再投递"的唯一依据。
 *
 * 适配器抛 `PlatformFailure`（带稳定 kind），这里只按 kind 归一——通用代码不认识
 * 任何平台字样。历史遗留的 `MOCK_*` 文本前缀仅作兜底（老数据/第三方适配器）。
 * The failure classification (the five classes): the class is the only basis for
 * "should we deliver again". Adapters throw `PlatformFailure` (with a stable
 * kind) and this module normalizes on `kind` alone — generic code never
 * recognizes a platform name. The legacy `MOCK_*` text prefixes remain only as a
 * fallback (old data / third-party adapters).
 * @module @veren/postiz/delivery/classify
 */
import type { FailureClass, PlatformFailureKind } from '../domain/errors.ts'
import { PlatformFailure } from '../domain/errors.ts'

/** 分类结果：分类 + 面向用户的码 + 可附的平台原文 / the classified outcome: class + user-facing code + optional raw platform body */
export interface ClassifiedFailure {
  readonly classification: FailureClass
  readonly code: string
  readonly message: string
  readonly platformBody?: string
  /**
   * 重投前是否先刷新令牌：`unauthorized` 才刷新；限流只等不刷新。
   * Whether to refresh the token before retrying: only `unauthorized` refreshes;
   * a throttle only waits.
   */
  readonly refreshFirst: boolean
}

/** kind → 五类与本类文案 / kind → the five classes plus this class's copy */
const BY_KIND: Readonly<Record<PlatformFailureKind, Omit<ClassifiedFailure, 'platformBody'>>> = {
  unauthorized: {
    classification: 'retry',
    code: 'TOKEN_EXPIRED',
    message: '平台未接受当前令牌，已尝试刷新后重投',
    refreshFirst: true,
  },
  rate_limited: {
    classification: 'retry',
    code: 'RATE_LIMITED',
    message: '平台限流，稍后自动重试',
    refreshFirst: false,
  },
  rejected: {
    classification: 'rejected',
    code: 'PLATFORM_REJECTED',
    message: '平台拒绝了这条内容，请修正后重新提交',
    refreshFirst: false,
  },
  unavailable: {
    classification: 'unknown',
    code: 'UNCONFIRMED_OUTCOME',
    message: '无法确认是否已发布：平台不可达，请先到平台核对，再决定是否重发',
    refreshFirst: false,
  },
  unknown_outcome: {
    classification: 'unknown',
    code: 'UNCONFIRMED_OUTCOME',
    message: '无法确认是否已发布：投递超出时限且结果未知，请先到平台核对，再决定是否重发',
    refreshFirst: false,
  },
}

/** 历史文本前缀（兜底）/ the legacy text prefixes (fallback only) */
const LEGACY_PREFIXES: ReadonlyArray<[string, PlatformFailureKind]> = [
  ['MOCK_UNAUTHORIZED', 'unauthorized'],
  ['MOCK_REJECTED', 'rejected'],
  ['MOCK_TIMEOUT', 'unknown_outcome'],
]

/**
 * 分类一次投递异常。
 * - `retry`：可再投一次（`refreshFirst` 决定是否先刷新令牌）；
 * - `rejected`：平台明确拒绝 → 失败落定，引用平台原因；
 * - `unknown`：不可判定 → 结果未确认，不再投递。
 * Classifies one delivery error: `retry` (retryable; `refreshFirst` decides the
 * token refresh), `rejected` (landed failure with the platform reason) or
 * `unknown` (unconfirmed outcome, never redelivered).
 */
export function classifyDeliveryError(error: unknown): ClassifiedFailure {
  if (error instanceof PlatformFailure) {
    const base = BY_KIND[error.kind]
    return error.platformBody === undefined ? base : { ...base, platformBody: error.platformBody }
  }
  const text = error instanceof Error ? error.message : String(error)
  const legacy = LEGACY_PREFIXES.find(([prefix]) => text.startsWith(prefix))
  if (legacy !== undefined) return classifyLegacy(legacy[1], text)
  return {
    classification: 'unknown',
    code: 'UNCONFIRMED_OUTCOME',
    message: `投递失败：${sanitize(text)}`,
    refreshFirst: false,
  }
}

/** 兜底分类 / the fallback classification */
function classifyLegacy(kind: PlatformFailureKind, text: string): ClassifiedFailure {
  const base = BY_KIND[kind]
  if (kind === 'rejected') return { ...base, platformBody: platformBodyOf(text) }
  return base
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
