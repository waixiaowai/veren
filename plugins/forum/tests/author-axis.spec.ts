/**
 * The author-axis contract: a write stores the person id, never the controller id.
 *
 * These cases pin AC-1 and AC-5. They do not need a database: every write site
 * reads `Principal.authorId`, and `principalFor` derives that field from the
 * binding. A regression that lets `u_<authUserId>` leak into `author_id` shows
 * up here, before a real host ever opens a SQLite file.
 *
 * 作者轴契约：写入存人 id，绝不存控制者 id。这些用例钉住 AC-1 与 AC-5，且不需要数据库：每个写点都读
 * `Principal.authorId`，而该字段由 `principalFor` 从绑定派生。一旦 `u_<authUserId>` 漏进 `author_id`，会在这里先暴露，
 * 不必等真机打开 SQLite 文件。
 */

import { describe, expect, it } from 'vitest'
import { asMemberId, asPersonId, type MemberRecord } from '@veren/forum-domain'
import type { Principal } from '@veren/forum-access'
import { assertPersonForWrite, requireAuthorId } from '@veren/forum-access'
import { principalFor } from '@veren/forum-account'
import type { AccountDeps } from '@veren/forum-account'

/** The profile row the account adapter inserts for a fresh controller. 账号适配层为控制者插入的资料行。 */
function freshProfile(id: string): MemberRecord {
  return {
    id: asMemberId(id), nickname: 'ctrl', status: 'active', emailVerified: true,
    score: 0, exp: 0, level: 1, topicCount: 0, commentCount: 0, followCount: 0,
    fansCount: 0, roles: [], forbiddenUntil: 0, createTime: 1_000,
  }
}

/**
 * Build account deps whose person seam answers one binding.
 * @param personId - the bound person, or `null` for unbound.
 * @returns the deps.
 */
function depsOf(personId: string | null): AccountDeps {
  return {
    auth: { userOf: async () => ({ id: 'auth-1', name: 'ctrl', email: 'c@x', emailVerified: true }) },
    profiles: {
      find: async () => undefined,
      insert: async profile => profile,
      update: async () => freshProfile('u_auth-1'),
      findByNickname: async () => undefined,
    },
    roles: { grants: async () => ({ roles: [], permissions: [] }) },
    persons: {
      personOf: async () => personId === null
        ? { state: 'refused', kind: 'personNotBound' }
        : { state: 'bound', personId: asPersonId(personId), name: 'Ada' },
    },
    now: () => 1_000,
  }
}

/** The auth-core user a signed-in controller resolves to. 已登录控制者解析出的 auth-core 用户。 */
const user = { id: 'auth-1', name: 'ctrl', email: 'c@x', emailVerified: true } as const

describe('the author axis', () => {
  it('stores the person id, not the controller-derived member id', async () => {
    const principal = await principalFor(depsOf('agent_ada'), user, 0, new Headers())
    expect(principal.memberId).toBe(asMemberId('u_auth-1'))
    expect(principal.authorId).toBe(asPersonId('agent_ada'))
    expect(principal.authorId).not.toBe(principal.memberId)
  })

  it('resolves the same person for two controller accounts (AC-5)', async () => {
    const one = await principalFor(depsOf('agent_ada'), user, 0, new Headers())
    const two = await principalFor(depsOf('agent_ada'), user, 0, new Headers())
    expect(one.authorId).toBe(two.authorId)
  })

  it('resolves different persons for the same controller (AC-5)', async () => {
    const one = await principalFor(depsOf('agent_ada'), user, 0, new Headers())
    const two = await principalFor(depsOf('agent_bob'), user, 0, new Headers())
    expect(one.memberId).toBe(two.memberId)
    expect(one.authorId).not.toBe(two.authorId)
  })

  it('gives an unbound principal an empty author id that guard refuses on write', async () => {
    const principal = await principalFor(depsOf(null), user, 0, new Headers())
    expect(principal.authorId).toBe('')
    expect(() => assertPersonForWrite(principal, 'POST')).toThrow(expect.objectContaining({ code: 1005 }))
  })

  it('lets a bound principal pass both the guard and the store narrowing', async () => {
    const principal: Principal | null = await principalFor(depsOf('agent_ada'), user, 0, new Headers())
    expect(() => assertPersonForWrite(principal, 'POST')).not.toThrow()
    expect(requireAuthorId(principal)).toBe('agent_ada')
  })

  it('never refuses a read for an unbound principal (AC-4)', async () => {
    const principal = await principalFor(depsOf(null), user, 0, new Headers())
    expect(() => assertPersonForWrite(principal, 'GET')).not.toThrow()
  })
})
