/**
 * 时刻语义工具：一律 UTC 存库，展示层换算；精度到分钟（scheduling.md 能力 1）。
 * 纯函数，无副作用，可单测。
 * The time-semantics helpers: storage is always UTC with minute precision
 * (scheduling.md capability 1). Pure functions, side-effect free, testable.
 * @module @veren/postiz/domain/time
 */

/** 分钟的毫秒宽（重复链与测试用）/ the millisecond width of a minute */
export const MINUTE_MS = 60_000
/** 天的毫秒宽（重复链与测试用）/ the millisecond width of a day */
export const DAY_MS = 86_400_000

/**
 * 规范化为 `YYYY-MM-DDTHH:mm:00.000Z`；非法输入抛 422（时刻格式非法）。
 * Normalizes to `YYYY-MM-DDTHH:mm:00.000Z`; invalid input throws 422 (the
 * time-format rejection).
 */
export function normalizeUtcMoment(input: string): string {
  const ms = Date.parse(input)
  if (!Number.isFinite(ms) || !hasExplicitZone(input)) {
    throw new Error(`INVALID_TIME_FORMAT: ${input}`)
  }
  return truncateToMinute(new Date(ms))
}

/** 时刻必须自带时区（裸日期按非法处理，避免本地时区漂移）/ a moment must carry an explicit zone */
function hasExplicitZone(input: string): boolean {
  return /[zZ]|[+-]\d{2}:\d{2}$/.test(input)
}

/** 截到整分钟（精度到分钟的设计约束）/ truncate to the whole minute */
export function truncateToMinute(date: Date): string {
  return new Date(Math.floor(date.getTime() / MINUTE_MS) * MINUTE_MS).toISOString()
}

/** 当前 UTC 时刻（可注入时钟时用 now() 传入）/ the current UTC instant */
export function utcNow(): string {
  return new Date().toISOString()
}

/** a ≤ b（字符串比较对 UTC ISO 串即时间序）/ whether a ≤ b on ISO strings */
export function isAtOrBefore(a: string, b: string): boolean {
  return a.localeCompare(b) <= 0
}
