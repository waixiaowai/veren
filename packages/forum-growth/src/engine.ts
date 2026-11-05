/**
 * The growth engine: one behaviour event becomes progress, then a completion,
 * then points, experience, a badge and possibly a level.
 *
 * growth.md §4's pseudocode is followed step by step, including its failure
 * semantics: a task that is not active or has expired is skipped silently, a
 * task at its period cap is skipped, and a duplicate completion is swallowed and
 * the remaining tasks still run. A task that throws rolls back its own progress
 * and rewards and does not disturb the other tasks or the content that caused
 * the event (growth.md key decision 5).
 *
 * 成长引擎：一个行为事件变成进度，再变成完成记录，再变成积分、经验、徽章，并可能升级。
 *
 * 严格按 growth.md §4 的伪代码推进，包括其失败语义：未生效或已过期的任务静默跳过，已达周期上限的任务
 * 跳过，重复的完成被吞掉且其余任务照常执行。抛出异常的任务回滚自己的进度与奖励，且不干扰其他任务或触发
 * 事件的内容（growth.md 关键决策 5）。
 *
 * @module @veren/forum-growth/engine
 */

import { periodKeyOf, type MemberId, type Timestamp } from '@veren/forum-domain'
import { asForumError } from '@veren/forum-domain'
import { crossedMilestone, levelFor } from './levels.ts'
import type { GrowthStore, LevelDefinition, TaskDefinition } from './ports.ts'

/** What happened to one task during one event. 一个事件对一项任务的影响。 */
export type TaskOutcome =
  | { readonly taskId: string; readonly kind: 'skipped'; readonly reason: 'inactive' | 'expired' | 'capped' }
  | { readonly taskId: string; readonly kind: 'advanced'; readonly eventCount: number }
  | { readonly taskId: string; readonly kind: 'completed'; readonly finishNo: number; readonly leveledUp: boolean; readonly level: number }
  | { readonly taskId: string; readonly kind: 'duplicate'; readonly finishNo: number }
  | { readonly taskId: string; readonly kind: 'failed'; readonly reason: string }

/** The result of handling one event. 处理一个事件的结果。 */
export interface EventOutcome {
  readonly memberId: MemberId
  readonly eventType: string
  readonly tasks: readonly TaskOutcome[]
  /** True when any task completed and the member crossed the milestone level. 有任务完成且成员跨过里程碑等级时为真。 */
  readonly crossedMilestone: boolean
}

/**
 * The growth engine.
 *
 * Holds no state of its own: everything it needs is read or written through the
 * store, so an event can be replayed after a restart and produce the same
 * outcome.
 * 成长引擎。它不持有自身状态：所需的一切都经存储读写，因此事件在重启后可以重放并得到相同结果。
 */
export class GrowthEngine {
  /**
   * @param store - where tasks, progress, ledgers and levels live.
   * @param clock - current epoch milliseconds; injected so tests can move time.
   */
  constructor(
    private readonly store: GrowthStore,
    private readonly clock: () => Timestamp = Date.now,
  ) {}

  /**
   * Advance every task registered for one event type.
   *
   * Never throws for a task-level failure: the event that caused it has already
   * happened, and failing to reward it must not undo the content (growth.md key
   * decision 5). A store failure that is not task-scoped still propagates,
   * because that is an infrastructure fault rather than a business one.
   * 推进为该事件类型注册的每一项任务。对任务级失败从不抛出：引起它的事件已经发生，发奖失败不得撤销内容
   * （growth.md 关键决策 5）。不属于某个任务范围的存储故障仍然向上传播，因为那是基础设施故障而非业务故障。
   * @param memberId - who performed the behaviour.
   * @param eventType - the behaviour event.
   * @param at - when it happened; defaults to the clock.
   * @returns what happened to each task.
   */
  async handleEvent(memberId: MemberId, eventType: string, at?: Timestamp): Promise<EventOutcome> {
    const now = at ?? this.clock()
    const tasks = await this.store.tasksFor(eventType)
    const outcomes: TaskOutcome[] = []
    let milestone = false
    for (const task of tasks) {
      const outcome = await this.advanceOne(memberId, task, now)
      if (outcome.kind === 'completed' && outcome.leveledUp) milestone = true
      outcomes.push(outcome)
    }
    return { memberId, eventType, tasks: outcomes, crossedMilestone: milestone }
  }

  /**
   * Advance one task by one event.
   * @param memberId - who performed the behaviour.
   * @param task - the task definition.
   * @param now - when it happened.
   * @returns the outcome for this task.
   */
  private async advanceOne(memberId: MemberId, task: TaskDefinition, now: Timestamp): Promise<TaskOutcome> {
    const taskId = task.id
    if (!isActive(task, now)) {
      return { taskId, kind: 'skipped', reason: task.status !== 'active' ? 'inactive' : 'expired' }
    }
    const periodKey = periodKeyOf(task.period, now)
    try {
      const current = await this.store.progress(memberId, periodKey, taskId)
      const finishCount = current?.finishCount ?? 0
      if (finishCount >= task.maxFinishCount) return { taskId, kind: 'skipped', reason: 'capped' }
      const eventCount = (current?.eventCount ?? 0) + 1
      if (eventCount < task.eventCount) {
        await this.store.saveProgress(memberId, periodKey, taskId, eventCount)
        return { taskId, kind: 'advanced', eventCount }
      }
      return await this.completeOnce(memberId, task, periodKey, finishCount, now)
    } catch (error: unknown) {
      const known = asForumError(error)
      if (known !== undefined && known.message.includes('duplicate')) {
        const seen = await this.store.progress(memberId, periodKey, taskId)
        return { taskId, kind: 'duplicate', finishNo: (seen?.finishCount ?? 0) + 1 }
      }
      return { taskId, kind: 'failed', reason: describe(error) }
    }
  }

  /**
   * Commit the completion that the accumulated events earned.
   * @param memberId - the member.
   * @param task - the task being completed.
   * @param periodKey - the period the completion belongs to.
   * @param finishCount - completions already granted this period.
   * @param now - when it happened.
   * @returns the completion outcome.
   */
  private async completeOnce(
    memberId: MemberId,
    task: TaskDefinition,
    periodKey: string,
    finishCount: number,
    now: Timestamp,
  ): Promise<TaskOutcome> {
    const finishNo = finishCount + 1
    const before = await this.store.levelOf(memberId)
    const outcome = await this.store.complete({
      memberId,
      periodKey,
      taskId: task.id,
      finishNo,
      score: task.score,
      exp: task.exp,
      badgeId: task.badgeId,
      at: now,
    })
    if (!outcome.granted) return { taskId: task.id, kind: 'duplicate', finishNo }
    const milestone = crossedMilestone(before, outcome.levelAfter) || crossedMilestone(outcome.levelBefore, outcome.levelAfter)
    return { taskId: task.id, kind: 'completed', finishNo, leveledUp: milestone, level: outcome.levelAfter }
  }
}

/**
 * Whether a task is in force at this instant.
 * @param task - the task definition.
 * @param now - the current instant.
 * @returns true when active and inside its time window.
 */
function isActive(task: TaskDefinition, now: Timestamp): boolean {
  if (task.status !== 'active') return false
  if (task.startTime !== 0 && now < task.startTime) return false
  if (task.endTime !== 0 && now > task.endTime) return false
  return true
}

/**
 * Render a caught value as a short reason for the outcome report.
 * @param error - the caught value.
 * @returns a human-readable reason.
 */
function describe(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}

/**
 * Read a member's level from experience, for callers that already have the total.
 * @param exp - the accumulated experience.
 * @param levels - the level table.
 * @returns the level.
 */
export function levelFromExp(exp: number, levels: readonly LevelDefinition[]): number {
  return levelFor(exp, levels)
}
