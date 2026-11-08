/**
 * The member profile write side: one member's own record.
 *
 * `@veren/forum-account` owns the validation (field by field, refusing before writing) and the
 * rule that a member edits only themselves. This module binds those rules to the site's store
 * and answers the HTTP body shapes; it decides nothing.
 *
 * 成员资料的写侧：一位成员自己的记录。
 *
 * `@veren/forum-account` 拥有校验（逐字段、写入前拒绝）与「成员只能改自己」这条规则。本模块把那些规则绑到站点的存储上，
 * 并回答 HTTP 请求体的形状；它不做任何判定。
 *
 * @module @veren/forum/service-profile
 */

import type { DataSource } from '@veren/orm'
import type { ConfigService } from '@veren/forum-config'
import type { Principal } from '@veren/forum-access'
import type { Gender, MemberId, MemberRecord } from '@veren/forum-domain'
import { updateProfile, type ProfilePatch } from '@veren/forum-account'
import { domainError, GENDERS } from '@veren/forum-domain'
import { createAuthGateway, createRoleSeam } from './auth-gateway.ts'
import { createProfileStore } from './profile-store.ts'

/** The fields a member may change about themselves. 成员可修改的自身字段。 */
const EDITABLE = ['nickname', 'avatar', 'homePage', 'description', 'gender', 'birthday', 'backgroundImage'] as const

/**
 * Read a profile patch from a request body.
 *
 * Only the keys the caller actually sent are put into the patch: an absent field means "leave
 * it alone", while an empty string means "clear it". Turning one into the other would silently
 * erase a member's profile on a partial update.
 * 从请求体读出资料补丁。只有调用方真正发送的键才会进入补丁：缺失字段表示「不要动」，空字符串表示「清空」。把两者混为
 * 一谈会在部分更新时静默抹掉成员的资料。
 * @param body - the parsed request body.
 * @returns the patch.
 */
export function profilePatchOf(body: unknown): ProfilePatch {
  const source = typeof body === 'object' && body !== null ? body as Record<string, unknown> : {}
  const patch: Record<string, unknown> = {}
  for (const key of EDITABLE) {
    if (!Object.hasOwn(source, key)) continue
    const value = source[key]
    if (key === 'gender') {
      const gender = typeof value === 'string' ? value : ''
      if (!(GENDERS as readonly string[]).includes(gender)) {
        if (gender !== '') throw domainError('性别取值不合法', { field: 'gender' })
        patch[key] = undefined
        continue
      }
      patch[key] = gender as Gender
      continue
    }
    if (key === 'birthday') {
      const stamp = Number(value ?? 0)
      if (!Number.isFinite(stamp) || stamp < 0) throw domainError('生日取值不合法', { field: 'birthday' })
      patch[key] = stamp
      continue
    }
    patch[key] = typeof value === 'string' ? value : ''
  }
  return patch as ProfilePatch
}

/**
 * The account deps `updateProfile` reads, built per call.
 * @param source - the open data source.
 * @param config - the configuration service.
 * @returns the deps.
 */
function accountDeps(source: DataSource | undefined, config: ConfigService): Parameters<typeof updateProfile>[0] {
  void config
  return {
    auth: createAuthGateway({ source: () => source?.manager, now: () => Date.now() }),
    profiles: createProfileStore(() => source?.manager, () => Date.now()),
    roles: createRoleSeam(() => source?.manager),
    // Profile maintenance is a controller-side operation: it never authors
    // content, so the person seam is deliberately unbound here.
    // 资料维护是控制者侧操作：它从不创作内容，因此这里刻意不解析人。
    persons: { personOf: async () => ({ state: 'refused', kind: 'personNotBound' }) },
    now: () => Date.now(),
  }
}

/**
 * Update one member's own profile.
 *
 * A member may edit themselves; the owner may edit anyone. The check is here rather than in the
 * HTTP layer because the same edit path serves the console later, and one place is where a
 * permission belongs.
 * 更新一位成员自己的资料。成员可改自己；站长可改任何人。检查放在这里而不是 HTTP 层，因为同一条编辑路径以后也要服务运营台，
 * 而权限只该有一个归属地。
 * @param source - the open data source.
 * @param config - the configuration service.
 * @param input - who edits whom, and the patch.
 * @returns the updated record.
 */
export async function updateProfileOver(
  source: DataSource | undefined,
  config: ConfigService,
  input: { readonly principal: Principal | null, readonly memberId: string, readonly body: unknown },
): Promise<MemberRecord> {
  const principal = input.principal
  if (principal === null) throw domainError('请先登录')
  const isOwner = principal.roles.includes('owner')
  if (String(principal.memberId) !== input.memberId && !isOwner) throw domainError('没有操作权限')
  return await updateProfile(accountDeps(source, config), input.memberId as MemberId, profilePatchOf(input.body))
}

/**
 * Read one member's profile.
 * @param source - the open data source.
 * @param memberId - the member.
 * @returns the record, or `undefined`.
 */
export async function readProfileOver(
  source: DataSource | undefined,
  memberId: string,
): Promise<MemberRecord | undefined> {
  const store = createProfileStore(() => source?.manager, () => Date.now())
  return await store.find(memberId as MemberId)
}

/**
 * The profile routes' two operations, bound to one data source.
 *
 * A binding rather than two free functions so `service.ts` stays under its line budget: the
 * service delegates once, and the shapes live here with the rules they serve.
 * 资料路由的两个操作，绑到同一个数据源上。做成绑定而不是两个自由函数，是为了让 `service.ts` 保持在行数预算内：服务只
 * 委托一次，而形状与它服务的规则住在同一处。
 * @param options - the data source and configuration accessors.
 * @returns the operations.
 */
export function profilesOver(options: {
  readonly source: () => DataSource | undefined
  readonly config: () => ConfigService
}): {
  readonly read: (memberId: string) => Promise<MemberRecord | undefined>
  readonly update: (input: { readonly principal: Principal | null, readonly memberId: string, readonly body: unknown }) => Promise<MemberRecord>
} {
  return {
    read: async memberId => await readProfileOver(options.source(), memberId),
    update: async input => await updateProfileOver(options.source(), options.config(), input),
  }
}
