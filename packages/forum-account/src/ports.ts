/**
 * The account module's ports: what it needs from auth-core, from storage, and
 * from the rest of the site, expressed as narrow interfaces.
 *
 * Since the site delegates identity to `@veren/auth-core`, this module no longer
 * owns a mailbox, a password digest or a token: it reads auth-core's user row,
 * joins it with the forum's own member profile, and asks the role tables what
 * that member may do. Every seam below is a function the host supplies, so this
 * module never imports Cordis and stays testable with plain objects.
 *
 * 账号模块的端口：对 auth-core、对存储、对站点其余部分的依赖，以窄接口表达。
 *
 * 由于站点把身份交给 `@veren/auth-core`，本模块不再持有邮箱、密码摘要或令牌：它读取 auth-core 的
 * user 行，与论坛自己的成员资料关联，再问角色表该成员能做什么。下面每个接缝都是宿主提供的函数，
 * 因此本模块不引 Cordis，用普通对象即可测试。
 *
 * @module @veren/forum-account/ports
 */

import type { PersonBinding } from '@veren/forum-access'
import type { MemberId, MemberRecord } from '@veren/forum-domain'

/**
 * The slice of an auth-core user row this module reads.
 *
 * Deliberately a structural subset rather than an import of auth-core's type:
 * the adapter can be handed a row from the HTTP path, an embedded call, or a
 * test double without any of them having to construct the exact row class.
 * 本模块读取的 auth-core user 行切片。刻意是结构子集而不是导入 auth-core 的类型：适配器可以接收来自
 * HTTP 路径、内嵌调用或测试替身的行，而它们都不必构造完全一致的行类型。
 */
export interface AuthUser {
  /** auth-core's user id; the forum member id is derived from it. auth-core 的 user 编号；论坛成员编号由它派生。 */
  readonly id: string
  readonly name: string
  readonly email: string
  readonly emailVerified: boolean
  /** Profile image URL, when auth-core has one. 资料图地址，auth-core 有时才有。 */
  readonly image?: string | null | undefined
}

/**
 * The forum-side member profile that augments an auth-core user.
 *
 * auth-core owns identity (who you are, how you sign in); this record owns the
 * community-facing profile and the counters the forum increments.
 * 补充 auth-core user 的论坛侧成员资料。auth-core 拥有身份（你是谁、怎么登录）；本记录拥有面向社区的
 * 资料与论坛自行累加的计数。
 */
export interface MemberProfileStore {
  /** Find a profile by member id. 按成员编号查找资料。 */
  find(memberId: MemberId): Promise<MemberRecord | undefined>
  /** Insert a profile for a freshly registered auth-core user. 为刚注册的 auth-core 用户插入资料。 */
  insert(profile: MemberRecord): Promise<MemberRecord>
  /** Update a profile's mutable fields. 更新资料的可变字段。 */
  update(memberId: MemberId, patch: Partial<MemberRecord>): Promise<MemberRecord>
  /** Find a profile by the nickname it displays. 按显示昵称查找资料。 */
  findByNickname(nickname: string): Promise<MemberRecord | undefined>
}

/** The seam onto auth-core, reduced to the reads this module performs. auth-core 接缝，收窄为本模块执行的读取。 */
export interface AuthGateway {
  /**
   * Resolve the user behind a request's session, or `null` when unauthenticated.
   * @param headers - the incoming request headers, carrying the session cookie.
   * @returns the auth-core user, or `null`.
   */
  userOf(headers: Headers): Promise<AuthUser | null>
}

/** The seam onto the role tables. 角色表接缝。 */
export interface RoleSeam {
  /**
   * Resolve the role codes and permission codes a member currently holds.
   * @param memberId - the member whose grants are wanted.
   * @returns the codes, already filtered to active roles.
   */
  grants(memberId: MemberId): Promise<{ readonly roles: readonly string[]; readonly permissions: readonly string[] }>
}

/**
 * The seam onto the agent-person roster.
 *
 * Kept as a plain function so this module never imports Cordis or the plugin's
 * types: the host answers the question from `AgentPersonToken.personOf`.
 * 通向智能体人名册的接缝。保持普通函数，使本模块绝不引入 Cordis 或插件类型：宿主经
 * `AgentPersonToken.personOf` 回答这个问题。
 */
export interface PersonSeam {
  /**
   * Resolve the agent-person bound to this request's page session.
   * @param headers - the incoming headers, carrying `x-forum-session-id`.
   * @returns the binding state, never a thrown refusal.
   */
  personOf(headers: Headers): Promise<PersonBinding>
}

/** Everything the account module needs to assemble a principal. 账号模块组装主体所需的全部依赖。 */
export interface AccountDeps {
  readonly auth: AuthGateway
  readonly profiles: MemberProfileStore
  readonly roles: RoleSeam
  /** The agent-person roster seam. 智能体人名册接缝。 */
  readonly persons: PersonSeam
  /** Current epoch milliseconds. 当前毫秒时间戳。 */
  readonly now: () => number
}
