/**
 * The SQL-backed installer: where the bootstrap rules meet the real tables.
 *
 * `@veren/forum-bootstrap` owns *when* to install and *what* must be true first;
 * this module owns *how* each step lands on the data source the forum already
 * opened. Keeping the split means the installer's rules stay testable without a
 * database, and this file stays a list of inserts rather than a second copy of the
 * order-of-operations logic.
 *
 * 基于 SQL 的安装器：bootstrap 的规则与真实表相遇的地方。
 *
 * `@veren/forum-bootstrap` 拥有**何时**安装与**先决条件**；本模块拥有每一步**如何**落到论坛已经打开的数据源上。
 * 保持这条分界，使安装器的规则在没有数据库时仍可测试，而本文件只是一串插入，而不是又一份操作顺序逻辑。
 *
 * @module @veren/forum/installer
 */

import type { EntityManager } from '@veren/orm'
import { PERMISSIONS } from '@veren/forum-access'
import { SEED_BADGES, SEED_CATEGORIES, SEED_LEVELS, SEED_TASKS } from './seed.ts'

/**
 * The tables the installer touches, named as the ORM registers them.
 *
 * The entity manager resolves a string target by the metadata name (`Member`) and
 * queries the physical table (`members`) from the schema — so these are the entity
 * names, and the physical names are what the database probe confirmed.
 * 安装器触达的表，按 ORM 注册的名称。entity manager 按元数据名（`Member`）解析字符串目标，并从 schema 查询物理表
 * （`members`）——因此这里是实体名，而物理名正是数据库探针确认的那些。
 */
const TABLES = {
  members: 'Member',
  roles: 'Role',
  permissions: 'Permission',
  rolePermissions: 'RolePermission',
  memberRoles: 'MemberRole',
  categories: 'Category',
  levels: 'Level',
  badges: 'Badge',
  tasks: 'Task',
  configs: 'SysConfig',
  topics: 'Topic',
} as const

/** The owner role's stable code. 站长角色的稳定编码。 */
const OWNER_ROLE_CODE = 'owner'

/**
 * The role every newly registered member starts with.
 *
 * `owner` was the only role seeded, so a member who signed up held no role at all and the guard
 * refused every write — a site where registering meant being unable to post. The default member
 * role carries no console code: it exists to make "a member" a *thing the permission model can
 * name*, not to grant anything beyond being signed in.
 * 每位新注册成员起始持有的角色。
 *
 * 此前只种了 `owner`，于是注册出来的成员不持有任何角色，守卫拒绝每一次写入——一个「注册即无法发帖」的站点。
 * 默认成员角色不含任何运营台权限码：它存在的意义是让「成员」成为**权限模型能指名的一种东西**，而不是在被登录之外
 * 额外授予什么。
 */
const MEMBER_ROLE_CODE = 'member'

/**
 * The role a new member receives, readable by the account bridge.
 * @returns the default role code.
 */
export function defaultMemberRoleCode(): string {
  return MEMBER_ROLE_CODE
}

/**
 * Make one row exist, leaving an existing row alone.
 *
 * Every seed row goes through here, which is what makes a retried install safe:
 * the second run finds what the first wrote and changes nothing.
 * 让一行存在，已存在的行不动。每个种子行都经过这里，这正是重试安装安全的原因：第二次运行找到第一次写的东西，什么都不改。
 * @param manager - the entity manager.
 * @param table - the registered entity name.
 * @param where - the natural key.
 * @param row - the row to insert when absent.
 */
async function ensureRow(
  manager: EntityManager,
  table: string,
  where: Record<string, unknown>,
  row: Record<string, unknown>,
): Promise<void> {
  const existing = await manager.findOne(table, { where: where as never })
  if (existing !== null && existing !== undefined) return
  await manager.insert(table, row)
}

/**
 * Write the seed: owner role, permissions, categories, levels, badges, tasks.
 *
 * Idempotent per row, so a failed install that is retried does not double the seed.
 * 写入种子：站长角色、权限、节点、等级、徽章、任务。逐行幂等，因此失败后重试的安装不会重复种子。
 * @param manager - the entity manager.
 * @param options - the operator's site identity.
 */
export async function seedSite(
  manager: EntityManager,
  options: { readonly siteTitle: string; readonly siteDescription: string; readonly language: 'zh-CN' | 'en-US' },
): Promise<void> {
  await ensureRow(manager, TABLES.roles, { code: OWNER_ROLE_CODE }, {
    id: 'r-owner', code: OWNER_ROLE_CODE, type: 0, name: '站长', status: 0, create_time: Date.now(),
  })
  // 默认成员角色与站长角色一起种下：注册流程要能授予它，而一条「注册时查不到角色」的分支比没有默认角色更糟。
  // The default member role is seeded alongside the owner role: registration has to grant it, and
  // a "no role found at sign-up" branch would be worse than having no default role at all.
  await ensureRow(manager, TABLES.roles, { code: MEMBER_ROLE_CODE }, {
    id: 'r-member', code: MEMBER_ROLE_CODE, type: 0, name: '成员', status: 0, create_time: Date.now(),
  })
  await seedPermissions(manager)
  await seedContentSeeds(manager)
  await seedSiteConfig(manager, options)
}

/**
 * Seed the rows an operator configures rather than one they author: categories, levels, badges
 * and the task catalogue.
 *
 * Kept as one function because they share one rule — every row goes through `ensureRow`, so a
 * retried install finds what the first wrote and changes nothing.
 * 种下运营者配置而非撰写的行：节点、等级、徽章与任务目录。
 *
 * 合为一个函数，因为它们共用一条规则——每一行都经过 `ensureRow`，因此重试安装会找到第一次写的东西而什么都不改。
 * @param manager - the entity manager.
 */
async function seedContentSeeds(manager: EntityManager): Promise<void> {
  for (const category of SEED_CATEGORIES) {
    await ensureRow(manager, TABLES.categories, { id: category.id }, {
      id: category.id, parent_id: '0', type: category.type, name: category.name,
      description: category.description, sort_no: category.sortNo, status: 0,
    })
  }
  for (const level of SEED_LEVELS) {
    await ensureRow(manager, TABLES.levels, { level: level.level }, {
      level: level.level, need_exp: level.needExp, title: level.title, status: 0,
    })
  }
  for (const badge of SEED_BADGES) {
    await ensureRow(manager, TABLES.badges, { name: badge.name }, {
      id: badge.id, name: badge.name, title: badge.title, description: badge.description,
      icon: badge.icon, sort_no: badge.sortNo, status: 0,
    })
  }
  for (const task of SEED_TASKS) {
    await ensureRow(manager, TABLES.tasks, { id: task.id }, {
      id: task.id, group_name: task.groupName, event_type: task.eventType, title: task.title,
      description: task.description, score: task.score, exp: task.exp, badge_id: task.badgeId,
      period: task.period, event_count: task.eventCount, max_finish_count: task.maxFinishCount,
      start_time: 0, end_time: 0, status: 0, action_url: '',
    })
  }
}

/**
 * Write the permission catalogue and bind every code to the owner role.
 *
 * The catalogue is the access package's data, so the loop reads it directly rather
 * than through an indirection — a permission the catalogue does not define cannot
 * be seeded, which is exactly the "promise equals mount" rule applied to data.
 * 写入权限目录并把每个码绑定到站长角色。目录是 access 包的数据，因此循环直接读它而不是经一层间接；目录没有定义的权限
 * 无法被种下，这正是把「承诺=挂载」这条规则用在数据上。
 * @param manager - the entity manager.
 */
async function seedPermissions(manager: EntityManager): Promise<void> {
  for (const permission of PERMISSIONS) {
    const permissionId = `p-${permission.code}`
    await ensureRow(manager, TABLES.permissions, { code: permission.code }, {
      id: permissionId, code: permission.code, group_name: permission.group,
      name_zh: permission.nameZh, name_en: permission.nameEn, sort_no: permission.sortNo,
    })
    await ensureRow(manager, TABLES.rolePermissions, { role_id: 'r-owner', permission_id: permissionId }, {
      id: `rp-owner-${permission.code}`, role_id: 'r-owner', permission_id: permissionId,
    })
  }
}

/**
 * Write the site identity the operator typed during installation.
 * @param manager - the entity manager.
 * @param options - the site identity.
 */
async function seedSiteConfig(
  manager: EntityManager,
  options: { readonly siteTitle: string; readonly siteDescription: string; readonly language: 'zh-CN' | 'en-US' },
): Promise<void> {
  const entries: readonly { key: string; value: unknown }[] = [
    { key: 'site.title', value: options.siteTitle },
    { key: 'site.description', value: options.siteDescription },
    { key: 'site.language', value: options.language },
  ]
  for (const entry of entries) {
    await ensureRow(manager, TABLES.configs, { config_key: entry.key }, {
      id: `cfg-${entry.key}`, config_key: entry.key, config_value: JSON.stringify(entry.value),
      name: entry.key, description: '', update_time: Date.now(),
    })
  }
}

/**
 * Create the owner account, or bind the existing one, and give it the owner role.
 *
 * The member row is keyed by the id derived from the auth-core user, so an account
 * that already signed up keeps its content and simply gains the role.
 * 创建站长账号，或绑定已有账号，并授予站长角色。成员行以由 auth-core 用户派生的编号为键，因此已注册的账号保留其内容，
 * 只是多了一个角色。
 * @param manager - the entity manager.
 * @param options - the member id to bind and the role to grant.
 */
export async function bindOwner(manager: EntityManager, options: { readonly memberId: string }): Promise<void> {
  const role = await manager.findOne(TABLES.roles, { where: { code: OWNER_ROLE_CODE } as never })
  const roleId = role === null || role === undefined
    ? 'r-owner'
    : String((role as { id: unknown }).id)
  await ensureRow(manager, TABLES.memberRoles, { member_id: options.memberId, role_id: roleId }, {
    id: `mr-${options.memberId}-${roleId}`, member_id: options.memberId, role_id: roleId,
  })
}

/**
 * Write one welcome topic so the site is not empty on first visit.
 * @param manager - the entity manager.
 * @param options - the author and the language to write it in.
 * @returns the created topic's id.
 */
export async function seedWelcomeTopic(
  manager: EntityManager,
  options: { readonly authorId: string; readonly language: 'zh-CN' | 'en-US' },
): Promise<string> {
  const id = 't-welcome'
  const existing = await manager.findOne(TABLES.topics, { where: { id } as never })
  if (existing !== null && existing !== undefined) return id
  await manager.insert(TABLES.topics, welcomeTopicRow(id, options))
  return id
}

/**
 * The welcome topic's full row.
 *
 * Every column is written explicitly because `topics` carries no database defaults: a
 * counter or timestamp left out fails the insert, and a failed insert during install surfaces
 * as "installation failed" with no clue which column caused it.
 * 欢迎话题的完整行。
 *
 * 每一列都显式写出，因为 `topics` 没有数据库默认值：漏掉一个计数器或时间戳就会插入失败，而安装在插入时失败只会
 * 表现为「安装失败」，看不出是哪一列。
 * @param id - the topic id.
 * @param options - the author and the language.
 * @returns the row.
 */
function welcomeTopicRow(id: string, options: { readonly authorId: string; readonly language: 'zh-CN' | 'en-US' }): Record<string, unknown> {
  const zh = options.language === 'zh-CN'
  const now = Date.now()
  return {
    ...WELCOME_ZEROES,
    id,
    kind: 'topic',
    category_id: SEED_CATEGORIES[0]?.id ?? 'c-general',
    author_id: options.authorId,
    title: zh ? '欢迎来到这个社区' : 'Welcome to this community',
    content_type: 'markdown',
    content: zh
      ? '这是站点创建时自动发布的欢迎话题。\n\n发布一条话题，或者回复这一条，让这里开始有人气。'
      : 'This topic was published automatically when the site was created.\n\nPublish a topic, or reply to this one, to get things started.',
    sticky: true,
    sticky_time: now,
    create_time: now,
    update_time: now,
  }
}

/**
 * The columns a fresh welcome topic leaves at zero.
 *
 * Named once rather than repeated in the row literal: they are all "no activity yet", and a
 * reader can see at a glance that nothing here carries a value.
 * 一条全新欢迎话题保持为零的列。一次性命名而不是在行字面量里重复：它们都是「尚无活动」，读者一眼就能看出这里没有哪个
 * 带值。
 */
const WELCOME_ZEROES: Readonly<Record<string, unknown>> = {
  qa_status: 'unsolved',
  accepted_comment_id: '',
  solved_at: 0,
  bounty_score: 0,
  image_list: '[]',
  hide_content: '',
  vote_id: '',
  recommend: false,
  recommend_time: 0,
  view_count: 0,
  comment_count: 0,
  like_count: 0,
  status: 0,
  last_comment_time: 0,
  last_comment_user_id: '',
  ip: '',
  ip_location: '',
  user_agent: '',
}
