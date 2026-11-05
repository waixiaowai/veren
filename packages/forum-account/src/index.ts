/**
 * The account module: identity resolution and write eligibility.
 *
 * Identity itself belongs to `@veren/auth-core` — registration, sign-in, session
 * tokens, mailbox verification and password reset are its endpoints. This module
 * answers the two questions the rest of the forum actually asks: *who is this
 * request* (`resolvePrincipal`) and *may that member write right now*
 * (`assertWritable`). It does not decide whether a role opens a console page
 * (that is access) and does not decide whether content is public (that is
 * publish and trust).
 *
 * 账号模块：身份解析与写入资格。
 *
 * 身份本身归 `@veren/auth-core`——注册、登录、会话令牌、邮箱验证与找回密码都是它的端点。本模块回答
 * 论坛其余部分真正会问的两个问题：**这次请求是谁**（`resolvePrincipal`）与**该成员此刻能否写入**
 * （`assertWritable`）。它不决定某个角色能否进入运营台页面（那是 access），也不决定内容是否公开
 * （那是 publish 与 trust）。
 *
 * @module @veren/forum-account
 */

export type {
  AccountDeps, AuthGateway, AuthUser, MemberProfileStore, RoleSeam,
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

export {
  ensureProfile, memberIdOf, principalFor, resolvePrincipal, updateProfile,
} from './adapter.ts'
