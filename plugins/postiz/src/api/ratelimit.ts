/**
 * 接口限流（api.md §1：按组织每小时/每分钟限额，超限 429 且带 Retry-After）。
 *
 * 本进程内用滑动窗口计数：每个密钥一个桶，窗口 60 秒。多实例部署要共享计数，
 * 那需要一张存计数行的表——这里如实记为偏离，不假装已经全局一致。
 * The rate limiter (api.md §1: a per-organization cap per window; over the cap is
 * 429 with Retry-After). This process keeps a sliding window: one bucket per key,
 * 60 seconds wide. A multi-instance deployment would need a shared counter store;
 * that is recorded as a deviation, never pretended to be globally consistent.
 * @module @veren/postiz/api/ratelimit
 */
import type { ApiKeyRow } from '../store/rows.ts'

/** 限流窗口（毫秒）/ the limiter's window (ms) */
export const RATE_WINDOW_MS = 60_000

/** 一次判定 / one judgement */
export interface RateVerdict {
  readonly allowed: boolean
  /** 超限时建议的重试等待（秒，至少 1）/ the suggested retry wait in seconds (at least 1) when refused */
  readonly retryAfterSeconds: number
  /** 本窗口内已用次数（含本次）/ the calls used in this window (including this one) */
  readonly used: number
  readonly limit: number
}

/** 一个桶（窗口起点 + 计数）/ one bucket (the window's start plus its count) */
interface Bucket {
  windowStartMs: number
  count: number
}

/** 限流器：按密钥 id 分桶，可注入时钟 / the limiter: buckets per key id, with an injectable clock */
export class RateLimiter {
  private readonly buckets = new Map<string, Bucket>()

  constructor(private readonly nowMs: () => number = () => Date.now()) {}

  /**
   * 记一次调用并判定。窗口滚动：距上次窗口起点超过一个窗口即重开。
   * Records one call and judges it; the window rolls over once a full window
   * has passed since its start.
   */
  hit(key: ApiKeyRow): RateVerdict {
    const now = this.nowMs()
    const bucket = this.bucketOf(key.id, now)
    if (bucket.count >= key.limitPerMinute) {
      return { allowed: false, retryAfterSeconds: retryAfterOf(bucket, now), used: bucket.count, limit: key.limitPerMinute }
    }
    bucket.count += 1
    return { allowed: true, retryAfterSeconds: 0, used: bucket.count, limit: key.limitPerMinute }
  }

  /** 当前窗口内已用次数（不计数）/ the calls used in the current window (does not count) */
  used(key: ApiKeyRow): number {
    return this.bucketOf(key.id, this.nowMs()).count
  }

  /** 取桶（过窗即重开）/ takes the bucket (rolls over when the window elapsed) */
  private bucketOf(keyId: string, now: number): Bucket {
    const existing = this.buckets.get(keyId)
    if (existing === undefined || now - existing.windowStartMs >= RATE_WINDOW_MS) {
      const fresh: Bucket = { windowStartMs: now, count: 0 }
      this.buckets.set(keyId, fresh)
      return fresh
    }
    return existing
  }
}

/** 建议等待秒数：窗口剩余时间向上取整，至少 1 / the wait in whole seconds, at least 1 */
function retryAfterOf(bucket: Bucket, now: number): number {
  const remainingMs = RATE_WINDOW_MS - (now - bucket.windowStartMs)
  return Math.max(1, Math.ceil(remainingMs / 1000))
}
