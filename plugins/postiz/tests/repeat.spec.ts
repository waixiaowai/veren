/**
 * 重复链的单元锁（RQ7 / SY9）：间隔减耗时的等待、每次发生独立登记、
 * 无间隔不登记。
 * Unit locks over the repeat chain (RQ7 / SY9): the interval-minus-elapsed
 * wait, an independent registration per occurrence, and no registration
 * without an interval.
 * @module @veren/postiz/tests/repeat.spec
 */
import { describe, expect, it } from 'vitest'
import { advanceRepeat, nextOccurrenceUtc } from '../src/scheduling/repeat.ts'
import type { PostRow } from '../src/store/rows.ts'

/** 已发布根（可带间隔）/ a published root (optionally repeating) */
function publishedRoot(overrides: Partial<PostRow> = {}): PostRow {
  return {
    id: 'p-root',
    organizationId: 'main',
    state: 'PUBLISHED',
    publishAtUtc: '2026-01-02T10:00:00.000Z',
    publishedAt: '2026-01-02T10:00:00.000Z',
    integrationId: 'int-a',
    providerIdentifier: 'mock',
    groupId: 'g-1',
    content: 'hello',
    delayMinutes: 0,
    media: [],
    tags: [],
    creationMethod: 'MCP',
    approval: 'NO',
    createdAt: '2026-01-02T09:00:00.000Z',
    ...overrides,
  }
}

/** 记录登记调用的端口 / the port recording registrations */
function portOf(): { calls: Array<{ rootPostId: string, occurrence: number, waitMs: number }>, enqueueOccurrence: (rootPostId: string, occurrence: number, waitMs: number) => Promise<void> } {
  const calls: Array<{ rootPostId: string, occurrence: number, waitMs: number }> = []
  return {
    calls,
    enqueueOccurrence: async (rootPostId, occurrence, waitMs) => { calls.push({ rootPostId, occurrence, waitMs }) },
  }
}

describe('advanceRepeat', () => {
  it('waits interval minus the elapsed publish time (SY9: no early burst)', async () => {
    const port = portOf()
    const publishedAt = '2026-01-02T10:00:00.000Z'
    const nowMs = Date.parse(publishedAt) + 10 * 60_000
    const advanced = await advanceRepeat(port, publishedRoot({ intervalInDays: 3 }), nowMs)
    expect(advanced).toBe(true)
    expect(port.calls[0]?.waitMs).toBe(3 * 86_400_000 - 10 * 60_000)
    expect(port.calls[0]?.rootPostId).toBe('p-root')
  })

  it('advances the occurrence counter from the consumed count', async () => {
    const port = portOf()
    await advanceRepeat(port, publishedRoot({ intervalInDays: 3, repeatCount: 2 }), Date.parse('2026-01-02T10:00:00.000Z'))
    expect(port.calls[0]?.occurrence).toBe(3)
  })

  it('registers nothing without an interval (no repeat chain)', async () => {
    const port = portOf()
    const advanced = await advanceRepeat(port, publishedRoot(), Date.parse('2026-01-02T10:00:00.000Z'))
    expect(advanced).toBe(false)
    expect(port.calls).toHaveLength(0)
  })

  it('reports the next occurrence instant for observability', () => {
    const nowMs = Date.parse('2026-01-02T10:10:00.000Z')
    expect(nextOccurrenceUtc(publishedRoot({ intervalInDays: 3 }), nowMs)).toBe('2026-01-05T10:00:00.000Z')
  })
})
