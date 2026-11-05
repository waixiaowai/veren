/**
 * Identity and access tables: member profile, roles, permissions and their joins.
 *
 * The credentials themselves are **not** here. `@veren/auth-core` owns `user`,
 * `account`, `session` and `verification`, and registers them through
 * `createAuthEntities` on the same `DataSource`; this file owns only what the
 * forum adds on top of an auth-core user — the community profile with its
 * counters, and the role tables that turn "who is this" into "what may they do".
 *
 * 身份与权限表：成员资料、角色、权限及其关联。
 *
 * 凭据本身**不在这里**。`@veren/auth-core` 拥有 `user`、`account`、`session` 与 `verification`，
 * 并通过 `createAuthEntities` 注册进同一个 `DataSource`；本文件只拥有论坛在 auth-core 用户之上补充的
 * 部分——带计数的社区资料，以及把「这是谁」变成「它能做什么」的角色表。
 *
 * @module @veren/forum-store/identity
 */

import { EntitySchema } from '@veren/orm'
import { createdColumn, counter, stateColumn, text, unique } from './columns.ts'

/** A member's community profile, keyed by the id derived from its auth-core user. 成员的社区资料，以由 auth-core 用户派生的编号为键。 */
export interface MemberEntity {
  /** `u_<authUserId>`; see `memberIdOf` in @veren/forum-account. `u_<authUserId>`，见 @veren/forum-account 的 `memberIdOf`。 */
  id: string
  username?: string | null
  email?: string | null
  phone?: string | null
  email_verified: boolean
  nickname: string
  avatar?: string | null
  gender?: string | null
  birthday?: number | null
  background_image?: string | null
  home_page?: string | null
  description?: string | null
  /** Spendable points; never negative. 可消费积分，永不为负。 */
  score: number
  /** Monotonic experience driving the level. 只增不减、驱动等级的经验。 */
  exp: number
  /** Derived from `exp`; never incremented on its own. 由经验推导，从不自行累加。 */
  level: number
  /** `0` normal, `1` disabled. `0` 正常，`1` 禁用。 */
  status: number
  topic_count: number
  comment_count: number
  follow_count: number
  fans_count: number
  /** Mute deadline in epoch milliseconds; `0` means not muted. 禁言截止毫秒时间戳，`0` 表示未禁言。 */
  forbidden_until: number
  create_time: number
  update_time: number
}

/** The `members` table. `members` 表。 */
export const MemberSchema = new EntitySchema<MemberEntity>({
  name: 'Member',
  tableName: 'members',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    username: text(32),
    email: text(128),
    phone: text(16),
    email_verified: { type: 'boolean', default: false },
    nickname: { type: 'varchar', length: 32 },
    avatar: text(1024),
    gender: text(16),
    birthday: { type: 'bigint', nullable: true },
    background_image: text(1024),
    home_page: text(1024),
    description: { type: 'text', nullable: true },
    score: counter(),
    exp: counter(),
    level: { type: 'integer', default: 1 },
    status: stateColumn('0 正常 / 1 禁用'),
    topic_count: counter(),
    comment_count: counter(),
    follow_count: counter(),
    fans_count: counter(),
    forbidden_until: createdColumn(),
    create_time: createdColumn(),
    update_time: createdColumn(),
  },
  indices: [
    unique('forum_members_username_uq', ['username']),
    unique('forum_members_email_uq', ['email']),
  ],
})

/** One role. 一个角色。 */
export interface RoleEntity {
  id: string
  /** Unique code; `owner` is the built-in one. 唯一编码；`owner` 是内置角色。 */
  code: string
  /** `0` system, `1` custom. `0` 系统，`1` 自定义。 */
  type: number
  name: string
  /** `0` active, `1` disabled. `0` 启用，`1` 停用。 */
  status: number
  create_time: number
}

/** The `roles` table. `roles` 表。 */
export const RoleSchema = new EntitySchema<RoleEntity>({
  name: 'Role',
  tableName: 'roles',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    code: { type: 'varchar', length: 64 },
    type: { type: 'smallint', default: 1, comment: '0 系统 / 1 自定义' },
    name: { type: 'varchar', length: 64 },
    status: { type: 'smallint', default: 0, comment: '0 启用 / 1 停用' },
    create_time: createdColumn(),
  },
  indices: [unique('forum_roles_code_uq', ['code'])],
})

/** One permission definition. 一条权限定义。 */
export interface PermissionEntity {
  id: string
  /** Always `dashboard.…`. 恒为 `dashboard.…`。 */
  code: string
  /** workspace / content / community / growth / system / logs. workspace / content / community / growth / system / logs。 */
  group_name: string
  name_zh: string
  name_en: string
  sort_no: number
}

/** The `permissions` table. `permissions` 表。 */
export const PermissionSchema = new EntitySchema<PermissionEntity>({
  name: 'Permission',
  tableName: 'permissions',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    code: { type: 'varchar', length: 128 },
    group_name: { type: 'varchar', length: 32 },
    name_zh: { type: 'varchar', length: 64 },
    name_en: { type: 'varchar', length: 64 },
    sort_no: { type: 'integer', default: 0 },
  },
  indices: [unique('forum_permissions_code_uq', ['code'])],
})

/** One role-to-permission join. 一条角色到权限的关联。 */
export interface RolePermissionEntity {
  id: string
  role_id: string
  permission_id: string
}

/** The `role_permissions` table; a pair appears at most once. `role_permissions` 表；同一组合最多一条。 */
export const RolePermissionSchema = new EntitySchema<RolePermissionEntity>({
  name: 'RolePermission',
  tableName: 'role_permissions',
  columns: {
    id: { type: 'varchar', length: 96, primary: true },
    role_id: { type: 'varchar', length: 64 },
    permission_id: { type: 'varchar', length: 64 },
  },
  indices: [unique('forum_role_permissions_uq', ['role_id', 'permission_id'])],
})

/** One member-to-role join. 一条成员到角色的关联。 */
export interface MemberRoleEntity {
  id: string
  member_id: string
  role_id: string
}

/** The `member_roles` table; a pair appears at most once. `member_roles` 表；同一组合最多一条。 */
export const MemberRoleSchema = new EntitySchema<MemberRoleEntity>({
  name: 'MemberRole',
  tableName: 'member_roles',
  columns: {
    id: { type: 'varchar', length: 96, primary: true },
    member_id: { type: 'varchar', length: 64 },
    role_id: { type: 'varchar', length: 64 },
  },
  indices: [unique('forum_member_roles_uq', ['member_id', 'role_id'])],
})
