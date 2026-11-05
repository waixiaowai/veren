/**
 * Role resolution: the union that produces a principal's permission set.
 *
 * access.md's failure branches are what these tests pin — a disabled role
 * contributes nothing, a stale join for a deleted code grants nothing, and a
 * repeated assignment is a no-op rather than a second row.
 *
 * 角色解析：产出主体权限集的并集运算。
 *
 * 这些用例钉住的是 access.md 的失败分支——停用角色不作任何贡献、已删除权限码的陈旧关联不授予
 * 任何东西、重复分配是无操作而不是第二条行。
 */

import { describe, expect, it } from 'vitest'
import { asMemberId, type RoleId } from '@veren/forum-domain'
import {
  effectivePermissions, effectiveRoles, ForumError, planAssignment, unknownCodes,
  type MemberRoleRecord, type RolePermissionRecord, type RoleRecord,
} from '../src/index.ts'

const ownerRole = 'r-owner' as RoleId
const auditRole = 'r-audit' as RoleId
const disabledRole = 'r-old' as RoleId

const roles: readonly RoleRecord[] = [
  { id: ownerRole, code: 'owner', type: 'system', name: '站长', status: 'active' },
  { id: auditRole, code: 'auditor', type: 'custom', name: '审核员', status: 'active' },
  { id: disabledRole, code: 'retired', type: 'custom', name: '已停用', status: 'disabled' },
]

const rolePermissions: readonly RolePermissionRecord[] = [
  { roleId: auditRole, code: 'dashboard.topic.view' },
  { roleId: auditRole, code: 'dashboard.topic.audit' },
  { roleId: disabledRole, code: 'dashboard.setting.update' },
  { roleId: disabledRole, code: 'dashboard.not.real' },
]

const member = asMemberId('m1')

describe('effectivePermissions', () => {
  it('unions the codes of every active role the member holds', () => {
    const joins: readonly MemberRoleRecord[] = [{ memberId: member, roleId: auditRole }]
    expect(effectivePermissions(member, roles, rolePermissions, joins)).toEqual([
      'dashboard.topic.audit', 'dashboard.topic.view',
    ])
  })

  it('drops the contribution of a disabled role immediately', () => {
    const joins: readonly MemberRoleRecord[] = [{ memberId: member, roleId: disabledRole }]
    expect(effectivePermissions(member, roles, rolePermissions, joins)).toEqual([])
  })

  it('ignores a stale join whose code left the catalogue', () => {
    const joins: readonly MemberRoleRecord[] = [{ memberId: member, roleId: auditRole }]
    const stale: readonly RolePermissionRecord[] = [...rolePermissions, { roleId: auditRole, code: 'dashboard.gone.away' }]
    expect(effectivePermissions(member, roles, stale, joins)).not.toContain('dashboard.gone.away')
  })

  it('de-duplicates a code granted by two roles', () => {
    const second = 'r-second' as RoleId
    const allRoles: readonly RoleRecord[] = [...roles, { id: second, code: 'moderator', type: 'custom', name: '版主', status: 'active' }]
    const grants: readonly RolePermissionRecord[] = [
      ...rolePermissions, { roleId: second, code: 'dashboard.topic.audit' },
    ]
    const joins: readonly MemberRoleRecord[] = [
      { memberId: member, roleId: auditRole }, { memberId: member, roleId: second },
    ]
    expect(effectivePermissions(member, allRoles, grants, joins)).toEqual([
      'dashboard.topic.audit', 'dashboard.topic.view',
    ])
  })

  it('gives a member with no roles an empty set', () => {
    expect(effectivePermissions(member, roles, rolePermissions, [])).toEqual([])
  })
})

describe('effectiveRoles', () => {
  it('reports only the active role codes', () => {
    const joins: readonly MemberRoleRecord[] = [
      { memberId: member, roleId: auditRole }, { memberId: member, roleId: disabledRole },
    ]
    expect(effectiveRoles(member, roles, joins)).toEqual(['auditor'])
  })

  it('reports the owner code for the owner', () => {
    const joins: readonly MemberRoleRecord[] = [{ memberId: member, roleId: ownerRole }]
    expect(effectiveRoles(member, roles, joins)).toEqual(['owner'])
  })
})

describe('planAssignment', () => {
  it('resolves a role code to a join', () => {
    expect(planAssignment(member, 'auditor', roles)).toEqual({ memberId: member, roleId: auditRole })
  })

  it('refuses a role code that does not exist', () => {
    expect(() => planAssignment(member, 'ghost', roles)).toThrow(ForumError)
  })
})

describe('unknownCodes', () => {
  it('reports codes the catalogue does not define', () => {
    expect(unknownCodes(['dashboard.topic.view', 'dashboard.made.up'])).toEqual(['dashboard.made.up'])
  })

  it('accepts a known set', () => {
    expect(unknownCodes(['dashboard.topic.view', 'dashboard.topic.audit'])).toEqual([])
  })
})
