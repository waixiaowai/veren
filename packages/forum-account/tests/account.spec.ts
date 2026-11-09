/**
 * account.md's acceptance table, now read against auth-core: identity comes from
 * a resolved auth-core user, and this module's own responsibility is the mapping
 * plus the write-eligibility codes.
 *
 * account.md 的验收表，如今对着 auth-core 读：身份来自已解析的 auth-core 用户，而本模块自己的职责
 * 是映射加上写入资格的各个码。
 */

import { describe, expect, it } from 'vitest'
import type { Principal } from '@veren/forum-access'
import {
  asMemberId, DEFAULT_CONFIG, ForumError, type ConfigService, type MemberRecord,
} from './support.ts'
import {
  assertWritable, ensureProfile, memberIdOf, principalFor, resolvePrincipal, safeRedirect,
  updateProfile, type AccountDeps, type AuthUser,
} from '../src/index.ts'
import { goodHeaders, harness } from './harness.ts'

/**
 * A configuration service double over the site defaults.
 * @param patch - a configuration patch to apply on top.
 * @returns the service double.
 */
function configOf(patch: Partial<typeof DEFAULT_CONFIG> = {}): ConfigService {
  const snapshot = { ...DEFAULT_CONFIG, ...patch }
  return { snapshot: async () => snapshot } as unknown as ConfigService
}

/**
 * Build the dependency bundle over the harness.
 * @param now - the clock.
 * @param roles - the codes the role seam grants.
 * @returns the dependencies plus the harness maps.
 */
function depsOf(now: () => number, roles: readonly string[] = [], permissions: readonly string[] = []) {
  const box = harness(now)
  box.deps.roles = { grants: async () => ({ roles, permissions }) }
  return box
}

describe('memberIdOf', () => {
  it('derives a branded member id from the auth-core user id', () => {
    expect(memberIdOf('usr_123')).toBe('u_usr_123')
  })

  it('is stable, so the same user always maps to the same profile', () => {
    expect(memberIdOf('abc')).toBe(memberIdOf('abc'))
  })
})

describe('ensureProfile', () => {
  it('creates a profile with zero counters for a fresh auth-core user', async () => {
    const { deps, profiles } = depsOf(() => 1_000)
    const profile = await ensureProfile(deps, {
      id: 'usr_1', name: 'alice', email: 'alice@example.com', emailVerified: false,
    }, 'Alice')
    expect(profile.id).toBe('u_usr_1')
    expect(profile.nickname).toBe('Alice')
    expect(profile.score).toBe(0)
    expect(profile.level).toBe(1)
    expect(profile.emailVerified).toBe(false)
    expect(profiles.size).toBe(1)
  })

  it('returns the existing profile unchanged, so a repeated callback cannot reset counters', async () => {
    const { deps, profiles } = depsOf(() => 1_000)
    const first = await ensureProfile(deps, { id: 'usr_1', name: 'a', email: 'a@e.com', emailVerified: true }, 'A')
    profiles.set(first.id, { ...first, score: 120, topicCount: 7 })
    const again = await ensureProfile(deps, { id: 'usr_1', name: 'a', email: 'a@e.com', emailVerified: true }, 'A')
    expect(again.score).toBe(120)
    expect(again.topicCount).toBe(7)
    expect(profiles.size).toBe(1)
  })

  it('carries the auth-core profile image across as the avatar', async () => {
    const { deps } = depsOf(() => 1_000)
    const profile = await ensureProfile(deps, {
      id: 'usr_2', name: 'b', email: 'b@e.com', emailVerified: true, image: 'https://cdn/x.png',
    }, 'B')
    expect(profile.avatar).toBe('https://cdn/x.png')
  })

  it('leaves the avatar absent when auth-core has no image', async () => {
    const { deps } = depsOf(() => 1_000)
    const profile = await ensureProfile(deps, {
      id: 'usr_3', name: 'c', email: 'c@e.com', emailVerified: true, image: null,
    }, 'C')
    expect(profile.avatar).toBeUndefined()
  })
})

describe('principalFor', () => {
  it('joins the auth-core user with the profile and the role grants', async () => {
    const { deps } = depsOf(() => 1_000, ['auditor'], ['dashboard.topic.audit'])
    const principal = await principalFor(deps, {
      id: 'usr_1', name: 'alice', email: 'a@e.com', emailVerified: true,
    }, 0, goodHeaders())
    expect(principal.memberId).toBe('u_usr_1')
    expect(principal.roles).toEqual(['auditor'])
    expect(principal.permissions).toEqual(['dashboard.topic.audit'])
    expect(principal.emailVerified).toBe(true)
    expect(principal.status).toBe('active')
  })

  it('derives the observation window from the profile creation time', async () => {
    let now = 1_000
    const { deps } = depsOf(() => now)
    const fresh = await principalFor(deps, { id: 'u', name: 'n', email: 'e@x', emailVerified: false }, 60, goodHeaders())
    expect(fresh.observedUntil).toBe(61_000)
    now = 61_000
    const settled = await principalFor(deps, { id: 'u', name: 'n', email: 'e@x', emailVerified: false }, 60, goodHeaders())
    expect(settled.observedUntil).toBe(0)
  })

  it('reports passwordSet from the existence of the auth-core user, not from a forum field', async () => {
    const { deps } = depsOf(() => 1_000)
    const principal = await principalFor(deps, { id: 'u', name: 'n', email: 'e@x', emailVerified: false }, 0, goodHeaders())
    expect(principal.passwordSet).toBe(true)
  })
})

describe('resolvePrincipal', () => {
  it('returns null when auth-core resolves no user', async () => {
    const { deps } = depsOf(() => 1_000)
    deps.auth.userOf = async () => null
    expect(await resolvePrincipal(deps, configOf(), goodHeaders())).toBeNull()
  })

  it('returns the principal when auth-core resolves a user', async () => {
    const { deps } = depsOf(() => 1_000)
    deps.auth.userOf = async () => ({ id: 'usr_9', name: 'z', email: 'z@e.com', emailVerified: true })
    const principal = await resolvePrincipal(deps, configOf(), goodHeaders())
    expect(principal?.memberId).toBe('u_usr_9')
  })

  it('reads the observation window from configuration', async () => {
    const { deps } = depsOf(() => 1_000)
    deps.auth.userOf = async () => ({ id: 'usr_9', name: 'z', email: 'z@e.com', emailVerified: true })
    const principal = await resolvePrincipal(deps, configOf({
      publish: { ...DEFAULT_CONFIG.publish, observeSeconds: 60 },
    }), goodHeaders())
    expect(principal?.observedUntil).toBe(61_000)
  })
})

describe('updateProfile', () => {
  const user: AuthUser = { id: 'usr_1', name: 'a', email: 'a@e.com', emailVerified: true }

  it('applies a valid patch and keeps the fields it does not mention', async () => {
    const { deps } = depsOf(() => 1_000)
    const profile = await ensureProfile(deps, user, 'Alice')
    const updated = await updateProfile(deps, profile.id, { description: 'hello' })
    expect(updated.description).toBe('hello')
    expect(updated.nickname).toBe('Alice')
  })

  it('refuses an illegal nickname before writing anything', async () => {
    const { deps, profiles } = depsOf(() => 1_000)
    const profile = await ensureProfile(deps, user, 'Alice')
    await expect(updateProfile(deps, profile.id, { nickname: 'x' }))
      .rejects.toMatchObject({ details: { field: 'nickname' } })
    expect(profiles.get(profile.id)?.nickname).toBe('Alice')
  })

  it('refuses a non-https external home page', async () => {
    const { deps } = depsOf(() => 1_000)
    const profile = await ensureProfile(deps, user, 'Alice')
    await expect(updateProfile(deps, profile.id, { homePage: 'http://insecure.example' }))
      .rejects.toMatchObject({ details: { field: 'homePage' } })
  })
})

describe('assertWritable', () => {
  const now = 10_000
  const base: Principal = {
    memberId: asMemberId('m1'), nickname: 'x', status: 'active', forbiddenUntil: 0,
    observedUntil: 0, roles: [], permissions: [], emailVerified: true, passwordSet: true,
    person: { state: 'bound', personId: 'p_m1' as never, name: 'x' }, authorId: 'p_m1' as never,
  }

  it('refuses a guest with 1', () => {
    expect(() => assertWritable(null, now)).toThrow(expect.objectContaining({ code: 1 }))
  })

  it('refuses a disabled member with 1002', () => {
    expect(() => assertWritable({ ...base, status: 'disabled' }, now)).toThrow(expect.objectContaining({ code: 1002 }))
  })

  it('refuses a muted member with 1001 (AC-4)', () => {
    expect(() => assertWritable({ ...base, forbiddenUntil: now + 1 }, now)).toThrow(expect.objectContaining({ code: 1001 }))
  })

  it('refuses a member still inside the observation window with 1003', () => {
    expect(() => assertWritable({ ...base, observedUntil: now + 1 }, now)).toThrow(expect.objectContaining({ code: 1003 }))
  })

  it('lets an eligible member through', () => {
    expect(() => assertWritable(base, now)).not.toThrow()
  })

  it('checks the mute before the observation window, so the more specific reason wins', () => {
    try {
      assertWritable({ ...base, forbiddenUntil: now + 1, observedUntil: now + 1 }, now)
      expect.unreachable('a muted member must be refused')
    } catch (error: unknown) {
      expect((error as ForumError).code).toBe(1001)
    }
  })
})

describe('safeRedirect', () => {
  it('keeps in-site paths and rejects everything else', () => {
    expect(safeRedirect('/topics')).toBe('/topics')
    expect(safeRedirect('https://evil.example')).toBe('/')
    expect(safeRedirect('//evil.example')).toBe('/')
    expect(safeRedirect(undefined)).toBe('/')
  })
})

describe('profile defaults', () => {
  it('starts a fresh member with role snapshots empty rather than undefined', async () => {
    const deps: AccountDeps = harness(() => 1_000).deps
    const profile: MemberRecord = await ensureProfile(deps, {
      id: 'usr_x', name: 'x', email: 'x@e.com', emailVerified: false,
    }, 'X')
    expect(profile.roles).toEqual([])
    expect(profile.forbiddenUntil).toBe(0)
  })
})
