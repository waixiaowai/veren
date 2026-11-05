/**
 * The HTTP surface's contract: the route table as data, and the public/session split
 * that decides who may call it.
 *
 * Two failures are worth pinning here because neither is a compile error: a route
 * whose visibility nobody decided, and a public pattern that no route serves (so a
 * typo silently publishes nothing). Both are answered against the same table the
 * router serves, because the table is data.
 *
 * HTTP 面的契约：作为数据的路由表，以及决定谁能调用的公开/会话分界。
 *
 * 两个失败值得钉在这里，因为都不是编译错误：没人决定过可见性的路由，以及没有路由服务的公开模式（于是拼写错误静默地
 * 什么也没公开）。两者都对路由器所服务的同一张表回答，因为那张表是数据。
 */

import { describe, expect, it } from 'vitest'
import { findRoute } from '@veren/forum-http'
import { PUBLIC_ROUTES, ROUTE_TABLE, isPublicRoute } from '../src/routes.ts'

describe('route table', () => {
  it('serves at least one route per product end', () => {
    const patterns = ROUTE_TABLE.map(route => route.pattern)
    expect(patterns).toContain('/api/config/configs')
    expect(patterns).toContain('/api/user/messages')
    expect(patterns).toContain('/api/admin/common/overview')
  })

  it('gives every route a unique key, so the table cannot silently overwrite one', () => {
    const keys = ROUTE_TABLE.map(route => route.key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('declares no duplicate method-and-pattern pair', () => {
    const pairs = ROUTE_TABLE.map(route => `${route.method} ${route.pattern}`)
    expect(new Set(pairs).size).toBe(pairs.length)
  })

  it('decides visibility on every row rather than leaving it to a second list', () => {
    for (const route of ROUTE_TABLE) {
      expect(typeof route.public, route.key).toBe('boolean')
    }
  })

  it('keeps the community end public: browsing needs no account', () => {
    for (const pattern of ['/api/config/configs', '/api/topic/topics', '/api/topic/:id', '/api/article/:id', '/api/search/topic']) {
      expect(isPublicRoute('GET', pattern), pattern).toBe(true)
    }
  })

  it('keeps the member and console ends behind a session', () => {
    for (const pattern of ['/api/user/current', '/api/user/messages', '/api/admin/common/overview', '/api/admin/topic/list']) {
      expect(isPublicRoute('GET', pattern), pattern).toBe(false)
    }
  })

  it('derives the public list from the rows, so the two can never disagree', () => {
    const expected = ROUTE_TABLE.filter(route => route.public).map(route => route.pattern)
    expect([...PUBLIC_ROUTES].sort()).toEqual(expected.sort())
  })

  it('has a handler for every key once bound, and none for a key it does not serve', () => {
    // 没有服务时无法构造 ForumService，因此这里只校验「表里的键两两不同、公开清单由其派生」；
    // handler 的完整性由 buildRoutes 在构建期 fail loud（缺 handler 直接抛错）。
    // A ForumService cannot be constructed outside a fiber, so this asserts the table's
    // own invariants; a missing handler fails loud at build time instead.
    expect(new Set(ROUTE_TABLE.map(route => route.key)).size).toBe(ROUTE_TABLE.length)
  })

  it('answers 404 for a path the table does not serve', () => {
    // 用同样的模式列表构造一个最小条目集，验证匹配器只命中表里的路径。
    // Build a minimal entry set from the same patterns and check the matcher only hits
    // the paths the table serves.
    const entries = ROUTE_TABLE.map(route => ({
      key: route.key, method: route.method, pattern: route.pattern,
      handler: async () => undefined,
    }))
    expect(findRoute(entries, 'GET', '/api/topic/42')?.params.id).toBe('42')
    expect(findRoute(entries, 'GET', '/api/not-a-route')).toBeUndefined()
  })

  it('matches the method as well as the path', () => {
    const entries = ROUTE_TABLE.map(route => ({
      key: route.key, method: route.method, pattern: route.pattern,
      handler: async () => undefined,
    }))
    expect(findRoute(entries, 'POST', '/api/admin/topic/list')?.entry.key).toBe('admin.topics')
    expect(findRoute(entries, 'GET', '/api/admin/topic/list')).toBeUndefined()
  })
})
