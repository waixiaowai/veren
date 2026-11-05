/**
 * The sliding-window rate limiter behind member and IP throttling.
 *
 * trust.md §2 configures "time window plus occurrence cap" separately for topics,
 * articles and comments, and separately for members and IPs. The window slides:
 * an entry older than the window stops counting, so a member who waited out the
 * window is not punished for the burst that ended it.
 *
 * 成员与 IP 频控背后的滑动窗口限流器。
 *
 * trust.md §2 为话题、文章、评论分别配置「时间窗 + 次数上限」，成员与 IP 各一套。窗口是滑动的：
 * 早于窗口的记录不再计数，因此等过窗口的成员不会因为结束窗口的那次爆发而继续被罚。
 *
 * @module @veren/forum-trust/rate-limit
 */

/** One throttling configuration. 一套频控配置。 */
export interface RateLimitRule {
  readonly enabled: boolean
  /** Window length in seconds. 窗口长度，单位秒。 */
  readonly windowSeconds: number
  /** Events allowed inside one window. 一个窗口内允许的事件数。 */
  readonly maxEvents: number
  /**
   * What to do when the cap is exceeded. Member throttling may divert to review;
   * IP throttling may only reject (trust.md key decision 3).
   * 超过上限时的处置。成员频控可以转审核；IP 频控只能拒绝（trust.md 关键决策 3）。
   */
  readonly onExceed: 'review' | 'reject'
}

/** The keyspaces a limit is tracked under. 限流使用的键空间。 */
export type LimitScope = 'member' | 'ip'

/** The content kinds a separate limit is kept for. 单独维护限额的内容类型。 */
export type LimitedKind = 'topic' | 'article' | 'comment'

/**
 * An in-memory sliding window per key.
 *
 * Deliberately keyed by strings the caller builds (`member:<id>:topic`), so the
 * limiter never needs to know what a member or an IP is.
 * 每个键一个内存滑动窗口。刻意由调用方拼出字符串键（`member:<id>:topic`），因此限流器不需要
 * 知道成员或 IP 是什么。
 */
export class RateLimiter {
  /** Timestamps inside the window, oldest first. 窗口内的时间戳，最早在前。 */
  private readonly windows = new Map<string, number[]>()

  /**
   * Record one event and report whether the cap is now exceeded.
   *
   * The event is recorded even when it exceeds, because the design counts "已发布
   * 数量" — refusing to record would let a determined member retry forever.
   * 记录一次事件并报告是否已超上限。超限时仍记录事件，因为设计统计的是「已发布数量」——不记录会让
   * 执拗的成员无限重试。
   * @param key - the composed key.
   * @param now - current epoch milliseconds.
   * @param rule - the rule to apply.
   * @returns true when this event pushes the window over the cap.
   */
  record(key: string, now: number, rule: RateLimitRule): boolean {
    if (!rule.enabled) return false
    const windowMs = Math.max(0, rule.windowSeconds) * 1000
    const cutoff = now - windowMs
    const timestamps = (this.windows.get(key) ?? []).filter(at => at > cutoff)
    timestamps.push(now)
    this.windows.set(key, timestamps)
    return timestamps.length > Math.max(0, rule.maxEvents)
  }

  /**
   * Count the events a key still holds inside its window, without recording one.
   *
   * Used by read paths and by tests; the write path uses `record`.
   * 统计某键在窗口内仍持有的事件数，不记录新事件。读路径与测试使用；写路径用 `record`。
   * @param key - the composed key.
   * @param now - current epoch milliseconds.
   * @param rule - the rule supplying the window length.
   * @returns the number of events still inside the window.
   */
  count(key: string, now: number, rule: RateLimitRule): number {
    const windowMs = Math.max(0, rule.windowSeconds) * 1000
    const cutoff = now - windowMs
    return (this.windows.get(key) ?? []).filter(at => at > cutoff).length
  }

  /**
   * Forget every key, as a restart would.
   * 清空全部键，与重启等价。
   */
  reset(): void {
    this.windows.clear()
  }
}

/** One kind's two scopes, as trust.md §2 configures them. 一种内容类型的两套范围，按 trust.md §2 配置。 */
export interface KindLimits {
  readonly member: RateLimitRule
  readonly ip: RateLimitRule
}

/**
 * Compose the key one event is recorded under.
 * @param scope - member or IP.
 * @param identity - the member id or the IP string.
 * @param kind - the content kind.
 * @returns the composed key.
 */
export function limitKey(scope: LimitScope, identity: string, kind: LimitedKind): string {
  return `${scope}:${identity}:${kind}`
}
