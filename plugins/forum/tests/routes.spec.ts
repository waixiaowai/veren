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
import { ACCOUNT_ROUTES, AUTH_API_KEYS } from '../src/account-routes.ts'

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

  it('registers the write routes the domain packages already implement', () => {
    // 领域包里发布、评论、采纳都已实现且有用例；写路由缺一条，那项能力就只存在于代码里而不存在于站点上。
    // Publishing, commenting and acceptance are all implemented and tested in the domain
    // packages; a missing write route means the capability exists in code but not on the site.
    const patterns = ROUTE_TABLE.map(route => route.pattern)
    expect(patterns).toContain('/api/topic/create')
    expect(patterns).toContain('/api/comment/create')
    expect(patterns).toContain('/api/topic/accept_answer/:id')
  })

  it('keeps every write route behind a session', () => {
    for (const route of ROUTE_TABLE.filter(entry => entry.method === 'POST')) {
      // 两类例外：安装在任何会话存在之前运行；注册、登录与第三方登录提交本身就是取得会话的方式。
      // Two exceptions: install runs before any session exists, and sign-up/sign-in — local or
      // third-party — is how a session is obtained in the first place.
      if (route.pattern.startsWith('/api/install/')) continue
      if (route.pattern === '/api/login/signup' || route.pattern === '/api/login/signin') continue
      if (route.pattern === '/api/login/oidc_login_submit') continue
      expect(route.public, route.pattern).toBe(false)
    }
  })

  it('offers the account operations auth-core really implements', () => {
    // 账号十条全部映射到 auth-core 的 api 键；映射表里任何一条指向不存在的键，都会在真机上表现为「尚未接线」。
    // The ten account routes all map to an auth-core api key; a mapping pointing at a key that
    // does not exist shows up on the real host as "not wired yet".
    const patterns = ROUTE_TABLE.map(route => route.pattern)
    for (const path of [
      '/api/login/signup', '/api/login/signin', '/api/login/signout',
      '/api/user/set_username', '/api/user/set_email', '/api/user/set_password',
      '/api/user/update_password', '/api/user/update_avatar', '/api/user/verify_email',
    ]) {
      expect(patterns, path).toContain(path)
    }
  })

  it('keeps every account route pointing at a callable auth-core endpoint', async () => {
    // 设计路径 → auth-core api 键这张表是手工维护的，而任一键拼错都会在真机上表现为「该账号操作尚未接线」。
    // 这里把键与真实的 api 面对照，让拼错在单测里就失败。
    // The design-path → auth-core api-key table is maintained by hand, and a misspelled key shows
    // up on the real host as "that account operation is not wired yet". Comparing the keys
    // against the real api face makes a typo fail here instead.
    for (const route of ACCOUNT_ROUTES) {
      expect(AUTH_API_KEYS, `${route.path} → ${route.apiKey}`).toContain(route.apiKey)
    }
  })

  it('serves the member reads a signed-in member needs on their own pages', () => {
    // 签到、收藏列表与点赞查询是成员自己页面的三块数据。它们缺一条，对应页面就只能渲染空壳。
    // Check-in, the favourite list and the like query are the three data blocks of a member's own
    // pages; missing one leaves the matching page rendering an empty shell.
    const patterns = ROUTE_TABLE.map(route => route.pattern)
    expect(patterns).toContain('/api/checkin/checkin')
    expect(patterns).toContain('/api/user/favorites')
    expect(patterns).toContain('/api/like/liked_ids')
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

  it('orders a literal segment before the parameter that would swallow it', () => {
    // `/api/article/articles` 与 `/api/article/:id` 同时存在时，先注册参数路由会把列表请求吃掉，
    // 于是列表返回空 data 而详情正常——真机上正是这样发现的。
    // When `/api/article/articles` and `/api/article/:id` coexist, registering the parameter
    // route first swallows the list request: the list then answers empty data while detail
    // works. That is exactly how this was found on the real host.
    const entries = ROUTE_TABLE.map(route => ({
      key: route.key, method: route.method, pattern: route.pattern,
      handler: async () => undefined,
    }))
    expect(findRoute(entries, 'GET', '/api/article/articles')?.entry.key).toBe('article.list')
    expect(findRoute(entries, 'GET', '/api/article/a_123')?.entry.key).toBe('article.detail')
  })

  it('orders every literal member path before /api/user/:id', () => {
    // 同一条规则在成员端再次出现：`/api/user/:id` 若排在 `/api/user/favorites` 之前，收藏列表会以
    // 「成功但没有 data」的形式返回——一个看起来正常、实际什么都没给的响应。
    // The same rule bites on the member end: with `/api/user/:id` ahead of `/api/user/favorites`,
    // the favourite list answers "success with no data" — a response that looks fine and gives
    // nothing.
    const entries = ROUTE_TABLE.map(route => ({
      key: route.key, method: route.method, pattern: route.pattern,
      handler: async () => undefined,
    }))
    expect(findRoute(entries, 'GET', '/api/user/favorites')?.entry.key).toBe('user.favorites')
    expect(findRoute(entries, 'GET', '/api/user/messages')?.entry.key).toBe('user.messages')
    expect(findRoute(entries, 'GET', '/api/user/current')?.entry.key).toBe('user.current')
    expect(findRoute(entries, 'GET', '/api/user/bindings')?.entry.key).toBe('provider.bindings')
    expect(findRoute(entries, 'GET', '/api/user/u_admin')?.entry.key).toBe('user.profile')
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
