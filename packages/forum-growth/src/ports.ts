/**
 * The growth module's storage seam: tasks, progress, completion records, the two
 * ledgers, badges and levels.
 *
 * `complete()` is one call because growth.md's key decision 1 forbids "完成记录
 * 已写、奖励未发" — the progress advance, the completion record and every reward
 * must commit or roll back together. Splitting it into separate store methods
 * would let a later refactor commit half of it.
 *
 * 成长模块的存储接缝：任务、进度、完成记录、两个流水、徽章与等级。
 *
 * `complete()` 是单次调用，因为 growth.md 关键决策 1 禁止「完成记录已写、奖励未发」——进度推进、
 * 完成记录与全部奖励必须一起提交或一起回滚。拆成多个存储方法会让后来的重构有机会只提交其中一半。
 *
 * @module @veren/forum-growth/ports
 */

import type { BadgeId, MemberId, TaskId, Timestamp } from '@veren/forum-domain'

/** One task configuration as growth reads it. growth 读取的一条任务配置。 */
export interface TaskDefinition {
  readonly id: TaskId
  readonly eventType: string
  readonly score: number
  readonly exp: number
  /** `null` when the task grants no badge. 不授予徽章时为 `null`。 */
  readonly badgeId: BadgeId | null
  readonly period: 'lifetime' | 'daily' | 'weekly' | 'monthly' | 'yearly'
  /** Events needed per completion. 完成一次所需事件数。 */
  readonly eventCount: number
  /** Completions allowed per period. 每周期允许完成次数。 */
  readonly maxFinishCount: number
  readonly startTime: Timestamp
  readonly endTime: Timestamp
  readonly status: 'active' | 'disabled'
}

/** One member's progress on one task in one period. 成员在一个周期内对某项任务的进度。 */
export interface TaskProgressRecord {
  readonly memberId: MemberId
  readonly periodKey: string
  readonly taskId: TaskId
  /** Events accumulated toward the next completion. 向下一次完成累计的事件数。 */
  readonly eventCount: number
  /** Completions already granted this period. 本周期已发放的完成次数。 */
  readonly finishCount: number
}

/** What one completion grants. 一次完成发放的内容。 */
export interface CompletionGrant {
  readonly memberId: MemberId
  readonly periodKey: string
  readonly taskId: TaskId
  /** Ordinal within the period, starting at 1; the idempotency key. 周期内顺位，从 1 开始；幂等键。 */
  readonly finishNo: number
  readonly score: number
  readonly exp: number
  readonly badgeId: BadgeId | null
  readonly at: Timestamp
}

/** The outcome of committing one completion. 提交一次完成的结果。 */
export interface CompletionOutcome {
  /** `false` when the completion record already existed and nothing was granted. 完成记录已存在且未发放任何东西时为 `false`。 */
  readonly granted: boolean
  /** The member's level before the grant. 发放前的成员等级。 */
  readonly levelBefore: number
  /** The member's level after the grant; higher than `levelBefore` on a level-up. 发放后的成员等级；升级时高于 `levelBefore`。 */
  readonly levelAfter: number
}

/** One level threshold. 一个等级门槛。 */
export interface LevelDefinition {
  readonly level: number
  readonly needExp: number
  /** Display title for the level, e.g. "新手上路". 该等级的显示标题，如「新手上路」。 */
  readonly title: string
  readonly status: 'active' | 'disabled'
}

/** Where growth state lives. 成长状态所在之处。 */
export interface GrowthStore {
  /**
   * Read the tasks registered for one event type.
   * @param eventType - the behaviour event.
   * @returns the tasks, including disabled ones; the engine filters.
   */
  tasksFor(eventType: string): Promise<readonly TaskDefinition[]>
  /**
   * Read one progress row.
   * @param memberId - the member.
   * @param periodKey - the period.
   * @param taskId - the task.
   * @returns the row, or `undefined` when the member has not started it.
   */
  progress(memberId: MemberId, periodKey: string, taskId: TaskId): Promise<TaskProgressRecord | undefined>
  /**
   * Commit one completion atomically: advance progress, insert the completion
   * record, grant points and experience, grant the badge, recompute the level.
   *
   * Implementations must make a duplicate `finishNo` a no-op rather than an
   * error, so a retried event reports `granted: false` instead of failing.
   * 原子提交一次完成：推进进度、插入完成记录、发放积分与经验、授予徽章、重算等级。实现必须把重复的
   * `finishNo` 变成无操作而不是错误，因此重试的事件报告 `granted: false` 而不是失败。
   * @param grant - what is being granted.
   * @returns what actually happened.
   */
  complete(grant: CompletionGrant): Promise<CompletionOutcome>
  /**
   * Persist the accumulated (not yet completed) event count.
   * @param memberId - the member.
   * @param periodKey - the period.
   * @param taskId - the task.
   * @param eventCount - the new accumulated count.
   */
  saveProgress(memberId: MemberId, periodKey: string, taskId: TaskId, eventCount: number): Promise<void>
  /**
   * Read the level table, ordered by level ascending.
   * @returns every level definition.
   */
  levels(): Promise<readonly LevelDefinition[]>
  /**
   * Read one member's current level.
   * @param memberId - the member.
   * @returns the level, defaulting to 1 for an unknown member.
   */
  levelOf(memberId: MemberId): Promise<number>
  /**
   * Read one member's accumulated experience.
   * @param memberId - the member.
   * @returns the experience total.
   */
  expOf(memberId: MemberId): Promise<number>
}
