/**
 * A shared in-memory harness for the account tests: a profile store and a fake
 * auth-core gateway, so a failing assertion is always about the rule under test.
 *
 * The auth-core side is deliberately a closure the tests can swap: the whole
 * point of the split is that this module treats auth-core as a seam, so the test
 * proves it by replacing the seam.
 *
 * 账号测试共用的内存夹具：成员资料存储与假的 auth-core 网关，因此失败的断言永远只关于被测试的规则。
 *
 * auth-core 一侧刻意是测试可以替换的闭包：这次拆分的要点正是本模块把 auth-core 当作接缝，因此测试
 * 通过替换接缝来证明它。
 */

import { asMemberId, type MemberRecord } from '@veren/forum-domain'
import type { AccountDeps, AuthGateway, AuthUser, MemberProfileStore } from '../src/index.ts'

/**
 * Build the dependency bundle over plain maps.
 * @param now - the clock the module reads.
 * @returns the dependencies plus the profile map and the swappable auth seam.
 */
export function harness(now: () => number): {
  readonly deps: AccountDeps
  readonly profiles: Map<string, MemberRecord>
  readonly auth: AuthGateway
} {
  const profiles = new Map<string, MemberRecord>()

  const store: MemberProfileStore = {
    find: async memberId => profiles.get(memberId),
    findByNickname: async nickname =>
      [...profiles.values()].find(profile => profile.nickname === nickname),
    insert: async profile => { profiles.set(profile.id, profile); return profile },
    update: async (memberId, patch) => {
      const current = profiles.get(memberId)
      if (current === undefined) throw new Error('profile missing')
      const next = { ...current, ...patch }
      profiles.set(memberId, next)
      return next
    },
  }

  const auth: AuthGateway = {
    userOf: async () => null,
  }

  const deps: AccountDeps = {
    auth,
    profiles: store,
    roles: { grants: async () => ({ roles: [], permissions: [] }) },
    persons: { personOf: async () => ({ state: 'bound', personId: 'p_harness' as never, name: 'harness' }) },
    now,
  }
  return { deps, profiles, auth }
}

/** A user auth-core would resolve for a signed-in request. auth-core 为已登录请求解析出的用户。 */
export const signedInUser: AuthUser = {
  id: 'usr_1', name: 'alice', email: 'alice@example.com', emailVerified: true,
}

/**
 * Build headers carrying a session cookie, for the code paths that pass them
 * straight to the auth seam.
 * @returns empty headers; the fake gateway ignores them.
 */
export function goodHeaders(): Headers {
  return new Headers({ cookie: 'auth.session_token=fake' })
}

/** A branded member id for assertions that need one. 需要时用于断言的品牌化成员编号。 */
export const someMemberId = asMemberId('u_usr_1')
