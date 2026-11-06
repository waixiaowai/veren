/**
 * The forum's fixed vocabulary and rules: identities, error codes, state
 * machines, and the entity shapes the modules exchange.
 *
 * Nothing here touches Cordis, storage, or a clock; every rule is a pure
 * function so it can be unit-tested without any of them. Every other
 * `@veren/forum-*` package depends on this one and on nothing below it.
 *
 * 论坛的固定词汇与规则：标识、错误码、状态机，以及模块之间交换的实体形状。
 *
 * 这里不碰 Cordis、不碰存储、不碰时钟；每条规则都是纯函数，因此不需要它们就能做单元测试。
 * 其余每个 `@veren/forum-*` 包都依赖本包，而本包不依赖它们中的任何一个。
 *
 * @module @veren/forum-domain
 */

import { domainError } from './errors.ts'
import type { TaskRecord } from './back-office-records.ts'

export * from './ids.ts'
export * from './errors.ts'
export * from './states.ts'
export * from './entities.ts'
export * from './back-office-records.ts'

/** The site's currency split: points are spendable, experience only grows. 站点的两种数值：积分可消费，经验只增。 */
export interface ScoreAndExp {
  /** Spendable points; may decrease. 可消费积分，可减少。 */
  readonly score: number
  /** Monotonic experience; never decreases. 单调经验，永不减少。 */
  readonly exp: number
}

/**
 * Clamp a points balance at zero and refuse a negative movement that cannot be
 * paid. Callers check affordability *before* writing; this is the last guard
 * against a ledger that would go negative.
 * 把积分余额夹在零以上，并拒绝无法支付的负向变动。调用方在写入**之前**检查可支付性；这里是
 * 防止账目变负的最后一道守卫。
 * @param balance - the current balance.
 * @param delta - the movement to apply.
 * @returns the new balance.
 * @throws ForumError - when the movement would push the balance below zero.
 */
export function applyScoreDelta(balance: number, delta: number): number {
  const next = balance + delta
  if (next < 0) throw domainError('积分不足')
  return next
}

/**
 * Compute the period key a task's progress is recorded under (growth.md §2).
 *
 * Lifetime tasks use `0`; daily uses `yyyyMMdd`, weekly the ISO year-week,
 * monthly `yyyyMM`, yearly `yyyy`. Period keys are strings so they can be keys
 * in a store without a numeric encoding debate.
 * 计算任务进度记录的周期键（growth.md §2）。一次性任务用 `0`；每日用 `yyyyMMdd`，每周用
 * ISO 年周，每月用 `yyyyMM`，每年用 `yyyy`。周期键是字符串，因此可以直接充当存储键。
 * @param period - the task's period.
 * @param at - epoch milliseconds of the event.
 * @returns the period key.
 */
export function periodKeyOf(period: TaskRecord['period'], at: number): string {
  if (period === 'lifetime') return '0'
  const date = new Date(at)
  const year = String(date.getUTCFullYear())
  if (period === 'yearly') return year
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  if (period === 'monthly') return `${year}${month}`
  if (period === 'daily') return `${year}${month}${String(date.getUTCDate()).padStart(2, '0')}`
  return `${year}${isoWeekOf(date)}`
}

/**
 * ISO-8601 week number, zero-padded to two digits.
 * @param date - the instant to place in a week.
 * @returns the week number as `01`…`53`.
 */
function isoWeekOf(date: Date): string {
  const thursday = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  const dayOfWeek = thursday.getUTCDay() || 7
  thursday.setUTCDate(thursday.getUTCDate() + 4 - dayOfWeek)
  const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1))
  const week = Math.ceil(((thursday.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7)
  return String(week).padStart(2, '0')
}

/**
 * The `yyyyMMdd` day name a check-in is recorded under (engage.md §2).
 * @param at - epoch milliseconds.
 * @returns the day name as a string.
 */
export function dayNameOf(at: number): string {
  return periodKeyOf('daily', at)
}
