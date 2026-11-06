/**
 * The member reads: one profile and the caller's favourites.
 *
 * Two reads, one module: both answer "a member's slice of the site", both are
 * member-private enough that a refusal must keep its reason, and both are projections
 * the pages consume without knowing the envelope.
 *
 * 成员读取：一份资料与调用方的收藏。
 *
 * 两个读取、一个模块：两者都回答「成员在站点上的那一份」，都私有到拒绝必须保留原因，也都是页面无需认识信封即可消费的投影。
 *
 * @module @veren/forum-ui/client/api-member
 */

import { API_PREFIX, type ReadFailure } from './api.ts'

/** What one member read produced. 一次成员读取的结果。 */
export type MemberResult<T> =
  | { readonly ok: true, readonly data: T }
  | { readonly ok: false, readonly failure: ReadFailure }

/** One member as the profile route answers it. 资料路由答复的一位成员。 */
export interface MemberProfile {
  readonly id: string
  readonly username: string
  readonly nickname: string
  readonly score: number
  readonly level: number
  readonly topicCount: number
  readonly commentCount: number
  readonly followersCount: number
  readonly createTime: number
}

/** One favourite as the favourites route answers it. 收藏路由答复的一条收藏。 */
export interface FavoriteItem {
  readonly id: string
  readonly kind: 'topic' | 'article'
  readonly title: string
  readonly savedAt: number
  /** Whether the subject still exists; a deleted one shows but does not open. 主体是否还在；已删除的显示但不可打开。 */
  readonly available: boolean
}

/**
 * Read one member's profile.
 * 读一位成员的资料。
 * @param options - the fetch implementation and the member id.
 * @returns the profile, or the refusal.
 */
export async function fetchProfile(options: {
  readonly fetchImpl: typeof fetch
  readonly memberId: string
}): Promise<MemberResult<MemberProfile>> {
  return getJson(options, `${API_PREFIX}/user/${encodeURIComponent(options.memberId)}`)
}

/**
 * Read the caller's favourites.
 * 读调用方的收藏。
 * @param options - the fetch implementation.
 * @returns the favourites, or the refusal.
 */
export async function fetchFavorites(options: {
  readonly fetchImpl: typeof fetch
}): Promise<MemberResult<readonly FavoriteItem[]>> {
  const result = await getJson<readonly FavoriteItem[]>(options, `${API_PREFIX}/user/favorites`)
  return result.ok ? { ok: true, data: result.data } : result
}

/**
 * Read one envelope and keep the refusal's reason.
 * 读一个信封并保留拒绝的原因。
 * @param options - the fetch implementation.
 * @param path - the member path.
 * @returns the data, or the refusal.
 */
async function getJson<T>(
  options: { readonly fetchImpl: typeof fetch },
  path: string,
): Promise<MemberResult<T>> {
  try {
    const response = await options.fetchImpl(path, { headers: { accept: 'application/json' } })
    if (response.status === 401) return { ok: false, failure: 'notLogin' }
    if (response.status === 403) return { ok: false, failure: 'noPermission' }
    if (!response.ok) return { ok: false, failure: 'unexpected' }
    const envelope = await response.json() as { success: boolean, data?: T }
    if (envelope.success && envelope.data !== undefined) return { ok: true, data: envelope.data }
    return { ok: false, failure: 'unexpected' }
  } catch {
    return { ok: false, failure: 'network' }
  }
}
