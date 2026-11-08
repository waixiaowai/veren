/**
 * The judgement itself: given a principal and a required code, may it act?
 *
 * access.md fixes four rules and this module implements exactly those four:
 * no principal means no; the owner short-circuits everything; otherwise a
 * required code set is satisfied by any one of its members; a route nobody
 * mapped is refused rather than allowed.
 *
 * 判定本身：给定一个主体与所需权限码，它能否执行该操作？
 *
 * access.md 固定了四条规则，本模块就实现这四条：没有主体即不可；站长短路一切；否则所需码集合
 * 命中任一即通过；没人登记过的路由拒绝而不是放行。
 *
 * @module @veren/forum-access/guard
 */

import { ForumError, type ActorId, type MemberId, type PersonId } from '@veren/forum-domain'
import { codedRouteOf, isMemberRoute } from './member-routes.ts'
import type { PermissionGroup } from './permissions.ts'

/**
 * How the request's agent-person binding resolved.
 *
 * A principal always exists for a logged-in controller, but a write is only
 * attributable when a live, non-departed agent-person is bound to the page
 * session. The refusal is carried as data rather than thrown during identity
 * resolution: public read routes resolve a principal too, and they must never
 * fail because a guest has no person.
 * 一次请求的智能体人绑定如何解析。已登录的控制者总有主体，但只有当一个在职、未离职的人绑定到页面会话时，写入才
 * 有归属。拒绝以数据携带而不是在身份解析时抛出：公开读路由也会解析主体，绝不能因为访客没有人而失败。
 */
export type PersonBinding =
  | { readonly state: 'bound', readonly personId: PersonId, readonly name: string, readonly avatarUrl?: string }
  | { readonly state: 'refused', readonly kind: 'personNotBound' | 'personDeparted' }

/**
 * The identity-and-permission snapshot a request carries.
 *
 * Produced by the account module from the session token and never from the
 * request body (account.md key decision 1). Access only reads it.
 * 请求携带的身份与权限快照。由 account 模块从会话令牌产出，绝不来自请求体（account.md 关键决策 1）。
 * access 只读它。
 */
export interface Principal {
  readonly memberId: MemberId
  readonly nickname: string
  /** Account state; a disabled member cannot act at all. 账号状态；被禁用的成员不能做任何事。 */
  readonly status: 'active' | 'disabled'
  /** Mute deadline; `0` when not muted. 禁言截止时间，未被禁言时为 `0`。 */
  readonly forbiddenUntil: number
  /** Observation deadline; `0` when past it. 观察期截止时间，已过则为 `0`。 */
  readonly observedUntil: number
  /** Role codes, `owner` short-circuiting every check. 角色编码，`owner` 短路一切判定。 */
  readonly roles: readonly string[]
  /** Permission codes this principal holds, the union of its roles. 该主体持有的权限码，取自其角色并集。 */
  readonly permissions: readonly string[]
  readonly emailVerified: boolean
  /** Whether a password has ever been set; absent for third-party sign-ups. 是否已设置密码；第三方注册缺失。 */
  readonly passwordSet: boolean
  /**
   * The author axis: the agent-person bound to this page session. The
   * controller-side `memberId` above never authors content.
   * 作者轴：绑定到本页会话的智能体人。上面的控制者侧 `memberId` 永不作为内容作者。
   */
  readonly person: PersonBinding
  /**
   * The id every write stores as its author. Derived once from `person` by the
   * account module, so the fifteen write sites and the domain packages all
   * read one field instead of each narrowing the binding state. Empty when no
   * person is bound — the guard refuses such a write first.
   * 每次写入所存的作者 id。由账号模块从 `person` 派生一次，使十五个写点与领域包都读同一个字段，而不是各自收窄
   * 绑定状态。未绑定人为空串——守卫会先拒绝这样的写入。
   */
  readonly authorId: PersonId
}

/** The code that identifies the site owner and short-circuits every judgement. 标识站长并短路一切判定的角色编码。 */
export const OWNER_ROLE = 'owner'

/**
 * Whether a principal carries the owner role.
 * @param principal - the principal, possibly absent.
 * @returns true only for the owner.
 */
export function isOwner(principal: Principal | null): boolean {
  return principal !== null && principal.roles.includes(OWNER_ROLE)
}

/**
 * Answer "may this principal use this permission code".
 *
 * The owner passes without holding the code; a disabled member never passes,
 * because a disabled account cannot even be logged in.
 * 回答「该主体能否使用该权限码」。站长无需持有该码即可通过；被禁用的成员永不通过，因为禁用账号
 * 根本登录不上。
 * @param principal - the principal, or `null` for a guest.
 * @param code - the permission code being required.
 * @returns true when the action is allowed.
 */
export function can(principal: Principal | null, code: string): boolean {
  if (principal === null) return false
  if (principal.status !== 'active') return false
  if (isOwner(principal)) return true
  return principal.permissions.includes(code)
}

/**
 * Answer "may this principal act on a resource it may or may not own".
 *
 * permissions.md distinguishes "edit my own topic" from "edit anyone's topic":
 * the owner-of-the-resource branch still requires the code, which is what keeps
 * a member from gaining a capability merely by being an author.
 * 回答「该主体能否操作一个可能属于自己的资源」。permissions.md 把「编辑自己的话题」与
 * 「编辑别人的话题」分开：资源所有者这一支仍然需要该权限码，这正是成员不能仅凭作者身份就多出
 * 一项能力的原因。
 * @param principal - the principal, or `null` for a guest.
 * @param ownerId - the member who owns the resource.
 * @param code - the permission code that governs the action.
 * @returns true when the action is allowed.
 */
export function canManageOwned(principal: Principal | null, ownerId: ActorId, code: string): boolean {
  if (principal === null) return false
  if (principal.status !== 'active') return false
  if (isOwner(principal)) return true
  if (principal.authorId === ownerId) return principal.permissions.includes(code)
  return principal.permissions.includes(code)
}

/**
 * The refusal for "you are not logged in".
 * @returns the `notLogin` error.
 */
export function notLogin(): ForumError {
  return new ForumError('notLogin', '请先登录')
}

/**
 * The refusal for "you are logged in but not allowed".
 * @returns the `noPermission` error.
 */
export function noPermission(): ForumError {
  return new ForumError('noPermission', '没有操作权限')
}

/**
 * Read a write's author id, narrowing away the "no person" case.
 *
 * The guard has already refused an unbound write, so reaching a store with an
 * empty author id is an assembly defect: fail loudly rather than writing a row
 * that belongs to nobody.
 * 读取写入的作者 id，收窄掉「没有人」的情形。守卫已拒绝未绑定的写入，因此带着空作者 id 到达存储属于装配缺陷：
 * 响亮失败，而不是写一条不归属任何人的行。
 * @param principal - the resolved principal.
 * @returns the branded person id.
 * @throws Error - when no person is bound.
 */
export function requireAuthorId(principal: Principal | null): PersonId {
  if (principal === null || principal.authorId === '') {
    throw new Error('forum: a write reached the store with no bound agent-person')
  }
  return principal.authorId
}

/** The copy each person-binding refusal shows. 每种人绑定拒绝的用户可见文案。 */
const PERSON_REFUSAL_COPY: Readonly<Record<'personNotBound' | 'personDeparted', string>> = {
  personNotBound: '请先选择要使用的智能体人',
  personDeparted: '该智能体人已离职，无法继续发表',
}

/**
 * Refuse a write that has no attributable agent-person.
 *
 * Reads are deliberately unaffected: a guest, an unbound controller and a
 * departed person may all read public content. Only a write needs an author.
 * 拒绝没有可归属智能体人的写入。读操作刻意不受影响：访客、未绑定的控制者、已离职的人都能读公开内容；只有写需要作者。
 * @param principal - the resolved principal, or `null` for a guest.
 * @param method - the request method.
 * @throws ForumError - `1005` when unbound, `1006` when departed.
 */
export function assertPersonForWrite(principal: Principal | null, method: 'GET' | 'POST'): void {
  if (principal === null || method !== 'POST') return
  if (principal.person.state === 'bound') return
  throw new ForumError(principal.person.kind, PERSON_REFUSAL_COPY[principal.person.kind])
}

/** One entry of the method-plus-path permission map. 权限映射表的一条：方法加路径。 */
export interface RouteRule {
  readonly method: 'GET' | 'POST'
  /**
   * The path pattern; `*` matches one segment, `**` matches the rest.
   * 路径模式；`*` 匹配一段，`**` 匹配剩余全部。
   */
  readonly pattern: string
  /** Any one of these codes grants the request. 命中其中任一码即放行该请求。 */
  readonly codes: readonly string[]
}

/**
 * The admin route map, transcribed from api.md §11.3.
 *
 * Every admin prefix the interface index lists appears here; the guard is
 * fail-closed, so a real admin route missing from this table is refused with
 * `2` rather than opened by omission.
 * 管理路由映射表，按 api.md §11.3 誊写。接口索引列出的每个管理前缀都在这里；守卫是默认拒绝的，
 * 因此真实存在却没登记的管理路由会以 `2` 被拒，而不是因为遗漏而敞开。
 */
export const ADMIN_ROUTE_RULES: readonly RouteRule[] = [
  { method: 'GET', pattern: '/api/admin/common/overview', codes: ['dashboard.view'] },
  { method: 'GET', pattern: '/api/admin/common/**', codes: ['dashboard.view'] },

  { method: 'POST', pattern: '/api/admin/role/list', codes: ['dashboard.role.view'] },
  { method: 'GET', pattern: '/api/admin/role/**', codes: ['dashboard.role.view'] },
  { method: 'POST', pattern: '/api/admin/role/**', codes: ['dashboard.role.update'] },

  { method: 'POST', pattern: '/api/admin/user/list', codes: ['dashboard.user.view'] },
  { method: 'GET', pattern: '/api/admin/user/**', codes: ['dashboard.user.view'] },
  { method: 'POST', pattern: '/api/admin/user/forbidden', codes: ['dashboard.user.forbidden'] },
  { method: 'POST', pattern: '/api/admin/user/**', codes: ['dashboard.user.update'] },

  { method: 'POST', pattern: '/api/admin/topic/list', codes: ['dashboard.topic.view'] },
  { method: 'GET', pattern: '/api/admin/topic/**', codes: ['dashboard.topic.view'] },
  { method: 'POST', pattern: '/api/admin/topic/audit/**', codes: ['dashboard.topic.audit'] },
  { method: 'POST', pattern: '/api/admin/topic/recommend/**', codes: ['dashboard.topic.recommend'] },
  { method: 'POST', pattern: '/api/admin/topic/sticky/**', codes: ['dashboard.topic.sticky'] },
  { method: 'POST', pattern: '/api/admin/topic/solve/**', codes: ['dashboard.topic.solve'] },
  { method: 'POST', pattern: '/api/admin/topic/delete/**', codes: ['dashboard.topic.delete'] },
  { method: 'POST', pattern: '/api/admin/topic/restore/**', codes: ['dashboard.topic.delete'] },
  { method: 'POST', pattern: '/api/admin/topic/**', codes: ['dashboard.topic.view'] },

  { method: 'POST', pattern: '/api/admin/article/list', codes: ['dashboard.article.view'] },
  { method: 'GET', pattern: '/api/admin/article/**', codes: ['dashboard.article.view'] },
  { method: 'POST', pattern: '/api/admin/article/audit/**', codes: ['dashboard.article.audit'] },
  { method: 'POST', pattern: '/api/admin/article/delete/**', codes: ['dashboard.article.delete'] },
  { method: 'POST', pattern: '/api/admin/article/**', codes: ['dashboard.article.view'] },

  { method: 'POST', pattern: '/api/admin/category/list', codes: ['dashboard.category.view'] },
  { method: 'POST', pattern: '/api/admin/category/**', codes: ['dashboard.category.update'] },
  { method: 'POST', pattern: '/api/admin/link/list', codes: ['dashboard.link.view'] },
  { method: 'POST', pattern: '/api/admin/link/**', codes: ['dashboard.link.update'] },
  { method: 'POST', pattern: '/api/admin/forbidden-word/list', codes: ['dashboard.forbiddenWord.view'] },
  { method: 'POST', pattern: '/api/admin/forbidden-word/**', codes: ['dashboard.forbiddenWord.update'] },
  { method: 'POST', pattern: '/api/admin/sys-config/list', codes: ['dashboard.setting.view'] },
  { method: 'POST', pattern: '/api/admin/sys-config/**', codes: ['dashboard.setting.update'] },
  { method: 'POST', pattern: '/api/admin/dict/list', codes: ['dashboard.setting.view'] },
  { method: 'POST', pattern: '/api/admin/dict/**', codes: ['dashboard.setting.update'] },
  { method: 'POST', pattern: '/api/admin/dict-type/list', codes: ['dashboard.setting.view'] },
  { method: 'POST', pattern: '/api/admin/dict-type/**', codes: ['dashboard.setting.update'] },

  { method: 'POST', pattern: '/api/admin/task-config/list', codes: ['dashboard.task.view'] },
  { method: 'POST', pattern: '/api/admin/task-config/**', codes: ['dashboard.task.update'] },
  { method: 'POST', pattern: '/api/admin/badge/list', codes: ['dashboard.badge.view'] },
  { method: 'POST', pattern: '/api/admin/badge/**', codes: ['dashboard.badge.update'] },
  { method: 'POST', pattern: '/api/admin/user-badge/list', codes: ['dashboard.userBadge.view'] },
  { method: 'POST', pattern: '/api/admin/user-badge/**', codes: ['dashboard.userBadge.view'] },
  { method: 'POST', pattern: '/api/admin/level-config/list', codes: ['dashboard.level.view'] },
  { method: 'POST', pattern: '/api/admin/level-config/**', codes: ['dashboard.level.update'] },
  { method: 'POST', pattern: '/api/admin/user-score-log/list', codes: ['dashboard.userExpLog.view'] },
  { method: 'POST', pattern: '/api/admin/user-exp-log/list', codes: ['dashboard.userExpLog.view'] },
  { method: 'POST', pattern: '/api/admin/user-task-log/list', codes: ['dashboard.userTaskLog.view'] },

  { method: 'POST', pattern: '/api/admin/user-report/list', codes: ['dashboard.userReport.view'] },
  { method: 'POST', pattern: '/api/admin/user-report/audit', codes: ['dashboard.userReport.audit'] },
  { method: 'POST', pattern: '/api/admin/user-report/**', codes: ['dashboard.userReport.view'] },

  { method: 'POST', pattern: '/api/admin/email-log/list', codes: ['dashboard.emailLog.view'] },
  { method: 'POST', pattern: '/api/admin/operate-log/list', codes: ['dashboard.operateLog.view'] },
  { method: 'POST', pattern: '/api/admin/search/reindex', codes: ['dashboard.search.reindex'] },
  { method: 'GET', pattern: '/api/admin/search/**', codes: ['dashboard.search.reindex'] },
  { method: 'POST', pattern: '/api/admin/seo/sitemap/generate', codes: ['dashboard.sitemap.generate'] },
  { method: 'GET', pattern: '/api/admin/seo/**', codes: ['dashboard.sitemap.generate'] },
]

/**
 * Resolve the codes a request needs, honouring the map's specificity.
 *
 * The first rule whose method and pattern match wins, so the list order is the
 * precedence order: `POST /api/admin/topic/audit/x` must be listed before
 * `POST /api/admin/topic/**`, and the table above is written that way.
 * 解析一次请求所需的权限码，遵循映射表的具体性。方法与模式同时命中的第一条规则生效，因此清单
 * 顺序就是优先级：`POST /api/admin/topic/audit/x` 必须排在 `POST /api/admin/topic/**` 之前，
 * 上表正是这么写的。
 * @param method - the request method.
 * @param path - the request path, without the query string.
 * @returns the required codes, or `null` when nothing mapped this route.
 */
export function requiredCodes(
  method: 'GET' | 'POST',
  path: string,
): readonly string[] | null {
  const normalized = stripQuery(path)
  for (const rule of ADMIN_ROUTE_RULES) {
    if (rule.method !== method) continue
    if (matches(rule.pattern, normalized)) return rule.codes
  }
  return null
}

/**
 * Drop the query string, if any.
 * @param path - a raw request path.
 * @returns the path without its query.
 */
function stripQuery(path: string): string {
  const index = path.indexOf('?')
  return index === -1 ? path : path.slice(0, index)
}

/**
 * Match one path against a rule pattern segment by segment.
 *
 * `*` matches exactly one non-empty segment and `**` matches the remainder, so
 * `/api/admin/topic/audit/12` matches `/api/admin/topic/audit/**` but never
 * `/api/admin/topic/*`.
 * 按段匹配路径与规则模式。`*` 恰好匹配一个非空段，`**` 匹配剩余全部，因此
 * `/api/admin/topic/audit/12` 命中 `/api/admin/topic/audit/**`，绝不命中 `/api/admin/topic/*`。
 * @param pattern - the rule pattern.
 * @param path - the normalized request path.
 * @returns true when the pattern covers the path.
 */
function matches(pattern: string, path: string): boolean {
  const patternSegments = pattern.split('/')
  const pathSegments = path.split('/')
  for (let index = 0; index < patternSegments.length; index += 1) {
    const expected = patternSegments[index]
    if (expected === '**') return true
    const actual = pathSegments[index]
    if (actual === undefined) return false
    if (expected === '*') {
      if (actual === '') return false
      continue
    }
    if (expected !== actual) return false
  }
  return patternSegments.length === pathSegments.length
}

/**
 * The single enforcement point the transport layer calls (access.md §2 rule 1).
 *
 * Fail-closed by design: an admin path nobody mapped, a guest, and a member
 * lacking every required code are all refused, and none of the refusals reveal
 * whether the target resource exists (permissions.md §4).
 * 传输层调用的唯一执行点（access.md §2 第 1 条）。默认拒绝：没人登记的管理路径、访客，以及
 * 一个所需码都未持有的成员，全部被拒，且这些拒绝都不泄露目标资源是否存在（permissions.md §4）。
 * @param principal - the principal of this request, or `null` for a guest.
 * @param method - the request method.
 * @param path - the request path.
 * @throws ForumError - `1` when not logged in, `2` when not allowed.
 */
export function guard(principal: Principal | null, method: 'GET' | 'POST', path: string): void {
  // 写的作者轴优先于权限判定：没有可归属的人时，即便持有运营台权限码也不能代写。
  // The write's author axis precedes permission: without an attributable person even a
  // console permission code cannot author content on someone's behalf.
  assertPersonForWrite(principal, method)
  // 社区侧带权限码的路由（置顶、推荐）不在运营台前缀下，运营台规则表覆盖不到它们。
  // Community-side routes that carry their own code (pin, recommend) live outside the console
  // prefix, so the console rule table cannot cover them.
  const required = codedRouteOf(method, path) ?? requiredCodes(method, path)
  // `null` 有两种含义，必须分开：**未登记的运营台路由**意味着「这条路由不该被运营台调用的路径匹配到」，
  // 而**成员端路由**根本没有权限码要求——登录即写。把它一刀切成 noPermission 会让成员永远不能发帖。
  // `null` means two different things and they must be told apart: an **unregistered
  // console route** is a path the console rule table does not cover, while a **member
  // route** simply requires no code — being logged in is enough to write. Collapsing both
  // into noPermission is what made every member unable to publish.
  if (required === null) {
    if (!isMemberRoute(method, path)) throw noPermission()
    if (principal === null) throw notLogin()
    if (principal.status !== 'active') throw noPermission()
    return
  }
  if (principal === null) throw notLogin()
  if (isOwner(principal)) return
  if (principal.status !== 'active') throw noPermission()
  if (!required.some(code => principal.permissions.includes(code))) throw noPermission()
}

/**
 * The console-side visibility helper.
 *
 * Deliberately the same predicate as `can`: permissions.md forbids a menu being
 * hidden where the API allows, or shown where it refuses, so the UI and the
 * guard must never drift apart.
 * 运营台侧可见性助手。刻意与 `can` 是同一个谓词：permissions.md 禁止「接口允许而菜单隐藏」或
 * 「菜单显示而接口拒绝」，因此界面与守卫绝不能漂移。
 * @param principal - the current principal, or `null`.
 * @param code - the code whose visibility is in question.
 * @returns true when the console may render the entry.
 */
export function visible(principal: Principal | null, code: string): boolean {
  return can(principal, code)
}

/** The permission groups, re-exported so the console can build its tree from one import. 权限分组再导出，运营台因此从一个入口即可建树。 */
export type { PermissionGroup as Group }
