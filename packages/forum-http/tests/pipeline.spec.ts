/**
 * The pipeline's contract: the gate wins, identity beats permission, and three
 * kinds of refusal travel three different ways.
 *
 * architecture.md §4.1 fixes the order; SYS-01/SYS-02 and the console's error
 * rendering fix the transports. These tests pin both, because a reordered pipeline
 * still "works" — it just leaks a permission answer to a guest or an install hint to
 * a stranger.
 *
 * 流水线的契约：闸门先于一切、身份先于权限，三种拒绝走三种不同的路。
 *
 * architecture.md §4.1 固定顺序；SYS-01/SYS-02 与运营台的错误渲染固定传输方式。这些用例钉住两者，因为调换过的
 * 流水线仍然「能跑」——它只是把权限答案泄露给访客，或把安装提示泄露给陌生人。
 */

import { describe, expect, it } from 'vitest'
import { asMemberId, ForumError } from './support.ts'
import {
  cursorPage, envelopeOf, fail, findRoute, matchPath, offsetPage, ok, runPipeline,
  type HttpRequest, type PipelineDeps, type Principal, type RouteEntry,
} from '../src/index.ts'

const member = asMemberId('m1')

/**
 * Build a principal.
 * @param permissions - the codes it holds.
 * @returns the principal.
 */
function principalOf(permissions: readonly string[] = []): Principal {
  return {
    memberId: member, nickname: 'm', status: 'active', forbiddenUntil: 0, observedUntil: 0,
    roles: [], permissions, emailVerified: true, passwordSet: true,
    person: { state: 'bound', personId: 'p_member' as never, name: 'm' }, authorId: 'p_member' as never,
  }
}

/**
 * Build a request.
 * @param overrides - fields to override.
 * @returns the request.
 */
function requestOf(overrides: Partial<HttpRequest> = {}): HttpRequest {
  return {
    method: 'GET', path: '/api/topic/topics', query: {}, body: undefined,
    headers: new Headers(), ip: '10.0.0.1', ...overrides,
  }
}

/**
 * Build the pipeline dependencies.
 * @param options - the install state, principal and which paths are public.
 * @returns the dependencies.
 */
function depsOf(options: {
  installed?: boolean
  principal?: Principal | null
  publicPaths?: readonly string[]
} = {}): PipelineDeps {
  const publics = options.publicPaths ?? ['/api/topic/topics']
  return {
    installed: async () => options.installed ?? true,
    principal: async () => options.principal ?? null,
    isPublic: (_method, pattern) => publics.includes(pattern),
  }
}

describe('install gate (SYS-02)', () => {
  const routes: readonly RouteEntry[] = [
    { key: 'list', method: 'GET', pattern: '/api/topic/topics', handler: async () => ['t1'] },
  ]

  it('answers 428 for a business route before installation', async () => {
    const response = await runPipeline(depsOf({ installed: false }), routes, requestOf())
    expect(response.status).toBe(428)
    expect(response.body).toMatchObject({ success: false, errorCode: -1, message: '站点尚未安装' })
  })

  it('runs the handler once installed', async () => {
    const response = await runPipeline(depsOf({ installed: true }), routes, requestOf())
    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({ success: true, data: ['t1'], errorCode: 0 })
  })
})

describe('routing', () => {
  const routes: readonly RouteEntry[] = [
    { key: 'detail', method: 'GET', pattern: '/api/topic/:id', handler: async () => ({ id: 'x' }) },
    { key: 'create', method: 'POST', pattern: '/api/topic/create', handler: async () => null },
  ]

  it('extracts path parameters', () => {
    expect(matchPath('/api/topic/:id', '/api/topic/42')).toEqual({ id: '42' })
  })

  it('refuses a segment count mismatch', () => {
    expect(matchPath('/api/topic/:id', '/api/topic/42/extra')).toBeUndefined()
  })

  it('refuses an empty parameter', () => {
    expect(matchPath('/api/topic/:id', '/api/topic/')).toBeUndefined()
  })

  it('decodes an encoded parameter', () => {
    expect(matchPath('/api/topic/:id', '/api/topic/a%20b')).toEqual({ id: 'a b' })
  })

  it('matches the method as well as the path', () => {
    expect(findRoute(routes, 'POST', '/api/topic/create')?.entry.key).toBe('create')
    // GET /api/topic/create 命中详情路由（:id = "create"），而不是创建路由——这正是方法参与匹配的意义。
    expect(findRoute(routes, 'GET', '/api/topic/create')?.entry.key).toBe('detail')
  })

  it('answers 404 for an unknown path', async () => {
    const response = await runPipeline(depsOf(), routes, requestOf({ path: '/api/nope' }))
    expect(response.status).toBe(404)
  })
})

describe('identity before permission (SYS-04)', () => {
  const routes: readonly RouteEntry[] = [
    { key: 'admin', method: 'POST', pattern: '/api/admin/topic/audit', handler: async () => null },
  ]

  it('answers 401 for a private route without a session', async () => {
    const response = await runPipeline(depsOf({ publicPaths: [] }), routes, requestOf({
      method: 'POST', path: '/api/admin/topic/audit',
    }))
    expect(response.status).toBe(401)
    expect(response.body.errorCode).toBe(1)
  })

  it('answers 200 with code 2 for a session that lacks the permission', async () => {
    const response = await runPipeline(depsOf({ principal: principalOf(), publicPaths: [] }), routes, requestOf({
      method: 'POST', path: '/api/admin/topic/audit',
    }))
    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({ success: false, errorCode: 2 })
  })

  it('runs the handler for a session that holds the permission', async () => {
    const response = await runPipeline(
      depsOf({ principal: principalOf(['dashboard.topic.audit']), publicPaths: [] }),
      routes,
      requestOf({ method: 'POST', path: '/api/admin/topic/audit' }),
    )
    expect(response.body.success).toBe(true)
  })

  it('does not require a session on a public route', async () => {
    const response = await runPipeline(depsOf({ principal: null }), routes.length > 0
      ? [{ key: 'public', method: 'GET', pattern: '/api/topic/topics', handler: async () => 'ok' }]
      : routes, requestOf())
    expect(response.body.success).toBe(true)
  })
})

describe('handler failures', () => {
  /**
   * Build a route whose handler throws the supplied value.
   * @param error - the value to throw.
   * @returns the route.
   */
  function throwing(error: unknown): readonly RouteEntry[] {
    return [{ key: 'x', method: 'GET', pattern: '/api/topic/topics', handler: async () => { throw error } }]
  }

  it('reports a structured refusal with its own code and message', async () => {
    const response = await runPipeline(depsOf(), throwing(new ForumError('forbidden', '你已被禁言')), requestOf())
    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({ success: false, errorCode: 1001, message: '你已被禁言' })
  })

  it('never leaks an unexpected error to the client', async () => {
    const response = await runPipeline(depsOf(), throwing(new Error('database password is hunter2')), requestOf())
    expect(response.body).toMatchObject({ success: false, errorCode: -1 })
    expect(JSON.stringify(response.body)).not.toContain('hunter2')
  })

  it('wraps a successful handler in the envelope', async () => {
    const routes: readonly RouteEntry[] = [
      { key: 'x', method: 'GET', pattern: '/api/topic/topics', handler: async () => ({ total: 3 }) },
    ]
    const response = await runPipeline(depsOf(), routes, requestOf())
    expect(response.body).toEqual({ success: true, data: { total: 3 }, message: '', errorCode: 0 })
  })
})

describe('envelope helpers', () => {
  it('builds a success envelope with the ok code', () => {
    expect(ok(['a'])).toEqual({ success: true, data: ['a'], message: '', errorCode: 0 })
  })

  it('carries the refusal code and message', () => {
    const body = fail({ code: 1004, message: '请先验证邮箱' })
    expect(body).toEqual({ success: false, data: null, message: '请先验证邮箱', errorCode: 1004 })
  })

  it('marks a known refusal as known and an unknown throw as not', () => {
    expect(envelopeOf(new ForumError('captcha', '验证码错误')).known).toBe(true)
    expect(envelopeOf(new TypeError('boom')).known).toBe(false)
  })

  it('builds a cursor page whose hasMore follows the cursor', () => {
    expect(cursorPage(['a'], 'next')).toEqual({ results: ['a'], cursor: 'next', hasMore: true })
    expect(cursorPage(['a'], '')).toEqual({ results: ['a'], cursor: '', hasMore: false })
  })

  it('builds an offset page with its totals', () => {
    expect(offsetPage(['a'], 2, 20, 45)).toEqual({
      results: ['a'], page: { page: 2, limit: 20, total: 45 },
    })
  })
})
