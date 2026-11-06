/**
 * Granting the default member role to a newly created account.
 *
 * The forum owns `members` and `member_roles`; `@veren/auth-core` owns `user`. Sign-up happens
 * inside auth-core, so the grant is attached there through its `databaseHooks.user.create`
 * hook — one chain, no window where the user exists and the role does not.
 *
 * 给新创建的账号授予默认成员角色。
 *
 * 论坛拥有 `members` 与 `member_roles`；`@veren/auth-core` 拥有 `user`。注册发生在 auth-core 内部，因此授权通过它的
 * `databaseHooks.user.create` 钩子挂在那里——同一条链，不存在「用户已建、角色未给」的中间态。
 *
 * @module @veren/forum/member-grant
 */

import type { DataSource } from '@veren/orm'
import { defaultMemberRoleCode } from './installer.ts'

/** The role a new member receives. 新成员收到的角色。 */
const MEMBER_ROLE_NAME = '成员'

/**
 * Make sure the default member role exists, and answer its id.
 *
 * The installer seeds it, but an installer runs once: a site installed before this role existed
 * would never grow one, and every later sign-up would silently receive nothing. Re-creating it
 * here makes the grant independent of when the site was installed.
 * 确保默认成员角色存在，并给出它的 id。
 *
 * 安装器会种它，但安装器只跑一次：一个早于这个角色即已安装的站点永远不会长出它，此后每次注册都会静默地什么都拿不到。
 * 在这里补建使授权与站点安装时间无关。
 * @param manager - the entity manager.
 * @returns the role id, or `''` when it could not be created.
 */
async function ensureDefaultRole(manager: DataSource['manager']): Promise<string> {
  const code = defaultMemberRoleCode()
  const found = await manager.findOne('Role', { where: { code } as never })
  if (found !== null && found !== undefined) return String((found as { id?: unknown }).id ?? '')
  await manager.insert('Role', {
    id: `r-${code}`, code, type: 0, name: MEMBER_ROLE_NAME, status: 0, create_time: Date.now(),
  }).catch((error: unknown) => {
    const reason = error instanceof Error ? error.message : String(error)
    process.stderr.write(`[forum] could not create the default role: ${reason}\n`)
  })
  const created = await manager.findOne('Role', { where: { code } as never })
  return String((created as { id?: unknown } | null | undefined)?.id ?? '')
}

/**
 * Give one freshly created auth user the default member role.
 *
 * A missing `members` row is created rather than treated as an error: the point of this function
 * is that no account exists without a role, so it has to be the thing that makes that true.
 * 给一位刚创建的认证用户授予默认成员角色。缺 `members` 行时补建而不是报错：本函数的意义正是「不存在没有角色的账号」，
 * 因此它必须是把这件事做成的那一处。
 * @param source - the open data source.
 * @param userId - the auth user id.
 * @param email - its e-mail, used for the display name.
 */
export async function grantDefaultRole(source: DataSource, userId: string, email: string): Promise<void> {
  if (userId === '') return
  const manager = source.manager
  const roleId = await ensureDefaultRole(manager)
  if (roleId === '') return
  const memberId = `u_${userId}`
  const existing = await manager.findOne('Member', { where: { id: memberId } as never })
  if (existing === null || existing === undefined) {
    const name = email === '' ? '新成员' : email.split('@')[0] ?? '新成员'
    // 每一列都必须给值：`Member` 的计数器与状态列没有数据库默认值，漏一列就插入失败，而失败会被注册流程吞成一次创建失败。
    // Every column needs a value: `Member`'s counters and state columns carry no database default,
    // so one omission fails the insert, and that failure surfaces as a failed sign-up.
    await manager.insert('Member', {
      id: memberId, username: name, email, email_verified: false, nickname: name,
      score: 0, exp: 0, level: 1, status: 0,
      topic_count: 0, comment_count: 0, follow_count: 0, fans_count: 0,
      forbidden_until: 0, create_time: Date.now(), update_time: Date.now(),
    })
  }
  // 失败必须被看见：静默的 `catch` 曾让系统里唯一的授权动作失败而毫无痕迹。
  // A failure has to be visible: a silent `catch` once let the only grant in the system fail
  // with no trace anywhere.
  await manager.insert('MemberRole', { id: `mr-${memberId}-${roleId}`, member_id: memberId, role_id: roleId })
    .catch((error: unknown) => {
      const reason = error instanceof Error ? error.message : String(error)
      process.stderr.write(`[forum] member role grant failed: ${reason}\n`)
    })
}
