/**
 * The moderation gate: "pass", "review", or "reject", in an order that matters.
 *
 * trust.md §4 warns that the order is not interchangeable — checking the rate
 * limit before the mailbox threshold would tell an unverified member what the
 * throttling thresholds are. This module implements that exact sequence and
 * returns a decision value instead of throwing, so the caller decides whether a
 * "review" still writes a row.
 *
 * 治理门："pass"、"review" 或 "reject"，顺序有讲究。
 *
 * trust.md §4 提醒顺序不可交换——先查频控再查邮箱门槛，会把频控阈值泄露给未验证成员。本模块实现
 * 的正是那个次序，并返回**判定值**而不是抛出，因此由调用方决定 "review" 是否仍要落一行。
 *
 * @module @veren/forum-trust/admission
 */

import { assertMailboxVerified } from '@veren/forum-account'
import type { Principal } from '@veren/forum-access'
import type { ConfigService } from '@veren/forum-config'
import { ForumError, type ModeratedKind } from '@veren/forum-domain'
import { compileWordList, matchFields, type CompiledWordList, type ForbiddenHit } from './forbidden-words.ts'
import { limitKey, RateLimiter, type LimitedKind, type KindLimits } from './rate-limit.ts'

/** The request facts the gate judges. 治理门要判断的请求事实。 */
export interface AdmissionContext {
  /** The writing principal; already resolved from the session. 发起写作的主体，已由会话解析。 */
  readonly principal: Principal
  /** What is being published or commented. 正在发布什么或评论什么。 */
  readonly kind: ModeratedKind
  readonly title?: string | undefined
  readonly content: string
  /** The captcha answer, when the site requires one for this kind. 站点对该类型要求验证码时的答案。 */
  readonly captcha?: CaptchaProofLike | undefined
  /** Request metadata the IP limit keys on. IP 频控所依据的请求元数据。 */
  readonly ip: string
  /** Current epoch milliseconds. 当前毫秒时间戳。 */
  readonly now: number
}

/** The captcha proof shape the gate forwards to the captcha service. 治理门转发给验证码服务的验证码凭据形状。 */
export interface CaptchaProofLike {
  readonly id: string
  readonly code: string
  readonly protocol: 1 | 2
}

/** The three decisions trust.md §2 allows. trust.md §2 允许的三种判定。 */
export type Admission =
  | { readonly decision: 'pass' }
  | { readonly decision: 'review'; readonly reason: 'GLOBAL_REVIEW' | 'FORBIDDEN_WORD' | 'RATE_LIMIT'; readonly hits?: readonly ForbiddenHit[] | undefined }
  | { readonly decision: 'reject'; readonly error: ForumError }

/** The seams the gate reads besides configuration. 治理门除配置外读取的接缝。 */
export interface TrustDeps {
  /** Forbidden dictionary, recompiled whenever the operator saves it. 违禁词表，运营者保存后重新编译。 */
  dictionary: () => readonly { readonly type: 'word' | 'regex'; readonly word: string }[]
  /** Verify one captcha proof. 校验一次验证码。 */
  verifyCaptcha: (proof: CaptchaProofLike) => Promise<boolean>
  /** The per-kind limits. 按内容类型的限额。 */
  limits: () => Readonly<Record<LimitedKind, KindLimits>>
}

/**
 * The moderation gate.
 *
 * Holds the rate limiter's state, so one instance serves the whole process; the
 * dictionary and limits are pulled per request through `TrustDeps` so a console
 * save takes effect on the next request instead of on restart.
 * 治理门。它持有频控状态，因此一个实例服务整个进程；词表与限额按请求通过 `TrustDeps` 拉取，
 * 因此运营台的保存对下一个请求即生效，而不是等重启。
 */
export class ModerationGate {
  private readonly limiter = new RateLimiter()
  private compiled: CompiledWordList | undefined
  private compiledFrom: readonly { readonly type: 'word' | 'regex'; readonly word: string }[] | undefined

  /**
   * @param deps - dictionary, captcha and limits.
   * @param config - the configuration service.
   */
  constructor(
    private readonly deps: TrustDeps,
    private readonly config: ConfigService,
  ) {}

  /**
   * Judge one publish attempt.
   *
   * Order (trust.md §4), each step short-circuiting:
   * 1. mailbox threshold → `1004`
   * 2. captcha for topics → `1000`
   * 3. global review switch → `review`
   * 4. forbidden words (title and body) → `review`
   * 5. member rate limit → `review` or reject, per its own configuration
   * 6. IP rate limit → reject, always
   * 评审一次发布尝试。顺序（trust.md §4），每步短路：邮箱门槛、验证码、全局审核、违禁词、成员频控、
   * IP 频控。
   * @param context - the request facts.
   * @returns the decision.
   */
  async evaluatePublish(context: AdmissionContext): Promise<Admission> {
    const snapshot = await this.config.snapshot()
    const kind = context.kind

    const early = await this.memberStateRejection(context, snapshot, kind)
    if (early !== undefined) return early

    if (this.globalReview(snapshot, kind)) {
      return { decision: 'review', reason: 'GLOBAL_REVIEW' }
    }

    const hits = matchFields(this.compile(), [
      ...(context.title === undefined ? [] : [context.title]),
      context.content,
    ])
    if (hits.length > 0) return { decision: 'review', reason: 'FORBIDDEN_WORD', hits }

    const limited = this.applyLimits(context)
    if (limited !== undefined) return limited

    return { decision: 'pass' }
  }

  /**
   * Judge the two member-state gates a publish has to clear before its content is examined.
   *
   * Mailbox verification and the captcha refusal share a shape — each may refuse and neither
   * may pass — so they are answered together rather than inline in the main sequence.
   * 判断一次发布在被检查内容之前必须清过的两道成员状态闸门。邮箱验证与验证码拒绝形状相同——各自可能拒绝、都不会放行
   * ——因此合并作答，而不是塞进主序列里。
   * @param context - the admission facts.
   * @param snapshot - the effective configuration.
   * @param kind - the content kind.
   * @returns a rejection, or `undefined` to continue.
   */
  private async memberStateRejection(
    context: AdmissionContext,
    snapshot: Awaited<ReturnType<ConfigService['snapshot']>>,
    kind: AdmissionContext['kind'],
  ): Promise<Admission | undefined> {
    if (this.mailboxRequired(snapshot, kind)) {
      try {
        assertMailboxVerified(context.principal, true)
      } catch (error: unknown) {
        return rejectOf(error)
      }
    }
    if (kind === 'topic' && snapshot.publish.topicCaptcha) {
      const proof = context.captcha
      if (proof === undefined || !(await this.deps.verifyCaptcha(proof))) {
        return rejectOf(new ForumError('captcha', '验证码错误，请重试'))
      }
    }
    return undefined
  }

  /**
   * Judge one comment attempt.
   *
   * trust.md key decision 4: comments have no review queue, so every rejection is
   * a rejection — the gate can never divert a comment to review, because that
   * would create content nobody can act on.
   * 评审一次评论尝试。trust.md 关键决策 4：评论没有审核队列，因此每次拒绝都是拒绝——治理门绝不能
   * 把评论转成待审核，那会造出没人能处置的内容。
   * @param context - the request facts.
   * @returns the decision, which never carries `review`.
   */
  async evaluateComment(context: AdmissionContext): Promise<Admission> {
    const snapshot = await this.config.snapshot()
    if (this.mailboxRequired(snapshot, 'comment')) {
      try {
        assertMailboxVerified(context.principal, true)
      } catch (error: unknown) {
        return rejectOf(error)
      }
    }

    const limits = this.deps.limits().comment
    const memberCount = this.limiter.record(
      limitKey('member', context.principal.memberId, 'comment'), context.now, limits.member,
    )
    if (memberCount) return rejectOf(tooFrequent())
    const ipCount = this.limiter.record(
      limitKey('ip', context.ip, 'comment'), context.now, limits.ip,
    )
    if (ipCount) return rejectOf(tooFrequent())

    return { decision: 'pass' }
  }

  /**
   * Force the dictionary to recompile on the next match.
   *
   * Called when the operator saves the word list; the next request pays the
   * compile cost once instead of every request paying it.
   * 让词表在下次匹配时重新编译。运营者保存词表后调用；下一个请求付一次编译成本，而不是每个请求都付。
   */
  invalidateDictionary(): void {
    this.compiled = undefined
    this.compiledFrom = undefined
  }

  /**
   * Compile the dictionary, reusing the previous result when the entries are
   * unchanged by identity.
   * @returns the compiled dictionary.
   */
  private compile(): CompiledWordList {
    const entries = this.deps.dictionary()
    if (this.compiled === undefined || this.compiledFrom !== entries) {
      this.compiled = compileWordList(entries)
      this.compiledFrom = entries
    }
    return this.compiled
  }

  /**
   * Apply the member then the IP limit for this content kind.
   * @param context - the request facts.
   * @returns a rejection or review decision, or `undefined` when both pass.
   */
  private applyLimits(context: AdmissionContext): Admission | undefined {
    const kind = limitedKindOf(context.kind)
    const limits = this.deps.limits()[kind]

    const memberKey = limitKey('member', context.principal.memberId, kind)
    if (this.limiter.record(memberKey, context.now, limits.member)) {
      if (limits.member.onExceed === 'review') return { decision: 'review', reason: 'RATE_LIMIT' }
      return rejectOf(tooFrequent())
    }

    const ipKey = limitKey('ip', context.ip, kind)
    if (this.limiter.record(ipKey, context.now, limits.ip)) return rejectOf(tooFrequent())
    return undefined
  }

  /**
   * Whether this content kind requires a verified mailbox, per configuration.
   * @param snapshot - the configuration snapshot.
   * @param kind - the content kind.
   * @returns true when verification is required.
   */
  private mailboxRequired(snapshot: ConfigSnapshotLike, kind: ModeratedKind): boolean {
    if (kind === 'comment') return snapshot.publish.emailVerifiedForComment
    if (kind === 'article') return snapshot.publish.emailVerifiedForArticle
    return snapshot.publish.emailVerifiedForTopic
  }

  /**
   * Whether this content kind always enters review, per configuration.
   * @param snapshot - the configuration snapshot.
   * @param kind - the content kind.
   * @returns true when review is unconditional.
   */
  private globalReview(snapshot: ConfigSnapshotLike, kind: ModeratedKind): boolean {
    if (kind === 'comment') return false
    return kind === 'article' ? snapshot.publish.articlePending : snapshot.publish.topicPending
  }}

/** The slice of the configuration snapshot the gate reads. 治理门读取的配置快照切片。 */
interface ConfigSnapshotLike {
  readonly publish: {
    readonly topicPending: boolean
    readonly articlePending: boolean
    readonly topicCaptcha: boolean
    readonly emailVerifiedForTopic: boolean
    readonly emailVerifiedForArticle: boolean
    readonly emailVerifiedForComment: boolean
  }
}

/**
 * Map a moderated kind onto the kinds that carry their own limits.
 *
 * A tweet shares the topic limit, which is why the fall-through is `topic`
 * rather than a fourth configuration section.
 * 把受治理的内容类型映射到有独立限额的类型。动态与话题共用话题限额，因此兜底是 `topic` 而不是
 * 第四段配置。
 * @param kind - the moderated content kind.
 * @returns the limited kind.
 */
function limitedKindOf(kind: ModeratedKind): LimitedKind {
  if (kind === 'article') return 'article'
  if (kind === 'comment') return 'comment'
  return 'topic'
}

/**
 * Turn a caught error into a rejection decision, refusing to swallow anything
 * that is not a structured site error.
 * 把捕获的错误转成拒绝判定；不对任何非结构化站点错误做吞掉处理。
 * @param error - the caught value.
 * @returns the rejection decision.
 */
function rejectOf(error: unknown): Admission {
  if (error instanceof ForumError) return { decision: 'reject', error }
  throw error
}

/**
 * The generic "too frequent" refusal, which is a domain error rather than a
 * fixed code because the client should not branch on it.
 * 通用「操作过于频繁」拒绝；它是领域错误而不是固定码，因为客户端不该据它分支。
 * @returns the error.
 */
function tooFrequent(): ForumError {
  return new ForumError('generic', '操作过于频繁，请稍后再试')
}
