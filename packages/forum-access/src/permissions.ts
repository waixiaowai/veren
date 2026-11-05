/**
 * The permission catalogue: every code the console gates on.
 *
 * access.md §2 says a code looks like `dashboard.<resource>.<action>` and must
 * carry a group, a Chinese and an English name, and a sort number, because the
 * console renders it as a permission tree. Keeping the catalogue as data (not as
 * string literals scattered across handlers) is what makes "新增管理接口必须
 * 显式登记权限码" enforceable: an unregistered code fails at startup, and an
 * unregistered path fails closed at request time.
 *
 * 权限目录：运营台用于设闸的每一个权限码。
 *
 * access.md §2 规定权限码形如 `dashboard.<资源>.<动作>`，必须带分组、中英文名称与排序号，
 * 因为运营台把它渲染成权限树。把目录写成数据（而不是散落在各处理器里的字符串字面量），
 * 才能让「新增管理接口必须显式登记权限码」真的可执行：未登记的码启动即失败，未登记的路径
 * 在请求时默认拒绝。
 *
 * @module @veren/forum-access/permissions
 */

/** The six groups the permission tree is organised into. 权限树分成的六个组。 */
export const PERMISSION_GROUPS = ['workspace', 'content', 'community', 'growth', 'system', 'logs'] as const

/** One permission group. 一个权限分组。 */
export type PermissionGroup = (typeof PERMISSION_GROUPS)[number]

/** One permission definition, as the console renders it. 运营台渲染的一条权限定义。 */
export interface PermissionDefinition {
  /** Full code, always `dashboard.<resource>.<action>`. 完整权限码，恒为 `dashboard.<资源>.<动作>`。 */
  readonly code: string
  readonly group: PermissionGroup
  readonly nameZh: string
  readonly nameEn: string
  readonly sortNo: number
}

/**
 * Every permission code in the site, transcribed from permissions.md §2.
 *
 * The list is ordered by group then by resource so the tree reads naturally;
 * `sortNo` is derived from that position, which is why no entry spells it out.
 * 站点全部权限码，按 permissions.md §2 誊写。清单按分组再按资源排序以便权限树自然阅读；
 * `sortNo` 由位置派生，因此没有条目手写它。
 */
const CATALOGUE: readonly Omit<PermissionDefinition, 'sortNo'>[] = [
  // Workspace: the console's own entry point and the site identity. 工作区：运营台入口与站点标识。
  { code: 'dashboard.view', group: 'workspace', nameZh: '进入运营台', nameEn: 'Enter console' },
  { code: 'dashboard.setting.view', group: 'workspace', nameZh: '查看站点设置', nameEn: 'View site settings' },
  { code: 'dashboard.setting.update', group: 'workspace', nameZh: '保存站点设置', nameEn: 'Save site settings' },

  // Content: topics, articles, comments, categories. 内容：话题、文章、评论、节点。
  { code: 'dashboard.topic.view', group: 'content', nameZh: '查看话题', nameEn: 'View topics' },
  { code: 'dashboard.topic.recommend', group: 'content', nameZh: '推荐话题', nameEn: 'Recommend topics' },
  { code: 'dashboard.topic.sticky', group: 'content', nameZh: '置顶话题', nameEn: 'Pin topics' },
  { code: 'dashboard.topic.audit', group: 'content', nameZh: '审核话题', nameEn: 'Audit topics' },
  { code: 'dashboard.topic.delete', group: 'content', nameZh: '删除与恢复话题', nameEn: 'Delete and restore topics' },
  { code: 'dashboard.topic.solve', group: 'content', nameZh: '问答强制改判', nameEn: 'Force question verdict' },
  { code: 'dashboard.article.view', group: 'content', nameZh: '查看文章', nameEn: 'View articles' },
  { code: 'dashboard.article.audit', group: 'content', nameZh: '审核文章', nameEn: 'Audit articles' },
  { code: 'dashboard.article.delete', group: 'content', nameZh: '删除文章', nameEn: 'Delete articles' },
  { code: 'dashboard.comment.delete', group: 'content', nameZh: '删除他人评论', nameEn: 'Delete others\' comments' },
  { code: 'dashboard.category.view', group: 'content', nameZh: '查看节点', nameEn: 'View categories' },
  { code: 'dashboard.category.update', group: 'content', nameZh: '维护节点', nameEn: 'Maintain categories' },

  // Community: members, reports, links, forbidden words. 社区：成员、举报、友链、违禁词。
  { code: 'dashboard.user.view', group: 'community', nameZh: '查看成员', nameEn: 'View members' },
  { code: 'dashboard.user.update', group: 'community', nameZh: '编辑成员', nameEn: 'Edit members' },
  { code: 'dashboard.user.forbidden', group: 'community', nameZh: '禁言成员', nameEn: 'Mute members' },
  { code: 'dashboard.user.forbiddenForever', group: 'community', nameZh: '永久禁言成员', nameEn: 'Mute members permanently' },
  { code: 'dashboard.user.resetPassword', group: 'community', nameZh: '重置成员密码', nameEn: 'Reset member password' },
  { code: 'dashboard.userReport.view', group: 'community', nameZh: '查看举报', nameEn: 'View reports' },
  { code: 'dashboard.userReport.audit', group: 'community', nameZh: '处置举报', nameEn: 'Handle reports' },
  { code: 'dashboard.link.view', group: 'community', nameZh: '查看友链', nameEn: 'View links' },
  { code: 'dashboard.link.update', group: 'community', nameZh: '维护友链', nameEn: 'Maintain links' },
  { code: 'dashboard.forbiddenWord.view', group: 'community', nameZh: '查看违禁词', nameEn: 'View forbidden words' },
  { code: 'dashboard.forbiddenWord.update', group: 'community', nameZh: '维护违禁词', nameEn: 'Maintain forbidden words' },

  // Growth: tasks, badges, levels and the ledgers. 成长：任务、徽章、等级与各类流水。
  { code: 'dashboard.task.view', group: 'growth', nameZh: '查看任务', nameEn: 'View tasks' },
  { code: 'dashboard.task.update', group: 'growth', nameZh: '维护任务', nameEn: 'Maintain tasks' },
  { code: 'dashboard.badge.view', group: 'growth', nameZh: '查看徽章', nameEn: 'View badges' },
  { code: 'dashboard.badge.update', group: 'growth', nameZh: '维护徽章', nameEn: 'Maintain badges' },
  { code: 'dashboard.level.view', group: 'growth', nameZh: '查看等级', nameEn: 'View levels' },
  { code: 'dashboard.level.update', group: 'growth', nameZh: '维护等级', nameEn: 'Maintain levels' },
  { code: 'dashboard.userBadge.view', group: 'growth', nameZh: '查看成员徽章', nameEn: 'View granted badges' },
  { code: 'dashboard.userExpLog.view', group: 'growth', nameZh: '查看经验流水', nameEn: 'View experience ledger' },
  { code: 'dashboard.userTaskLog.view', group: 'growth', nameZh: '查看任务流水', nameEn: 'View task ledger' },

  // System: roles, search and sitemap maintenance. 系统：角色、检索与站点地图维护。
  { code: 'dashboard.role.view', group: 'system', nameZh: '查看角色', nameEn: 'View roles' },
  { code: 'dashboard.role.update', group: 'system', nameZh: '维护角色与权限', nameEn: 'Maintain roles and permissions' },
  { code: 'dashboard.search.reindex', group: 'system', nameZh: '重建检索索引', nameEn: 'Rebuild search index' },
  { code: 'dashboard.sitemap.generate', group: 'system', nameZh: '生成站点地图', nameEn: 'Generate sitemap' },

  // Logs: the append-only trails. 日志：只追加的各类记录。
  { code: 'dashboard.operateLog.view', group: 'logs', nameZh: '查看操作日志', nameEn: 'View audit log' },
  { code: 'dashboard.emailLog.view', group: 'logs', nameZh: '查看邮件日志', nameEn: 'View e-mail log' },
]

/**
 * The catalogue with sort numbers assigned by position.
 * 已按位置赋好排序号的权限目录。
 */
export const PERMISSIONS: readonly PermissionDefinition[] = CATALOGUE.map((entry, index) => ({
  ...entry,
  sortNo: (index + 1) * 10,
}))

/** Every code as a set, for startup validation and unknown-code checks. 全部权限码的集合，供启动校验与未知码检查。 */
export const PERMISSION_CODES: ReadonlySet<string> = new Set(PERMISSIONS.map(entry => entry.code))

/**
 * Whether a string is a well-formed permission code.
 *
 * Format and registration are separate questions: a code can look right and
 * still not exist, which is exactly the mistake startup validation catches.
 * `dashboard.view` is legal — the console entry point has no resource segment —
 * so the third segment is optional and, when present, lowercase-first.
 * 字符串是否是格式正确的权限码。格式与登记是两个问题：码可以长得对却并不存在，这正是启动校验
 * 要抓的错误。`dashboard.view` 是合法的——运营台入口没有资源段——因此第三段可选，存在时以小写
 * 字母开头。
 * @param code - the candidate code.
 * @returns true when it matches `dashboard[.<resource>].<action>`.
 */
export function isPermissionCodeShape(code: string): boolean {
  return /^dashboard(?:\.[a-z][A-Za-z]*)?\.[a-z][A-Za-z]*$/u.test(code)
}

/**
 * Validate the catalogue itself: shape, uniqueness, and group presence.
 *
 * Called once at startup so a malformed definition fails loudly instead of
 * silently never matching a request (access.md: "不带病运行").
 * 校验目录自身：格式、唯一性与必填分组。启动时调用一次，因此写错的定义会立刻响亮失败，
 * 而不是悄无声息地永不命中请求（access.md：「不带病运行」）。
 * @returns every problem found; an empty list means the catalogue is sound.
 */
export function validateCatalogue(): readonly string[] {
  const problems: string[] = []
  const seen = new Set<string>()
  for (const entry of PERMISSIONS) {
    if (!isPermissionCodeShape(entry.code)) problems.push(`权限码格式非法：${entry.code}`)
    if (seen.has(entry.code)) problems.push(`权限码重复：${entry.code}`)
    if (!PERMISSION_GROUPS.includes(entry.group)) problems.push(`权限分组非法：${entry.code}`)
    if (entry.nameZh.trim() === '' || entry.nameEn.trim() === '') problems.push(`权限缺少名称：${entry.code}`)
    seen.add(entry.code)
  }
  return problems
}

/**
 * List the codes that start with one prefix, for a resource's route map.
 * @param prefix - for example `dashboard.topic`.
 * @returns the matching codes.
 */
export function codesUnder(prefix: string): readonly string[] {
  return PERMISSIONS.map(entry => entry.code).filter(code => code.startsWith(`${prefix}.`))
}
