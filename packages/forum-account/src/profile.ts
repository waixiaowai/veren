/**
 * Profile maintenance: the fields a member may change about themselves.
 *
 * account.md §2 lists nickname, avatar, home page, description, gender, birthday
 * and the profile background; the nickname follows the same language-dependent
 * bounds registration enforces, so a member cannot register a legal nickname and
 * then rename themselves to an illegal one.
 *
 * 资料维护：成员可以修改的自身字段。
 *
 * account.md §2 列出昵称、头像、主页、描述、性别、生日与个人中心背景图；昵称沿用注册时的
 * 语言相关长度边界，因此成员不可能注册一个合法昵称、再把自己改成非法的。
 *
 * @module @veren/forum-account/profile
 */

import { domainError, GENDERS, type Gender, type MemberRecord } from '@veren/forum-domain'
import {
  charCount, hasCjk, NICKNAME_MAX_EN, NICKNAME_MAX_ZH, NICKNAME_MIN_EN, NICKNAME_MIN_ZH,
} from './vocabulary.ts'

/** The fields of a profile a member may edit. 成员可编辑的资料字段。 */
export interface ProfilePatch {
  readonly nickname?: string | undefined
  readonly avatar?: string | undefined
  readonly homePage?: string | undefined
  readonly description?: string | undefined
  readonly gender?: Gender | undefined
  readonly birthday?: number | undefined
  readonly backgroundImage?: string | undefined
}

/** Longest accepted home page URL. 主页链接最大长度。 */
export const HOME_PAGE_MAX_CHARS = 1024
/** Longest accepted description. 简介最大长度。 */
export const DESCRIPTION_MAX_CHARS = 500
/** Longest accepted avatar URL. 头像地址最大长度。 */
export const AVATAR_MAX_CHARS = 1024

/**
 * Validate a profile patch, field by field, and refuse before writing anything.
 *
 * Only the fields present in the patch are checked, so a member editing their
 * avatar is never blocked by a birthday they never filled in.
 * 逐字段校验资料补丁，并在写入任何东西之前拒绝。只检查补丁里出现的字段，因此只改头像的成员
 * 不会被一个从未填写的生日卡住。
 * @param patch - the proposed change.
 * @throws ForumError - generic, naming the offending field.
 */
export function validateProfilePatch(patch: ProfilePatch): void {
  if (patch.nickname !== undefined) validateNickname(patch.nickname)
  if (patch.avatar !== undefined && patch.avatar.length > AVATAR_MAX_CHARS) {
    throw domainError(`头像地址不得超过 ${AVATAR_MAX_CHARS} 字符`, { field: 'avatar' })
  }
  if (patch.description !== undefined && charCount(patch.description) > DESCRIPTION_MAX_CHARS) {
    throw domainError(`个人简介不得超过 ${DESCRIPTION_MAX_CHARS} 字符`, { field: 'description' })
  }
  if (patch.homePage !== undefined) validateHomePage(patch.homePage)
  if (patch.gender !== undefined && !GENDERS.includes(patch.gender)) {
    throw domainError('性别取值非法', { field: 'gender' })
  }
  if (patch.birthday !== undefined && patch.birthday > Date.now()) {
    throw domainError('生日不能晚于当前时间', { field: 'birthday' })
  }
}

/**
 * Enforce the language-dependent nickname bounds shared with registration.
 * @param nickname - the display name.
 */
function validateNickname(nickname: string): void {
  const length = charCount(nickname)
  const cjk = hasCjk(nickname)
  const min = cjk ? NICKNAME_MIN_ZH : NICKNAME_MIN_EN
  const max = cjk ? NICKNAME_MAX_ZH : NICKNAME_MAX_EN
  if (length < min || length > max) throw domainError(`昵称长度应为 ${min}–${max} 个字符`, { field: 'nickname' })
}

/**
 * A home page must be empty, an https URL, or an in-site path.
 * @param homePage - the proposed link.
 */
function validateHomePage(homePage: string): void {
  if (homePage === '') return
  if (homePage.length > HOME_PAGE_MAX_CHARS) {
    throw domainError(`个人主页链接不得超过 ${HOME_PAGE_MAX_CHARS} 字符`, { field: 'homePage' })
  }
  if (!homePage.startsWith('https://') && !homePage.startsWith('/')) {
    throw domainError('个人主页链接必须以 https:// 或 / 开头', { field: 'homePage' })
  }
}

/**
 * Apply a validated patch to a member record, keeping the fields it omits.
 * @param member - the stored member.
 * @param patch - the validated change.
 * @returns the next record, ready to be written.
 */
export function applyProfilePatch(member: MemberRecord, patch: ProfilePatch): MemberRecord {
  return {
    ...member,
    ...(patch.nickname === undefined ? {} : { nickname: patch.nickname }),
    ...(patch.avatar === undefined ? {} : { avatar: patch.avatar }),
    ...(patch.homePage === undefined ? {} : { homePage: patch.homePage }),
    ...(patch.description === undefined ? {} : { description: patch.description }),
    ...(patch.gender === undefined ? {} : { gender: patch.gender }),
    ...(patch.birthday === undefined ? {} : { birthday: patch.birthday }),
    ...(patch.backgroundImage === undefined ? {} : { backgroundImage: patch.backgroundImage }),
  }
}
