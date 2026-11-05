/**
 * Shared account vocabulary: character counting, nickname bounds and redirect
 * safety.
 *
 * Split from the adapter so the profile validator and the adapter agree on one
 * definition of "how long is a nickname" — a member must not be able to register
 * under a legal nickname and then rename themselves to an illegal one.
 *
 * 共用的账号词汇：字符计数、昵称边界与回跳安全。
 *
 * 从适配层拆出来，使资料校验器与适配层共用同一个「昵称算多长」的定义——成员不能注册一个合法昵称、
 * 再改名成非法的。
 *
 * @module @veren/forum-account/vocabulary
 */

/** Shortest accepted nickname in Chinese. 中文昵称最短长度。 */
export const NICKNAME_MIN_ZH = 2
/** Longest accepted nickname in Chinese. 中文昵称最大长度。 */
export const NICKNAME_MAX_ZH = 12
/** Shortest accepted nickname in English. 英文昵称最短长度。 */
export const NICKNAME_MIN_EN = 2
/** Longest accepted nickname in English. 英文昵称最大长度。 */
export const NICKNAME_MAX_EN = 20

/**
 * Measure a string in user-perceived characters, so a four-character Chinese
 * nickname counts as four rather than twelve UTF-16 units.
 * 以用户感知的字符数度量字符串，因此四个汉字的昵称算四个而不是十二个 UTF-16 单元。
 * @param value - the string to measure.
 * @returns the number of code points.
 */
export function charCount(value: string): number {
  return [...value].length
}

/**
 * Whether a string contains any CJK ideograph, which selects the nickname bounds.
 * @param value - the nickname.
 * @returns true when at least one ideograph is present.
 */
export function hasCjk(value: string): boolean {
  return /[\u3400-\u9FFF]/u.test(value)
}

/**
 * Accept only an in-site redirect; anything else falls back to the home page,
 * so the post-login jump cannot be turned into an open redirect.
 * 只接受站内回跳地址；其余一律回落到首页，因此登录后的跳转不能被做成开放重定向。
 * @param redirect - the candidate path.
 * @returns a safe in-site path.
 */
export function safeRedirect(redirect: string | undefined): string {
  if (redirect === undefined) return '/'
  if (!redirect.startsWith('/') || redirect.startsWith('//')) return '/'
  return redirect
}
