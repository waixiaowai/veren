/**
 * The account module: it turns an auth-core session into a forum principal and
 * answers whether that principal may write right now.
 *
 * account.md gives this module two jobs — "确立身份并为每次请求给出可判定的
 * 主体，并回答你现在是否还能写入" — and both are now split cleanly. Establishing
 * identity is auth-core's (`/sign-in/email`, `/get-session`, `/sign-out`); this
 * module only maps the resolved user onto the forum's profile, roles and
 * permission codes, then applies the site's write-eligibility rules.
 *
 * 账号模块：把 auth-core 的会话变成论坛主体，并回答该主体此刻能否写入。
 *
 * account.md 给本模块两件事——「确立身份并为每次请求给出可判定的主体，并回答你现在是否还能写入」——
 * 现在两者都被干净地拆开。确立身份是 auth-core 的事（`/sign-in/email`、`/get-session`、
 * `/sign-out`）；本模块只把已解析的用户映射到论坛的资料、角色与权限码，然后施加站点的写入资格规则。
 *
 * @module @veren/forum-account
 */

import type { Principal } from '@veren/forum-access'
import type { ConfigService } from '@veren/forum-config'
import { asMemberId, asPersonId, domainError, type MemberId, type MemberRecord } from '@veren/forum-domain'
import { observationDeadline } from './eligibility.ts'
import type { AccountDeps, AuthUser } from './ports.ts'
import { applyProfilePatch, validateProfilePatch, type ProfilePatch } from './profile.ts'

export type {
  AccountDeps, AuthGateway, AuthUser, MemberProfileStore, PersonSeam, RoleSeam,
} from './ports.ts'

export {
  assertMailboxVerified, assertWritable, isMuted, observationDeadline,
} from './eligibility.ts'

export type { ProfilePatch } from './profile.ts'
export {
  applyProfilePatch, AVATAR_MAX_CHARS, DESCRIPTION_MAX_CHARS, HOME_PAGE_MAX_CHARS,
  validateProfilePatch,
} from './profile.ts'

export {
  charCount, hasCjk, NICKNAME_MAX_EN, NICKNAME_MAX_ZH, NICKNAME_MIN_EN, NICKNAME_MIN_ZH,
  safeRedirect,
} from './vocabulary.ts'

/**
 * Derive the forum member id from an auth-core user id.
 *
 * One direction only: the forum never mints an identity auth-core has not
 * issued, so a request body cannot name a member the session did not resolve.
 * 由 auth-core 的 user 编号派生论坛成员编号。只有这一个方向：论坛绝不制造 auth-core 没有签发的身份，
 * 因此请求体无法指定一个会话并未解析出的成员。
 * @param userId - the auth-core user id.
 * @returns the branded member id.
 */
export function memberIdOf(userId: string): MemberId {
  return asMemberId(`u_${userId}`)
}

/**
 * Build the forum profile for a user auth-core has just registered.
 *
 * Called once per new account; a profile that already exists is returned as-is
 * so a repeated sign-up callback cannot reset someone's counters.
 * 为 auth-core 刚注册的用户构建论坛资料。每个新账号调用一次；已存在的资料原样返回，因此重复的注册
 * 回调不会把某人的计数清零。
 * @param deps - the account dependencies.
 * @param user - the auth-core user.
 * @param nickname - the display name chosen at registration.
 * @returns the stored profile.
 */
export async function ensureProfile(
  deps: AccountDeps,
  user: AuthUser,
  nickname: string,
): Promise<MemberRecord> {
  const memberId = memberIdOf(user.id)
  const existing = await deps.profiles.find(memberId)
  if (existing !== undefined) return existing
  return deps.profiles.insert({
    id: memberId,
    username: user.name,
    email: user.email,
    emailVerified: user.emailVerified,
    nickname,
    ...(user.image === null || user.image === undefined ? {} : { avatar: user.image }),
    score: 0,
    exp: 0,
    level: 1,
    status: 'active',
    topicCount: 0,
    commentCount: 0,
    followCount: 0,
    fansCount: 0,
    roles: [],
    forbiddenUntil: 0,
    createTime: deps.now(),
  })
}

/**
 * Build the principal snapshot a request carries.
 *
 * Every field comes from the resolved auth-core user plus the forum profile plus
 * the role seam; nothing comes from the request body (account.md key decision 1).
 * 构建请求携带的主体快照。每个字段都来自已解析的 auth-core 用户加论坛资料加角色接缝，没有一项来自
 * 请求体（account.md 关键决策 1）。
 * @param deps - the account dependencies.
 * @param user - the resolved auth-core user.
 * @param observeSeconds - the configured observation window.
 * @param headers - the request headers, passed to the person seam.
 * @returns the principal, with a profile created on demand.
 */
export async function principalFor(
  deps: AccountDeps,
  user: AuthUser,
  observeSeconds: number,
  headers: Headers,
): Promise<Principal> {
  const memberId = memberIdOf(user.id)
  const profile = await ensureProfile(deps, user, user.name)
  const grants = await deps.roles.grants(memberId)
  // The author axis comes from the agent-person roster, never from the
  // controller-side user or from a request body.
  // 作者轴来自智能体人名册，绝不来自控制者侧用户或请求体。
  const person = await deps.persons.personOf(headers)
  return {
    memberId,
    nickname: profile.nickname,
    status: profile.status,
    forbiddenUntil: profile.forbiddenUntil,
    observedUntil: observationDeadline(profile.createTime, observeSeconds, deps.now()),
    roles: grants.roles,
    permissions: grants.permissions,
    emailVerified: user.emailVerified,
    // auth-core owns the credential; a user that exists has a way back in.
    // 凭据归 auth-core 所有；存在的用户必然有回归途径。
    passwordSet: true,
    person,
    // An empty person id only ever appears on a principal that will not write:
    // `guard` refuses an unbound write before any store is reached, and a read
    // never consults this field. Keeping the type non-nullable spares fifteen
    // write sites a narrowing they cannot meaningfully act on.
    // 空 person id 只会出现在不会写入的主体上：`guard` 在触及存储之前拒绝未绑定的写入，而读操作从不看这个字段。
    // 保持类型非空，省去十五个写点一次它们无法有意义地处理的收窄。
    authorId: person.state === 'bound' ? person.personId : asPersonId(''),
  }
}

/**
 * Resolve the principal of one request, or `null` when unauthenticated.
 *
 * The one entry every writing module calls before doing anything else.
 * 解析一次请求的主体，未登录时返回 `null`。每个写入模块在做任何事之前调用的唯一入口。
 * @param deps - the account dependencies.
 * @param config - the configuration service, read for the observation window.
 * @param headers - the request headers carrying the session cookie.
 * @returns the principal, or `null`.
 */
export async function resolvePrincipal(
  deps: AccountDeps,
  config: ConfigService,
  headers: Headers,
): Promise<Principal | null> {
  const user = await deps.auth.userOf(headers)
  if (user === null) return null
  const snapshot = await config.snapshot()
  return principalFor(deps, user, snapshot.publish.observeSeconds, headers)
}

/**
 * Change a profile after validating the patch.
 * @param deps - the account dependencies.
 * @param memberId - whose profile changes.
 * @param patch - the proposed change.
 * @returns the updated profile.
 * @throws ForumError - generic, naming the offending field.
 */
export async function updateProfile(
  deps: AccountDeps,
  memberId: MemberId,
  patch: ProfilePatch,
): Promise<MemberRecord> {
  validateProfilePatch(patch)
  const current = await deps.profiles.find(memberId)
  if (current === undefined) throw domainError('成员不存在')
  return deps.profiles.update(memberId, applyProfilePatch(current, patch))
}
