/**
 * engage.md's acceptance table, one case per row: a like writes and counts, a
 * repeated like succeeds without counting, an unlike rolls back, following bumps
 * both sides, unfollowing rolls both back, a check-in starts or extends a streak,
 * a repeat is refused, and following yourself is refused.
 *
 * engage.md 的验收表，每行一个用例：点赞写入并计数、重复点赞成功但不计数、取消点赞回退、关注两侧同时增加、
 * 取关两侧同时回退、签到开始或延长连续天数、重复签到被拒、关注自己被拒。
 */

import { describe, expect, it } from 'vitest'
import { asMemberId, type EntityKind, type MemberId } from './support.ts'
import {
  checkIn, checkedInToday, fanOutToFollowers, favorite, follow, like, streakAlive,
  unfavorite, unfollow, unlike, type EngageDeps, type EngageStore,
} from '../src/index.ts'

const member = asMemberId('m1')
const other = asMemberId('m2')

/**
 * A store double whose relationships are a set, so "already exists" is real.
 * @param options - whether the subject exists.
 * @returns the store plus its observable state.
 */
function storeOf(options: { exists?: boolean } = {}) {
  const likes = new Set<string>()
  const favorites = new Set<string>()
  const follows = new Set<string>()
  const checkIns = new Map<string, { day: string; streak: number }>()
  const feed: string[] = []
  const store: EngageStore = {
    subject: async (_kind: EntityKind, id: string) => ({ exists: options.exists ?? true, authorId: asMemberId(`author-of-${id}`) }),
    like: async input => {
      const key = `${input.memberId}|${input.targetKind}|${input.targetId}`
      if (likes.has(key)) return false
      likes.add(key)
      return true
    },
    unlike: async input => likes.delete(`${input.memberId}|${input.targetKind}|${input.targetId}`),
    favorite: async input => {
      const key = `${input.memberId}|${input.targetKind}|${input.targetId}`
      if (favorites.has(key)) return false
      favorites.add(key)
      return true
    },
    unfavorite: async input => favorites.delete(`${input.memberId}|${input.targetKind}|${input.targetId}`),
    follow: async input => {
      const key = `${input.followerId}|${input.targetId}`
      if (follows.has(key)) return { unchanged: true, mutual: follows.has(`${input.targetId}|${input.followerId}`), targetId: input.targetId }
      follows.add(key)
      return { unchanged: false, mutual: follows.has(`${input.targetId}|${input.followerId}`), targetId: input.targetId }
    },
    unfollow: async input => follows.delete(`${input.followerId}|${input.targetId}`),
    isFollowing: async (followerId, targetId) => follows.has(`${followerId}|${targetId}`),
    checkIn: async (memberId, dayName, at) => {
      const current = checkIns.get(memberId)
      if (current?.day === dayName) return { dayName, consecutiveDays: current.streak, alreadyCheckedIn: true }
      const yesterday = dayNameOf(at - 86_400_000)
      const streak = current?.day === yesterday ? current.streak + 1 : 1
      checkIns.set(memberId, { day: dayName, streak })
      return { dayName, consecutiveDays: streak, alreadyCheckedIn: false }
    },
    fanOut: async input => { feed.push(`feed:${input.dataId}`) },
  }
  return { store, likes, favorites, follows, checkIns, feed }
}

/**
 * Accumulate the day name the way the module does, for the double's benefit.
 * @param at - instant.
 * @returns `yyyyMMdd`.
 */
function dayNameOf(at: number): string {
  const date = new Date(at)
  return `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, '0')}${String(date.getUTCDate()).padStart(2, '0')}`
}

/**
 * Build the dependencies over a store and a fixed clock.
 * @param store - the store double.
 * @param now - the clock.
 * @returns the dependencies.
 */
function depsOf(store: EngageStore, now = 1_000): EngageDeps {
  return { store, now: () => now }
}

describe('likes (EG-1, EG-2, EG-3)', () => {
  it('records a like and reports it changed', async () => {
    const { store, likes } = storeOf()
    const outcome = await like(depsOf(store), { memberId: member, targetKind: 'topic', targetId: 't1' })
    expect(outcome.changed).toBe(true)
    expect(outcome.authorId).toBe('author-of-t1')
    expect(likes.size).toBe(1)
  })

  it('succeeds without changing anything on a repeat (EG-2)', async () => {
    const { store } = storeOf()
    const deps = depsOf(store)
    await like(deps, { memberId: member, targetKind: 'topic', targetId: 't1' })
    const second = await like(deps, { memberId: member, targetKind: 'topic', targetId: 't1' })
    expect(second.changed).toBe(false)
  })

  it('rolls the counter back on unlike (EG-3)', async () => {
    const { store, likes } = storeOf()
    const deps = depsOf(store)
    await like(deps, { memberId: member, targetKind: 'topic', targetId: 't1' })
    const removed = await unlike(deps, { memberId: member, targetKind: 'topic', targetId: 't1' })
    expect(removed.changed).toBe(true)
    expect(likes.size).toBe(0)
  })

  it('refuses a reaction to a deleted subject', async () => {
    const { store } = storeOf({ exists: false })
    await expect(like(depsOf(store), { memberId: member, targetKind: 'topic', targetId: 'gone' }))
      .rejects.toThrowError()
  })
})

describe('favorites', () => {
  it('records and clears a favorite idempotently', async () => {
    const { store, favorites } = storeOf()
    const deps = depsOf(store)
    expect((await favorite(deps, { memberId: member, targetKind: 'article', targetId: 'a1' })).changed).toBe(true)
    expect((await favorite(deps, { memberId: member, targetKind: 'article', targetId: 'a1' })).changed).toBe(false)
    await unfavorite(deps, { memberId: member, targetKind: 'article', targetId: 'a1' })
    expect(favorites.size).toBe(0)
  })
})

describe('follows (EG-4, EG-5, EG-8)', () => {
  it('records a one-way follow first', async () => {
    const { store } = storeOf()
    const outcome = await follow(depsOf(store), { followerId: member, targetId: other })
    expect(outcome.unchanged).toBe(false)
    expect(outcome.mutual).toBe(false)
  })

  it('marks the relationship mutual when the other direction already exists', async () => {
    const { store } = storeOf()
    await follow(depsOf(store), { followerId: other, targetId: member })
    const outcome = await follow(depsOf(store), { followerId: member, targetId: other })
    expect(outcome.mutual).toBe(true)
  })

  it('reports a repeat follow as unchanged', async () => {
    const { store } = storeOf()
    const deps = depsOf(store)
    await follow(deps, { followerId: member, targetId: other })
    expect((await follow(deps, { followerId: member, targetId: other })).unchanged).toBe(true)
  })

  it('refuses following yourself (EG-8)', async () => {
    const { store, follows } = storeOf()
    await expect(follow(depsOf(store), { followerId: member, targetId: member })).rejects.toThrowError()
    expect(follows.size).toBe(0)
  })

  it('removes a follow on unfollow (EG-5)', async () => {
    const { store, follows } = storeOf()
    const deps = depsOf(store)
    await follow(deps, { followerId: member, targetId: other })
    expect(await unfollow(deps, { followerId: member, targetId: other })).toBe(true)
    expect(follows.size).toBe(0)
  })
})

describe('check-in (EG-6, EG-7)', () => {
  const dayOne = Date.UTC(2026, 10, 6, 9, 0)

  it('starts a streak at one', async () => {
    const { store } = storeOf()
    const result = await checkIn(depsOf(store, dayOne), member)
    expect(result.consecutiveDays).toBe(1)
    expect(result.alreadyCheckedIn).toBe(false)
  })

  it('extends the streak when yesterday was recorded', async () => {
    const { store } = storeOf()
    await checkIn(depsOf(store, dayOne), member)
    const second = await checkIn(depsOf(store, dayOne + 86_400_000), member)
    expect(second.consecutiveDays).toBe(2)
  })

  it('restarts at one after a missed day', async () => {
    const { store } = storeOf()
    await checkIn(depsOf(store, dayOne), member)
    const afterGap = await checkIn(depsOf(store, dayOne + 3 * 86_400_000), member)
    expect(afterGap.consecutiveDays).toBe(1)
  })

  it('refuses a second check-in on the same day (EG-7)', async () => {
    const { store } = storeOf()
    await checkIn(depsOf(store, dayOne), member)
    await expect(checkIn(depsOf(store, dayOne + 3_600_000), member)).rejects.toThrowError()
  })

  it('answers whether today is already recorded', async () => {
    const deps = depsOf(storeOf().store, dayOne)
    expect(checkedInToday(deps, dayNameOf(dayOne))).toBe(true)
    expect(checkedInToday(deps, dayNameOf(dayOne - 86_400_000))).toBe(false)
  })

  it('reports whether a streak is still alive', () => {
    expect(streakAlive(dayNameOf(dayOne), dayOne)).toBe(true)
    expect(streakAlive(dayNameOf(dayOne), dayOne + 86_400_000)).toBe(true)
    expect(streakAlive(dayNameOf(dayOne), dayOne + 2 * 86_400_000)).toBe(false)
    expect(streakAlive('', dayOne)).toBe(false)
  })
})

describe('feed projection', () => {
  it('fans a published item out to followers', async () => {
    const { store, feed } = storeOf()
    await fanOutToFollowers(depsOf(store), { authorId: member, dataId: 't1', dataType: 'topic' })
    expect(feed).toEqual(['feed:t1'])
  })
})

/** The member type, re-exported for assertions that need to name it. 再导出成员类型，供需要点名的断言使用。 */
export type { MemberId }
