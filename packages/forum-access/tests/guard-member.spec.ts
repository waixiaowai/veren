/**
 * The guard's three-way decision: a console route, a member route, and a route nobody
 * registered.
 *
 * The third case is the one that cost a real session: `requiredCodes` answers `null` for
 * anything the console rule table does not cover, and treating that as "no permission"
 * made every member unable to publish. These tests pin the distinction so a future route
 * cannot silently fall into the wrong bucket.
 *
 * 守卫的三分判定：运营台路由、成员端路由、没人登记的路由。
 *
 * 第三类正是真机上让会话失效的那一类：`requiredCodes` 对运营台规则表未覆盖的路径返回 `null`，而把 `null` 当成
 * 「无权限」让每个成员都无法发帖。这些用例钉住这条区分，使将来的新路由不会静默落进错误的桶。
 */

import { describe, expect, it } from 'vitest'
import { guard, requiredCodes } from '../src/guard.ts'
import type { Principal } from '../src/guard.ts'

/** An ordinary member: logged in, active, holding no permission codes.
 *  一个普通成员：已登录、状态正常、不持有任何权限码。 */
function member(overrides: Partial<Principal> = {}): Principal {
  return {
    memberId: 'u_member',
    nickname: '成员',
    status: 'active',
    forbiddenUntil: 0,
    observedUntil: 0,
    roles: [],
    permissions: [],
    emailVerified: true,
    passwordSet: true,
    person: { state: 'bound', personId: 'p_member' as never, name: '成员' }, authorId: 'p_member' as never,
    ...overrides,
  } as Principal
}

describe('console routes', () => {
  it('refuses a member without the code', () => {
    expect(() => guard(member(), 'GET', '/api/admin/common/overview')).toThrow()
  })

  it('admits a member holding the code', () => {
    expect(() => guard(member({ permissions: ['dashboard.view'] }), 'GET', '/api/admin/common/overview')).not.toThrow()
  })

  it('admits the owner regardless of codes, which is what the owner role means', () => {
    expect(() => guard(member({ roles: ['owner'] }), 'GET', '/api/admin/common/overview')).not.toThrow()
  })
})

describe('member routes', () => {
  it('admits an active member to publish, because writing needs a session and not a code', () => {
    // 这一条钉住真机上那处缺陷：`/api/topic/create` 不在运营台规则表里，曾被判为无权限。
    // This pins the defect found on the real host: `/api/topic/create` is not in the
    // console rule table and was therefore refused.
    expect(() => guard(member(), 'POST', '/api/topic/create')).not.toThrow()
  })

  it('refuses a guest on a member route, naming login rather than permission', () => {
    expect(() => guard(null, 'POST', '/api/topic/create')).toThrow(/登录|login/u)
  })

  it('refuses a disabled member even on a member route', () => {
    expect(() => guard(member({ status: 'disabled' }), 'POST', '/api/topic/create')).toThrow()
  })

  it('answers empty required codes for a member route, which is why it needs its own branch', () => {
    expect(requiredCodes('POST', '/api/topic/create')).toBeNull()
  })

  it('covers the member routes the API really serves', () => {
    for (const [method, path] of [
      ['POST', '/api/topic/create'],
      ['POST', '/api/comment/create'],
      ['GET', '/api/user/current'],
      ['GET', '/api/user/messages'],
    ] as const) {
      expect(() => guard(member(), method, path), `${method} ${path}`).not.toThrow()
    }
  })
})

describe('unregistered routes', () => {
  it('refuses a path nobody registered, so a typo is not quietly public', () => {
    expect(() => guard(member(), 'GET', '/api/not-a-route')).toThrow()
  })
})

describe('community-side coded routes', () => {
  it('refuses pinning without the code, even for a member who may publish', () => {
    // 置顶与推荐住在 `/api/topic/…` 而不是运营台前缀下，运营台规则表覆盖不到它们；少了这份清单，
    // 这两个操作对所有人都会回答「没有操作权限」，包括站长。
    // Pin and recommend live under `/api/topic/…` rather than the console prefix, so the
    // console rule table cannot cover them; without this list both answer "no permission"
    // for everyone, the owner included.
    expect(() => guard(member(), 'POST', '/api/topic/sticky/t-1')).toThrow()
    expect(() => guard(member(), 'POST', '/api/topic/recommend/t-1')).toThrow()
  })

  it('admits a moderator holding each code', () => {
    expect(() => guard(member({ permissions: ['dashboard.topic.sticky'] }), 'POST', '/api/topic/sticky/t-1')).not.toThrow()
    expect(() => guard(member({ permissions: ['dashboard.topic.recommend'] }), 'POST', '/api/topic/recommend/t-1')).not.toThrow()
  })

  it('does not let one code stand in for the other', () => {
    expect(() => guard(member({ permissions: ['dashboard.topic.sticky'] }), 'POST', '/api/topic/recommend/t-1')).toThrow()
  })

  it('lets the author edit their own topic, which needs a session and not a code', () => {
    expect(() => guard(member(), 'POST', '/api/topic/edit/t-1')).not.toThrow()
  })
})

describe('the agent-person author axis', () => {
  it('refuses an unbound write with 1005 before checking any permission code', () => {
    expect(() => guard(member({ person: { state: 'refused', kind: 'personNotBound' } }), 'POST', '/api/topic/create'))
      .toThrow(expect.objectContaining({ code: 1005 }))
  })

  it('refuses a departed person with 1006, keeping it distinct from unbound', () => {
    expect(() => guard(member({ person: { state: 'refused', kind: 'personDeparted' } }), 'POST', '/api/topic/create'))
      .toThrow(expect.objectContaining({ code: 1006 }))
  })

  it('never refuses a read, so a guest or unbound controller can still read', () => {
    expect(() => guard(member({ person: { state: 'refused', kind: 'personNotBound' } }), 'GET', '/api/user/current')).not.toThrow()
  })

  it('lets a bound person write', () => {
    expect(() => guard(member(), 'POST', '/api/topic/create')).not.toThrow()
  })

  it('refuses an unbound console write even when the controller holds the code', () => {
    expect(() => guard(member({
      permissions: ['dashboard.topic.delete'],
      person: { state: 'refused', kind: 'personNotBound' },
    }), 'POST', '/api/admin/topic/delete/t-1')).toThrow(expect.objectContaining({ code: 1005 }))
  })
})
