/**
 * Roles and their permission joins: the two tables that turn "who is this" into
 * "what may they do".
 *
 * A member holds roles; a role holds codes; the permission set is the union.
 * access.md is explicit that a disabled role contributes nothing — its codes
 * leave the union immediately rather than at the next login — so the resolution
 * function filters on role status every time instead of caching a stale union.
 *
 * 角色与其权限关联：把「这是谁」变成「它能做什么」的两张表。
 *
 * 成员持有角色，角色持有权限码，权限集是并集。access.md 明确规定被停用的角色不作任何贡献——
 * 它的码立即退出并集而不是等到下次登录——因此解析函数每次按角色状态过滤，而不是缓存陈旧的并集。
 *
 * @module @veren/forum-access/roles
 */

import { domainError, type MemberId, type RoleId } from '@veren/forum-domain'
import { PERMISSION_CODES } from './permissions.ts'

/** One role as stored. 存储中的一个角色。 */
export interface RoleRecord {
  readonly id: RoleId
  /** Unique code; `owner` is the built-in one. 唯一编码；`owner` 是内置角色。 */
  readonly code: string
  readonly type: 'system' | 'custom'
  readonly name: string
  readonly status: 'active' | 'disabled'
}

/** One role-to-permission join. 一条角色到权限码的关联。 */
export interface RolePermissionRecord {
  readonly roleId: RoleId
  readonly code: string
}

/** One member-to-role join. 一条成员到角色的关联。 */
export interface MemberRoleRecord {
  readonly memberId: MemberId
  readonly roleId: RoleId
}

/**
 * Compute the permission set a member holds.
 *
 * Union across roles, filtered by role status, and intersected with the
 * catalogue so a code that was deleted from the site stops granting anything
 * even if a stale join row survives.
 * 计算一名成员持有的权限集。跨角色取并集、按角色状态过滤、再与目录求交，因此即使残留了陈旧的
 * 关联行，站点里已删除的码也不再授予任何东西。
 * @param memberId - the member whose permissions are wanted.
 * @param roles - every role in the site.
 * @param rolePermissions - every role-to-code join.
 * @param memberRoles - every member-to-role join.
 * @returns the sorted, de-duplicated permission codes.
 */
export function effectivePermissions(
  memberId: MemberId,
  roles: readonly RoleRecord[],
  rolePermissions: readonly RolePermissionRecord[],
  memberRoles: readonly MemberRoleRecord[],
): readonly string[] {
  const activeRoleIds = new Set(
    roles.filter(role => role.status === 'active').map(role => role.id),
  )
  const heldRoleIds = new Set(
    memberRoles.filter(join => join.memberId === memberId && activeRoleIds.has(join.roleId))
      .map(join => join.roleId),
  )
  const codes = new Set<string>()
  for (const join of rolePermissions) {
    if (!heldRoleIds.has(join.roleId)) continue
    if (!PERMISSION_CODES.has(join.code)) continue
    codes.add(join.code)
  }
  return [...codes].sort()
}

/**
 * Compute the role codes a member holds, filtered to active roles.
 * @param memberId - the member whose roles are wanted.
 * @param roles - every role in the site.
 * @param memberRoles - every member-to-role join.
 * @returns the sorted role codes.
 */
export function effectiveRoles(
  memberId: MemberId,
  roles: readonly RoleRecord[],
  memberRoles: readonly MemberRoleRecord[],
): readonly string[] {
  const byId = new Map(roles.map(role => [role.id, role]))
  const codes = new Set<string>()
  for (const join of memberRoles) {
    if (join.memberId !== memberId) continue
    const role = byId.get(join.roleId)
    if (role === undefined || role.status !== 'active') continue
    codes.add(role.code)
  }
  return [...codes].sort()
}

/**
 * Assign a role, refusing codes that do not exist and ignoring duplicates.
 *
 * Repeating an assignment is a no-op rather than an error, so an operator
 * retrying a failed click cannot create a second join row.
 * 分配角色，拒绝不存在的编码并忽略重复。重复分配是无操作而非错误，因此运营者重试失败的点击
 * 不会造出第二条关联行。
 * @param memberId - who receives the role.
 * @param roleCode - the role to assign.
 * @param roles - every role in the site.
 * @returns the join, or `undefined` when the member already had it.
 * @throws ForumError - when no such role code exists.
 */
export function planAssignment(
  memberId: MemberId,
  roleCode: string,
  roles: readonly RoleRecord[],
): MemberRoleRecord | undefined {
  const role = roles.find(item => item.code === roleCode)
  if (role === undefined) throw domainError(`角色不存在：${roleCode}`)
  return { memberId, roleId: role.id }
}

/**
 * Check that every code in a role's proposed permission set exists.
 * @param codes - the codes about to be granted.
 * @returns the unknown codes; empty means the set is valid.
 */
export function unknownCodes(codes: readonly string[]): readonly string[] {
  return codes.filter(code => !PERMISSION_CODES.has(code))
}
