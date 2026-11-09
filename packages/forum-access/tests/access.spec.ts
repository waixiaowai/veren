/**
 * access.md's acceptance table, one case per row: a plain member is refused,
 * an admin holding the code passes, an admin without it is refused, the owner
 * passes without any binding, and an unmapped admin route is refused rather
 * than opened.
 *
 * access.md 的验收表，每行一个用例：普通成员被拒、持有该码的管理员通过、未持有该码的管理员被拒、
 * 站长无绑定也通过、未登记的管理路由被拒而不是敞开。
 */

import { describe, expect, it } from 'vitest'
import { asMemberId, ForumError } from '@veren/forum-domain'
import {
  ADMIN_ROUTE_RULES, can, canManageOwned, guard, isOwner, PERMISSION_CODES, PERMISSIONS,
  requiredCodes, validateCatalogue, visible, type Principal,
} from '../src/index.ts'

const member = asMemberId('m-plain')
const other = asMemberId('m-other')

/**
 * Build a principal with the given traits.
 * @param overrides - the traits to override.
 * @returns the principal.
 */
function principalOf(overrides: Partial<Principal> = {}): Principal {
  return {
    memberId: member,
    nickname: '普通成员',
    status: 'active',
    forbiddenUntil: 0,
    observedUntil: 0,
    roles: [],
    permissions: [],
    emailVerified: true,
    passwordSet: true,
    person: { state: 'bound', personId: 'p_member' as never, name: '普通成员' }, authorId: 'p_member' as never,
    ...overrides,
  }
}

describe('permission catalogue', () => {
  it('is sound: every code is well formed, unique and named', () => {
    expect(validateCatalogue()).toEqual([])
  })

  it('gives every code a unique sort number so the tree can order itself', () => {
    const sorts = PERMISSIONS.map(entry => entry.sortNo)
    expect(new Set(sorts).size).toBe(sorts.length)
    expect([...sorts].sort((left, right) => left - right)).toEqual(sorts)
  })

  it('covers every group permissions.md names', () => {
    const groups = new Set(PERMISSIONS.map(entry => entry.group))
    expect([...groups].sort()).toEqual(['community', 'content', 'growth', 'logs', 'system', 'workspace'])
  })
})

describe('can', () => {
  it('refuses a guest (AC-1)', () => {
    expect(can(null, 'dashboard.topic.audit')).toBe(false)
  })

  it('allows a member holding the code (AC-2)', () => {
    const admin = principalOf({ permissions: ['dashboard.topic.audit'] })
    expect(can(admin, 'dashboard.topic.audit')).toBe(true)
  })

  it('refuses a member without the code (AC-3)', () => {
    const admin = principalOf({ permissions: ['dashboard.topic.view'] })
    expect(can(admin, 'dashboard.setting.update')).toBe(false)
  })

  it('lets the owner through without any binding (AC-4)', () => {
    const owner = principalOf({ roles: ['owner'] })
    expect(isOwner(owner)).toBe(true)
    expect(can(owner, 'dashboard.setting.update')).toBe(true)
  })

  it('refuses a disabled account even when it holds the code', () => {
    const admin = principalOf({ status: 'disabled', permissions: ['dashboard.view'] })
    expect(can(admin, 'dashboard.view')).toBe(false)
  })
})

describe('canManageOwned', () => {
  it('lets an author act on their own resource when they hold the code', () => {
    const author = principalOf({ permissions: ['dashboard.topic.delete'] })
    expect(canManageOwned(author, member, 'dashboard.topic.delete')).toBe(true)
  })

  it('does not invent a capability from authorship alone', () => {
    const author = principalOf({ permissions: [] })
    expect(canManageOwned(author, member, 'dashboard.topic.delete')).toBe(false)
  })

  it('lets an admin act on someone else\'s resource', () => {
    const admin = principalOf({ permissions: ['dashboard.topic.delete'] })
    expect(canManageOwned(admin, other, 'dashboard.topic.delete')).toBe(true)
  })
})

describe('requiredCodes', () => {
  it('maps the overview to dashboard.view', () => {
    expect(requiredCodes('GET', '/api/admin/common/overview')).toEqual(['dashboard.view'])
  })

  it('prefers the specific audit rule over the resource wildcard', () => {
    expect(requiredCodes('POST', '/api/admin/topic/audit/42')).toEqual(['dashboard.topic.audit'])
  })

  it('falls back to the resource view code for a plain list', () => {
    expect(requiredCodes('POST', '/api/admin/topic/list')).toEqual(['dashboard.topic.view'])
  })

  it('requires the forever-mute code nowhere it was not granted', () => {
    expect(requiredCodes('POST', '/api/admin/user/forbidden')).toEqual(['dashboard.user.forbidden'])
  })

  it('ignores the query string when matching', () => {
    expect(requiredCodes('POST', '/api/admin/article/list?page=2')).toEqual(['dashboard.article.view'])
  })

  it('returns null for an unmapped admin route, so the guard fails closed (AC-5)', () => {
    expect(requiredCodes('POST', '/api/admin/not-a-resource/list')).toBeNull()
  })

  it('only references codes that exist in the catalogue', () => {
    for (const rule of ADMIN_ROUTE_RULES) {
      for (const code of rule.codes) expect(PERMISSION_CODES.has(code)).toBe(true)
    }
  })
})

describe('guard', () => {
  it('refuses a guest with code 1', () => {
    try {
      guard(null, 'GET', '/api/admin/common/overview')
      expect.unreachable('a guest must be refused')
    } catch (error: unknown) {
      expect((error as ForumError).code).toBe(1)
    }
  })

  it('refuses a plain member with code 2', () => {
    try {
      guard(principalOf(), 'POST', '/api/admin/topic/list')
      expect.unreachable('a plain member must be refused')
    } catch (error: unknown) {
      expect((error as ForumError).code).toBe(2)
    }
  })

  it('refuses an unmapped admin path with code 2 even for the owner', () => {
    const owner = principalOf({ roles: ['owner'] })
    expect(() => guard(owner, 'POST', '/api/admin/unknown/thing')).toThrow(ForumError)
  })

  it('lets the owner through any mapped route', () => {
    const owner = principalOf({ roles: ['owner'] })
    expect(() => guard(owner, 'POST', '/api/admin/sys-config/save')).not.toThrow()
  })

  it('lets a member with the code through', () => {
    const admin = principalOf({ permissions: ['dashboard.userReport.audit'] })
    expect(() => guard(admin, 'POST', '/api/admin/user-report/audit')).not.toThrow()
  })
})

describe('visible', () => {
  it('answers exactly like can, so a page never offers what the API refuses', () => {
    const admin = principalOf({ permissions: ['dashboard.topic.view'] })
    for (const code of PERMISSION_CODES) {
      expect(visible(admin, code)).toBe(can(admin, code))
    }
  })
})
