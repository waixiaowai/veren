/**
 * The trust module: the judge that stands between a write and the public
 * surface, plus the human moderation that follows it.
 *
 * trust.md gives this module one job — "在内容进入公开面之前给出通过、待审核、
 * 拒绝的判定，并在内容进入公开面之后承接举报与成员处置" — and two hard
 * boundaries: it does not write content bodies, and it does not define rewards.
 * Content state fields belong to publish; the mute field belongs to account, and
 * this module only initiates the disposition and records why.
 *
 * 治理模块：站在写入与公开面之间的裁判，以及其后的各类人工处置。
 *
 * trust.md 只给本模块一件事——「在内容进入公开面之前给出通过、待审核、拒绝的判定，并在内容进入
 * 公开面之后承接举报与成员处置」——以及两条硬边界：不写内容正文、不定义奖励。内容状态字段属于
 * publish；禁言字段属于 account，本模块只发起处置并记录理由。
 *
 * @module @veren/forum-trust
 */

export type { CompiledWordList, ForbiddenHit, ForbiddenWordRecord } from './forbidden-words.ts'
export { compileWordList, matchFields, matchForbidden } from './forbidden-words.ts'

export type { KindLimits, LimitScope, LimitedKind, RateLimitRule } from './rate-limit.ts'
export { limitKey, RateLimiter } from './rate-limit.ts'

export type { Admission, AdmissionContext, CaptchaProofLike, TrustDeps } from './admission.ts'
export { ModerationGate } from './admission.ts'

export type { ModerationStore } from './ports.ts'

export type { MuteInput, ReportInput } from './moderation.ts'
export {
  judgeReport, muteMember, REPORT_REASON_MAX_CHARS, reportCounts, submitReport, unmuteMember,
} from './moderation.ts'
