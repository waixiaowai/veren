/**
 * Level derivation: experience in, level out, never incremented in place.
 *
 * growth.md key decision 3: the level is a derived value computed from the
 * member's accumulated experience against the level table, so an operator who
 * edits the thresholds and a member who has already crossed one both land in the
 * same answer on the next read. It only ever climbs — a member never loses a
 * level because a threshold moved.
 *
 * 等级推导：经验进、等级出，永不就地累加。
 *
 * growth.md 关键决策 3：等级是由成员的累计经验对照等级表算出的派生值，因此调过门槛的运营者与已跨过
 * 门槛的成员，在下一次读取时会落到同一个答案。它只升不降——成员不会因为门槛移动而失去等级。
 *
 * @module @veren/forum-growth/levels
 */

import type { LevelDefinition } from './ports.ts'

/** The level everyone starts at. 所有人的起始等级。 */
export const BASE_LEVEL = 1

/** The level that fires the extra "reached level ten" event (growth.md §2). 额外触发「等级达到十级」事件的等级（growth.md §2）。 */
export const MILESTONE_LEVEL = 10

/**
 * Compute the level an experience total reaches.
 *
 * Active levels only, ascending; the highest threshold the member has met wins.
 * A total below the first threshold yields `BASE_LEVEL`, which is why the table
 * does not need a level-1 row to be correct.
 * 计算某个经验总量所达到的等级。只算启用的等级，按升序；成员已满足的最高门槛生效。低于首个门槛的总量
 * 得到 `BASE_LEVEL`，这正是等级表不需要 level 1 那一行也能正确的原因。
 * @param exp - the member's accumulated experience.
 * @param levels - the level table, in any order.
 * @returns the level.
 */
export function levelFor(exp: number, levels: readonly LevelDefinition[]): number {
  let reached = BASE_LEVEL
  for (const level of [...levels].sort((left, right) => left.needExp - right.needExp)) {
    if (level.status !== 'active') continue
    if (exp < level.needExp) break
    if (level.level > reached) reached = level.level
  }
  return reached
}

/**
 * Compute the progress report shown beside a level.
 *
 * Every field is present even when the member is at the top configured level,
 * where `levelTitle` is the last title and the remaining fields read `0` — the
 * panel then renders "max level" instead of dividing by a threshold that does
 * not exist.
 * 计算等级旁展示的进度。即便成员处在已配置的最高等级，每个字段也都存在，此时 `levelTitle` 是最后一个
 * 标题、其余字段为 `0`——面板据此渲染「已满级」而不是拿一个不存在的门槛去做除法。
 * @param exp - the member's accumulated experience.
 * @param levels - the level table.
 * @returns the level, its title, and the progress inside it.
 */
export function levelProgressOf(exp: number, levels: readonly LevelDefinition[]): {
  readonly level: number
  readonly levelTitle: string
  readonly expInCurrentLevel: number
  readonly expNeedForNextLevel: number
  readonly expProgressPercent: number
  readonly isMaxLevel: boolean
} {
  const ordered = [...levels]
    .filter(level => level.status === 'active')
    .sort((left, right) => left.needExp - right.needExp)
  const level = levelFor(exp, ordered)
  const current = ordered.find(entry => entry.level === level)
  const next = ordered.find(entry => entry.needExp > exp)
  if (next === undefined) {
    return {
      level,
      levelTitle: current?.title ?? '',
      expInCurrentLevel: 0,
      expNeedForNextLevel: 0,
      expProgressPercent: 100,
      isMaxLevel: true,
    }
  }
  const floor = current?.needExp ?? 0
  const span = Math.max(1, next.needExp - floor)
  const inside = Math.max(0, exp - floor)
  return {
    level,
    levelTitle: current?.title ?? '',
    expInCurrentLevel: inside,
    expNeedForNextLevel: next.needExp - exp,
    expProgressPercent: Math.min(100, Math.round((inside / span) * 100)),
    isMaxLevel: false,
  }
}

/**
 * Report whether a grant carried the member across the milestone level.
 *
 * growth.md §2 fires the "reached level ten" task on the *first* crossing, so
 * the caller needs to know the transition, not the current value.
 * growth.md §2 在**首次**跨过时触发「等级达到十级」任务，因此调用方需要知道的是那次跨越，而不是当前值。
 * @param levelBefore - the level before the grant.
 * @param levelAfter - the level after the grant.
 * @returns true when this grant was the first crossing of the milestone.
 */
export function crossedMilestone(levelBefore: number, levelAfter: number): boolean {
  return levelBefore < MILESTONE_LEVEL && levelAfter >= MILESTONE_LEVEL
}
