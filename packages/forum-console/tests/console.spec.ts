/**
 * console.md's acceptance table, one case per row: the overview returns five
 * metrics, four backlog counts and both recent lists; a listing without the read
 * code is refused; a page size over the cap is clamped with correct paging; a
 * sensitive action appends an audit entry; and a batch reports every item
 * including the ones that failed.
 *
 * console.md 的验收表，每行一个用例：概览返回五项指标、四项待办与两个最近列表；没有读取权限码的列表被拒；
 * 超过上限的页大小被夹紧且分页信息正确；敏感操作追加一条审计；批处理报告每一项，包括失败的那些。
 */

import { describe, expect, it } from 'vitest'
import type { Principal } from '@veren/forum-access'
import { asMemberId, type OperateLogRecord } from './support.ts'
import {
  audit, batchSucceeded, DEFAULT_PAGE_SIZE, listPage, MAX_PAGE_SIZE, normalizePage, overview,
  runBatch, viewCodeOf,
  type ConsoleStore, type OverviewMetrics,
} from '../src/index.ts'

const operator = asMemberId('admin')

/**
 * Build a principal.
 * @param permissions - the codes it holds.
 * @param roles - the role codes it holds.
 * @returns the principal.
 */
function principalOf(permissions: readonly string[] = [], roles: readonly string[] = []): Principal {
  return {
    memberId: operator, nickname: 'admin', status: 'active', forbiddenUntil: 0, observedUntil: 0,
    roles, permissions, emailVerified: true, passwordSet: true,
  }
}

/**
 * An overview fixture with every field populated, so a test can spot an omission.
 * 每项都填好的概览夹具，因此测试能发现遗漏。
 * @returns the overview.
 */
function overviewOf(): OverviewMetrics {
  return {
    metrics: { totalUsers: 10, totalTopics: 20, totalArticles: 3, todayUsers: 1, todayTopics: 2 },
    pending: { pendingTopics: 4, pendingArticles: 1, pendingReports: 2, failedEmails: 0 },
    recent: {
      topics: [{ id: 't1', title: '最近话题', createTime: 5 }],
      users: [{ id: 'u1', title: '最近成员', createTime: 6 }],
    },
  }
}

/**
 * A store double.
 * @param rows - the resource rows it will page over.
 * @returns the store plus its audit log.
 */
function storeOf(rows: readonly Readonly<Record<string, unknown>>[] = []) {
  const audits: OperateLogRecord[] = []
  const calls: { resource: string; page: number; limit: number }[] = []
  const store: ConsoleStore = {
    overview: async () => overviewOf(),
    list: async (resource, query) => {
      calls.push({ resource, page: query.page, limit: query.limit })
      return { results: rows.slice(0, query.limit), page: { page: query.page, limit: query.limit, total: rows.length } }
    },
    appendAudit: async entry => { audits.push(entry) },
  }
  return { store, audits, calls }
}

describe('overview (OP-1)', () => {
  it('returns five metrics, four backlog counts and both recent lists', async () => {
    const { store } = storeOf()
    const metrics = await overview({ store, now: () => 1_000, principal: () => principalOf() })
    expect(Object.keys(metrics.metrics)).toEqual(['totalUsers', 'totalTopics', 'totalArticles', 'todayUsers', 'todayTopics'])
    expect(Object.keys(metrics.pending)).toEqual(['pendingTopics', 'pendingArticles', 'pendingReports', 'failedEmails'])
    expect(metrics.recent.topics).toHaveLength(1)
    expect(metrics.recent.users).toHaveLength(1)
  })

  it('reads the clock once, so "today" means one instant', async () => {
    let reads = 0
    const { store } = storeOf()
    let seen = 0
    const withClock: ConsoleStore = {
      ...store,
      overview: async now => { seen = now; return overviewOf() },
    }
    await overview({ store: withClock, now: () => { reads += 1; return 4_242 }, principal: () => principalOf() })
    expect(reads).toBe(1)
    expect(seen).toBe(4_242)
  })
})

describe('listPage (OP-2, OP-6)', () => {
  it('refuses a listing without the resource read code', async () => {
    const { store, calls } = storeOf()
    await expect(listPage({ store, principal: () => principalOf() }, 'topic', {}))
      .rejects.toMatchObject({ code: 2 })
    expect(calls).toEqual([])
  })

  it('allows a listing with the read code', async () => {
    const { store } = storeOf([{ id: 't1' }])
    const page = await listPage(
      { store, principal: () => principalOf(['dashboard.topic.view']) },
      'topic',
      {},
    )
    expect(page.results).toHaveLength(1)
  })

  it('lets the owner through without any code', async () => {
    const { store } = storeOf([{ id: 't1' }])
    const page = await listPage({ store, principal: () => principalOf([], ['owner']) }, 'topic', {})
    expect(page.page.total).toBe(1)
  })

  it('clamps an over-large limit and still reports correct paging (OP-6)', async () => {
    const rows = Array.from({ length: 250 }, (_, index) => ({ id: String(index) }))
    const { store, calls } = storeOf(rows)
    const page = await listPage(
      { store, principal: () => principalOf(['dashboard.topic.view']) },
      'topic',
      { page: 2, limit: 500 },
    )
    expect(calls[0]).toEqual({ resource: 'topic', page: 2, limit: MAX_PAGE_SIZE })
    expect(page.page.total).toBe(250)
  })

  it('derives the read code from the resource name', () => {
    expect(viewCodeOf('user')).toBe('dashboard.user.view')
    expect(viewCodeOf('userReport')).toBe('dashboard.userReport.view')
  })
})

describe('normalizePage', () => {
  it('defaults page and limit', () => {
    expect(normalizePage({})).toMatchObject({ page: 1, limit: DEFAULT_PAGE_SIZE })
  })

  it('falls back to page one for a nonsense page instead of refusing', () => {
    expect(normalizePage({ page: Number.NaN }).page).toBe(1)
    expect(normalizePage({ page: -3 }).page).toBe(1)
  })

  it('clamps the limit at both ends', () => {
    expect(normalizePage({ limit: 0 }).limit).toBe(1)
    expect(normalizePage({ limit: 1_000 }).limit).toBe(MAX_PAGE_SIZE)
  })

  it('passes filters and sort through untouched', () => {
    const normalized = normalizePage({ filters: { status: 2 }, sort: 'create_time' })
    expect(normalized.filters).toEqual({ status: 2 })
    expect(normalized.sort).toBe('create_time')
  })
})

describe('audit (OP-3, OP-5)', () => {
  it('appends one entry with the operator, action and target', async () => {
    const { store, audits } = storeOf()
    await audit(store, {
      operatorId: operator, opType: 'audit.pass', dataType: 'topic', dataId: 't1', description: '审核通过',
    }, 9_000)
    expect(audits).toHaveLength(1)
    expect(audits[0]).toMatchObject({
      operatorId: operator, opType: 'audit.pass', dataType: 'topic', dataId: 't1', createTime: 9_000,
    })
  })

  it('carries the request context when it is supplied', async () => {
    const { store, audits } = storeOf()
    await audit(store, {
      operatorId: operator, opType: 'forbidden', dataType: 'member', dataId: 'm1',
      ip: '10.0.0.1', userAgent: 'Mozilla', referer: '/dashboard/users',
    }, 1)
    expect(audits[0]).toMatchObject({ ip: '10.0.0.1', userAgent: 'Mozilla', referer: '/dashboard/users' })
  })

  it('omits absent context rather than storing empty strings', async () => {
    const { store, audits } = storeOf()
    await audit(store, { operatorId: operator, opType: 'x', dataType: 'y', dataId: 'z' }, 1)
    expect(audits[0] === undefined ? true : 'ip' in audits[0]).toBe(false)
  })
})

describe('runBatch', () => {
  it('reports every item, including the ones that failed', async () => {
    const results = await runBatch(['a', 'b', 'c'], async id => {
      if (id === 'b') throw new Error('不存在')
    })
    expect(results).toEqual([
      { id: 'a', ok: true },
      { id: 'b', ok: false, reason: '不存在' },
      { id: 'c', ok: true },
    ])
  })

  it('keeps going after a failure, so no item is silently skipped', async () => {
    const attempted: string[] = []
    await runBatch(['a', 'b', 'c'], async id => {
      attempted.push(id)
      if (id === 'a') throw new Error('first fails')
    })
    expect(attempted).toEqual(['a', 'b', 'c'])
  })

  it('reports whether the whole batch succeeded', async () => {
    expect(batchSucceeded([{ id: 'a', ok: true }])).toBe(true)
    expect(batchSucceeded([{ id: 'a', ok: true }, { id: 'b', ok: false }])).toBe(false)
    expect(batchSucceeded([])).toBe(true)
  })
})
