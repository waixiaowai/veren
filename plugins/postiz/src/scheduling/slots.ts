/**
 * 时隙建议的纯判定面（scheduling.md 能力 2 的算法）：按天扫描渠道的每日分钟
 * 偏移，取"晚于起始时刻且未被占用"的最早时隙；一天内全部时隙被占则推进到
 * 下一天；一年（366 天）内找不到空档则回退次日首个时隙并标注回退。
 * 行的全部比较都在 UTC 上展开，展示层换算用户时区。
 * The pure slot-suggestion judgement (ability 2): scan the channel's daily
 * minute offsets per day, take the earliest unoccupied slot after the
 * from-moment; on an exhausted day advance to the next; no free slot within
 * a year (366 days) yields the next day's first slot marked as fallback. All
 * comparisons run on UTC; presentation converts the user's zone.
 * @module @veren/postiz/scheduling/slots
 */
import type { SlotInput, SlotSuggestion } from '../domain/inputs.ts'
import { DAY_MS, MINUTE_MS } from '../domain/time.ts'

/** 找空档的天数上限（一年 + 1 天给回退留位）/ the day cap for finding a free slot (a year plus one for the fallback) */
const MAX_SCAN_DAYS = 366

/**
 * 已占用键集合（"UTC 天序#分钟偏移"）。
 * The occupied-slot key set (`UTC day order#minute offset`).
 */
export function occupiedSlotKeys(momentsUtc: readonly string[]): Set<string> {
  const keys = new Set<string>()
  for (const moment of momentsUtc) {
    const ms = Date.parse(moment)
    if (!Number.isFinite(ms)) continue
    keys.add(`${utcDayStart(ms)}#${Math.floor((ms - utcDayStart(ms)) / MINUTE_MS)}`)
  }
  return keys
}

/**
 * 建议一个时隙。postingTimes 为空的渠道没有配置时隙 → 回退次日起点。
 * Suggests a slot. A channel without postingTimes has no configured slot,
 * so the suggestion falls back to the next day's start.
 */
export function suggestSlot(input: SlotInput): SlotSuggestion {
  const fromMs = Date.parse(input.fromUtc)
  const taken = occupiedSlotKeys(input.takenMomentsUtc)
  for (let day = 0; day < MAX_SCAN_DAYS; day += 1) {
    const dayStart = utcDayStart(input.nowMs) + day * DAY_MS
    const free = input.postingTimes
      .map((minutes) => ({ minutes, slotMs: dayStart + minutes * MINUTE_MS }))
      .filter((candidate) => candidate.slotMs >= fromMs && !taken.has(`${dayStart}#${candidate.minutes}`))
      .sort((one, other) => one.slotMs - other.slotMs)
    if (free.length > 0) {
      return { publishAtUtc: new Date(free[0]!.slotMs).toISOString(), basis: 'configured' }
    }
  }
  const fallbackMs = utcDayStart(input.nowMs) + DAY_MS
  return { publishAtUtc: new Date(fallbackMs).toISOString(), basis: 'fallback' }
}

/** 时刻的 UTC 零点 / a moment's UTC midnight */
function utcDayStart(ms: number): number {
  return Math.floor(ms / DAY_MS) * DAY_MS
}
