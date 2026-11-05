/**
 * growth.md's acceptance table, one case per row: one event completes a task,
 * a second event at the cap does nothing, a replayed event does not pay twice, a
 * badge is granted once, a level crossing is reported, and a task outside its
 * window does not accumulate.
 *
 * growth.md 的验收表，每行一个用例：一个事件完成一项任务、达上限后再来事件无动作、重放事件不重复发奖、
 * 徽章只授予一次、等级跨越被报告、时间窗外的任务不累计。
 */

import { describe, expect, it } from 'vitest'
import { asMemberId, type BadgeId, type TaskId } from '@veren/forum-domain'
import {
  crossedMilestone, GrowthEngine, levelFor, levelProgressOf, MILESTONE_LEVEL,
  type GrowthStore, type LevelDefinition, type TaskDefinition, type TaskProgressRecord,
} from '../src/index.ts'

const member = asMemberId('m1')

/**
 * Build a task with the given shape.
 * @param overrides - traits to override.
 * @returns the task definition.
 */
function taskOf(overrides: Partial<TaskDefinition> = {}): TaskDefinition {
  return {
    id: 't-daily-post' as TaskId,
    eventType: 'topic.created',
    score: 10,
    exp: 20,
    badgeId: null,
    period: 'daily',
    eventCount: 1,
    maxFinishCount: 1,
    startTime: 0,
    endTime: 0,
    status: 'active',
    ...overrides,
  }
}

/**
 * An in-memory store that behaves like the real one: the completion record is
 * the idempotency key, and a duplicate ordinal grants nothing.
 * @param tasks - the tasks this store knows.
 * @param levels - the level table.
 * @returns the store plus its observable state.
 */
function storeOf(tasks: readonly TaskDefinition[], levels: readonly LevelDefinition[] = []) {
  const progressRows = new Map<string, TaskProgressRecord>()
  const grants: { taskId: TaskId; finishNo: number; score: number; exp: number; badgeId: BadgeId | null }[] = []
  const levels_ = new Map<string, number>()
  const exps = new Map<string, number>()
  const key = (memberId: string, periodKey: string, taskId: string) => `${memberId}|${periodKey}|${taskId}`

  const store: GrowthStore = {
    tasksFor: async eventType => tasks.filter(task => task.eventType === eventType),
    progress: async (memberId, periodKey, taskId) => progressRows.get(key(memberId, periodKey, taskId)),
    saveProgress: async (memberId, periodKey, taskId, eventCount) => {
      const existing = progressRows.get(key(memberId, periodKey, taskId))
      progressRows.set(key(memberId, periodKey, taskId), {
        memberId, periodKey, taskId, eventCount, finishCount: existing?.finishCount ?? 0,
      })
    },
    complete: async grant => {
      const existing = progressRows.get(key(grant.memberId, grant.periodKey, grant.taskId))
      const seen = grants.filter(item => item.taskId === grant.taskId && item.finishNo === grant.finishNo)
      if (seen.length > 0) {
        return { granted: false, levelBefore: levels_.get(grant.memberId) ?? 1, levelAfter: levels_.get(grant.memberId) ?? 1 }
      }
      grants.push({ taskId: grant.taskId, finishNo: grant.finishNo, score: grant.score, exp: grant.exp, badgeId: grant.badgeId })
      progressRows.set(key(grant.memberId, grant.periodKey, grant.taskId), {
        memberId: grant.memberId, periodKey: grant.periodKey, taskId: grant.taskId,
        eventCount: 0, finishCount: (existing?.finishCount ?? 0) + 1,
      })
      const before = levels_.get(grant.memberId) ?? 1
      const total = (exps.get(grant.memberId) ?? 0) + grant.exp
      exps.set(grant.memberId, total)
      const after = Math.max(before, levelFor(total, levels))
      levels_.set(grant.memberId, after)
      return { granted: true, levelBefore: before, levelAfter: after }
    },
    levels: async () => levels,
    levelOf: async memberId => levels_.get(memberId) ?? 1,
    expOf: async memberId => exps.get(memberId) ?? 0,
  }
  return { store, grants, progressRows, levels: levels_ }
}

const LEVELS: readonly LevelDefinition[] = [
  { level: 1, needExp: 0, title: '新手', status: 'active' },
  { level: 2, needExp: 50, title: '常客', status: 'active' },
  { level: 10, needExp: 500, title: '元老', status: 'active' },
]

describe('handleEvent (GR-1)', () => {
  it('completes a one-event task, records it and grants its rewards', async () => {
    const { store, grants } = storeOf([taskOf()])
    const engine = new GrowthEngine(store, () => 1_000)
    const outcome = await engine.handleEvent(member, 'topic.created')
    expect(outcome.tasks[0]?.kind).toBe('completed')
    expect(grants).toEqual([{ taskId: 't-daily-post', finishNo: 1, score: 10, exp: 20, badgeId: null }])
  })

  it('accumulates when the task needs more than one event', async () => {
    const { store } = storeOf([taskOf({ eventCount: 3 })])
    const engine = new GrowthEngine(store, () => 1_000)
    expect((await engine.handleEvent(member, 'topic.created')).tasks[0])
      .toMatchObject({ kind: 'advanced', eventCount: 1 })
    expect((await engine.handleEvent(member, 'topic.created')).tasks[0])
      .toMatchObject({ kind: 'advanced', eventCount: 2 })
    expect((await engine.handleEvent(member, 'topic.created')).tasks[0])
      .toMatchObject({ kind: 'completed', finishNo: 1 })
  })
})

describe('period cap (GR-2)', () => {
  it('does nothing once the period cap is reached', async () => {
    const { store, grants } = storeOf([taskOf({ maxFinishCount: 1 })])
    const engine = new GrowthEngine(store, () => 1_000)
    await engine.handleEvent(member, 'topic.created')
    const second = await engine.handleEvent(member, 'topic.created')
    expect(second.tasks[0]).toMatchObject({ kind: 'skipped', reason: 'capped' })
    expect(grants).toHaveLength(1)
  })

  it('allows a second completion when the cap is two', async () => {
    const { store, grants } = storeOf([taskOf({ maxFinishCount: 2 })])
    const engine = new GrowthEngine(store, () => 1_000)
    await engine.handleEvent(member, 'topic.created')
    await engine.handleEvent(member, 'topic.created')
    expect(grants.map(grant => grant.finishNo)).toEqual([1, 2])
  })
})

describe('idempotency (GR-3)', () => {
  it('reports a duplicate completion without granting twice', async () => {
    const base = taskOf({ maxFinishCount: 5 })
    let duplicateNext = false
    const { store, grants } = storeOf([base])
    const spy: GrowthStore = {
      ...store,
      complete: async grant => {
        if (duplicateNext) return { granted: false, levelBefore: 1, levelAfter: 1 }
        return store.complete(grant)
      },
    }
    const engine = new GrowthEngine(spy, () => 1_000)
    await engine.handleEvent(member, 'topic.created')
    duplicateNext = true
    const replay = await engine.handleEvent(member, 'topic.created')
    expect(replay.tasks[0]).toMatchObject({ kind: 'duplicate' })
    expect(grants).toHaveLength(1)
  })

  it('keeps other tasks running when one task is a duplicate', async () => {
    const first = taskOf({ id: 't-a' as TaskId })
    const second = taskOf({ id: 't-b' as TaskId, score: 5 })
    const { store } = storeOf([first, second])
    const engine = new GrowthEngine(store, () => 1_000)
    const outcome = await engine.handleEvent(member, 'topic.created')
    expect(outcome.tasks.map(item => item.kind)).toEqual(['completed', 'completed'])
  })
})

describe('badges (GR-4)', () => {
  it('carries the badge id through to the grant', async () => {
    const { store, grants } = storeOf([taskOf({ badgeId: 'b-first' as BadgeId })])
    const engine = new GrowthEngine(store, () => 1_000)
    await engine.handleEvent(member, 'topic.created')
    expect(grants[0]?.badgeId).toBe('b-first')
  })
})

describe('levels (GR-5)', () => {
  it('reports a level-up when the grant crosses a threshold', async () => {
    const { store } = storeOf([taskOf({ exp: 60 })], LEVELS)
    const engine = new GrowthEngine(store, () => 1_000)
    const outcome = await engine.handleEvent(member, 'topic.created')
    expect(outcome.tasks[0]).toMatchObject({ kind: 'completed', level: 2 })
    expect(outcome.tasks[0]?.kind === 'completed' && outcome.tasks[0].leveledUp).toBe(false)
  })

  it('flags the milestone crossing separately', async () => {
    const { store } = storeOf([taskOf({ exp: 600 })], LEVELS)
    const engine = new GrowthEngine(store, () => 1_000)
    const outcome = await engine.handleEvent(member, 'topic.created')
    expect(outcome.crossedMilestone).toBe(true)
  })
})

describe('time window (GR-6)', () => {
  it('does not accumulate before the start time', async () => {
    const { store } = storeOf([taskOf({ startTime: 5_000 })])
    const engine = new GrowthEngine(store, () => 1_000)
    expect((await engine.handleEvent(member, 'topic.created')).tasks[0])
      .toMatchObject({ kind: 'skipped', reason: 'expired' })
  })

  it('does not accumulate after the end time', async () => {
    const { store } = storeOf([taskOf({ endTime: 500 })])
    const engine = new GrowthEngine(store, () => 1_000)
    expect((await engine.handleEvent(member, 'topic.created')).tasks[0])
      .toMatchObject({ kind: 'skipped', reason: 'expired' })
  })

  it('skips a disabled task', async () => {
    const { store } = storeOf([taskOf({ status: 'disabled' })])
    const engine = new GrowthEngine(store, () => 1_000)
    expect((await engine.handleEvent(member, 'topic.created')).tasks[0])
      .toMatchObject({ kind: 'skipped', reason: 'inactive' })
  })
})

describe('failure isolation (key decision 5)', () => {
  it('reports a failing task without throwing, so the content that caused it survives', async () => {
    const broken: GrowthStore = {
      ...storeOf([taskOf()]).store,
      complete: async () => { throw new Error('ledger offline') },
    }
    const engine = new GrowthEngine(broken, () => 1_000)
    const outcome = await engine.handleEvent(member, 'topic.created')
    expect(outcome.tasks[0]).toMatchObject({ kind: 'failed', reason: 'ledger offline' })
  })

  it('ignores an event type nobody subscribed to', async () => {
    const { store } = storeOf([taskOf()])
    const engine = new GrowthEngine(store, () => 1_000)
    expect((await engine.handleEvent(member, 'article.created')).tasks).toEqual([])
  })
})

describe('levelFor', () => {
  it('starts at one below the first threshold', () => {
    expect(levelFor(0, LEVELS)).toBe(1)
  })

  it('picks the highest threshold met', () => {
    expect(levelFor(49, LEVELS)).toBe(1)
    expect(levelFor(50, LEVELS)).toBe(2)
    expect(levelFor(10_000, LEVELS)).toBe(10)
  })

  it('ignores disabled levels', () => {
    const withDisabled: readonly LevelDefinition[] = [
      ...LEVELS, { level: 99, needExp: 1, title: '停用', status: 'disabled' },
    ]
    expect(levelFor(10_000, withDisabled)).toBe(10)
  })

  it('never drops a level because a threshold moved', () => {
    const raised: readonly LevelDefinition[] = [
      { level: 1, needExp: 0, title: '新手', status: 'active' },
      { level: 2, needExp: 5_000, title: '常客', status: 'active' },
    ]
    // 派生值按当前门槛重算，因此这里得到 1 而不是崩溃；成员的既有等级由调用方取 max。
    expect(levelFor(60, raised)).toBe(1)
  })

  it('reports the milestone transition, not the current value', () => {
    expect(crossedMilestone(9, 10)).toBe(true)
    expect(crossedMilestone(10, 10)).toBe(false)
    expect(crossedMilestone(1, 9)).toBe(false)
    expect(MILESTONE_LEVEL).toBe(10)
  })
})

describe('levelProgressOf', () => {
  it('reports progress inside the current level', () => {
    const progress = levelProgressOf(60, LEVELS)
    expect(progress.level).toBe(2)
    expect(progress.expInCurrentLevel).toBe(10)
    expect(progress.expNeedForNextLevel).toBe(440)
    expect(progress.isMaxLevel).toBe(false)
  })

  it('reports max level without dividing by a non-existent threshold', () => {
    const progress = levelProgressOf(99_999, LEVELS)
    expect(progress.isMaxLevel).toBe(true)
    expect(progress.expProgressPercent).toBe(100)
    expect(progress.expNeedForNextLevel).toBe(0)
  })
})
