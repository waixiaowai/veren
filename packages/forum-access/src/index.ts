/**
 * Roles and permissions: the answer to "may this principal do this".
 *
 * The console gates every write on one code; the front end asks the same
 * question to decide whether to render a button. Both answers come from here, so
 * a page can never offer an action the API then refuses (permissions.md §3).
 *
 * 角色与权限：「该主体能否执行该操作」的答案。
 *
 * 运营台的每次写入由一个权限码设闸；前台问同一个问题来决定是否渲染按钮。两个答案都来自这里，
 * 因此页面永远不可能提供一个接口随后会拒绝的动作（permissions.md §3）。
 *
 * @module @veren/forum-access
 */

export type { PermissionDefinition, PermissionGroup } from './permissions.ts'
export {
  codesUnder, isPermissionCodeShape, PERMISSION_CODES, PERMISSION_GROUPS, PERMISSIONS,
  validateCatalogue,
} from './permissions.ts'

export type { PersonBinding, Principal, RouteRule } from './guard.ts'
export {
  ADMIN_ROUTE_RULES, assertPersonForWrite, can, canManageOwned, guard, isOwner,
  noPermission, notLogin, OWNER_ROLE, requireAuthorId, requiredCodes, visible,
} from './guard.ts'

export type { MemberRoleRecord, RolePermissionRecord, RoleRecord } from './roles.ts'
export { effectivePermissions, effectiveRoles, planAssignment, unknownCodes } from './roles.ts'
