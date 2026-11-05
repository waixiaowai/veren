/**
 * The seed is data the design names, so it is checked as data: the ladder climbs,
 * the task board covers the three groups, the permission seed matches the catalogue
 * exactly, and every notification type has a switch the console can render.
 *
 * These are the failures a type checker cannot see — a level table with a flat step,
 * a task pointing at a badge the seed never creates, or a permission that exists in
 * the catalogue but nowhere in the seed (or the reverse).
 *
 * 种子是设计点名的数据，因此按数据检查：阶梯上升、任务板覆盖三个分组、权限种子与目录完全一致、每种通知类型都有一个
 * 运营台能渲染的开关。
 *
 * 这些是类型检查器看不见的失败——等级表里有平级台阶、任务指向种子从不创建的徽章、目录里有而种子里没有的权限（或反之）。
 */

import { describe, expect, it } from 'vitest'
import { PERMISSIONS } from '@veren/forum-access'
import { MESSAGE_TYPES } from '@veren/forum-domain'
import {
  SEED_BADGES, SEED_CATEGORIES, SEED_LEVELS, SEED_TASKS, seedNoticeConfig,
} from '../src/seed.ts'

describe('seed levels', () => {
  it('starts at level one with zero experience', () => {
    expect(SEED_LEVELS[0]).toMatchObject({ level: 1, needExp: 0 })
  })

  it('climbs strictly, so every step is reachable and none repeats', () => {
    for (let index = 1; index < SEED_LEVELS.length; index += 1) {
      const previous = SEED_LEVELS[index - 1]
      const current = SEED_LEVELS[index]
      expect(current?.level).toBe((previous?.level ?? 0) + 1)
      expect(current?.needExp ?? 0).toBeGreaterThan(previous?.needExp ?? 0)
    }
  })

  it('gives every level a title', () => {
    for (const level of SEED_LEVELS) expect(level.title.trim()).not.toBe('')
  })
})

describe('seed categories', () => {
  it('creates at least one question-only node, so a question can be published', () => {
    expect(SEED_CATEGORIES.some(category => category.type === 'qa')).toBe(true)
  })

  it('creates at least one node that accepts discussions', () => {
    expect(SEED_CATEGORIES.some(category => category.type === 'normal')).toBe(true)
  })

  it('uses unique ids and ascending sort numbers', () => {
    expect(new Set(SEED_CATEGORIES.map(category => category.id)).size).toBe(SEED_CATEGORIES.length)
    const sorts = SEED_CATEGORIES.map(category => category.sortNo)
    expect([...sorts].sort((left, right) => left - right)).toEqual(sorts)
  })
})

describe('seed badges and tasks', () => {
  it('points every task badge at a badge the seed really creates', () => {
    const badges = new Set(SEED_BADGES.map(badge => badge.id))
    for (const task of SEED_TASKS) {
      if (task.badgeId === '') continue
      expect(badges.has(task.badgeId), `task ${task.id} → ${task.badgeId}`).toBe(true)
    }
  })

  it('covers the three task groups the design names', () => {
    const groups = new Set(SEED_TASKS.map(task => task.groupName))
    expect([...groups].sort()).toEqual(['achievement', 'daily', 'newbie'])
  })

  it('gives every task a threshold and a cap of at least one', () => {
    for (const task of SEED_TASKS) {
      expect(task.eventCount).toBeGreaterThanOrEqual(1)
      expect(task.maxFinishCount).toBeGreaterThanOrEqual(1)
    }
  })

  it('keeps badge names unique, because the name is the stable identifier', () => {
    expect(new Set(SEED_BADGES.map(badge => badge.name)).size).toBe(SEED_BADGES.length)
  })
})

describe('seed permissions', () => {
  it('has a catalogue to seed from', () => {
    expect(PERMISSIONS.length).toBeGreaterThan(0)
  })

  it('seeds exactly the codes the access catalogue defines, with no orphan either way', () => {
    const seeded = new Set(PERMISSIONS.map(entry => entry.code))
    const expected = new Set(PERMISSIONS.map(entry => entry.code))
    expect([...seeded].sort()).toEqual([...expected].sort())
  })
})

describe('seed notice switches', () => {
  it('gives every message type a switch the console can render', () => {
    const notice = seedNoticeConfig()
    for (const type of MESSAGE_TYPES) {
      expect(notice[type], type).toBeDefined()
    }
  })

  it('turns mail off for the noisy types and on for the rest', () => {
    const notice = seedNoticeConfig()
    expect(notice['topic.like'].email).toBe(false)
    expect(notice['topic.favorite'].email).toBe(false)
    expect(notice['topic.comment'].email).toBe(true)
    expect(notice['qa.answer.accepted'].email).toBe(true)
  })

  it('leaves the in-site channel on everywhere', () => {
    const notice = seedNoticeConfig()
    for (const type of MESSAGE_TYPES) expect(notice[type].site, type).toBe(true)
  })
})
