/**
 * Studio shared licences: a member may share a licence they own with their studio, and
 * every current member's runs may then use that exact plugin version. Sharing never
 * becomes a personal permanent licence — the effective list keeps its studio provenance,
 * and leaving the studio or revoking the grant drops it from new runs while history stays
 * unchanged.
 *
 * 工作室共享授权：成员可把归自己所有的授权共享给工作室，之后每位在岗成员的运行都能使用该确切插件版本。共享
 * 绝不变成个人永久授权——生效列表保留工作室来源；离开工作室或撤销授权后新运行不再包含它，历史记录不变。
 *
 * @module @veren/game-domain/plugin-studio
 */

/** Where one shared licence came from. 一份共享授权的来源。 */
export interface SharedLicenseOrigin {
  readonly studioId: string
  /** The `game_studio_license` row id. `game_studio_license` 行 id。 */
  readonly grantId: string
  /** The personal licence the grant was shared from. 该共享来源的个人授权。 */
  readonly sourceLicenseId: string
}

/** One studio licence grant row. 一行工作室授权共享记录。 */
export interface StudioLicenseGrant {
  readonly id: string
  readonly studioId: string
  readonly offerName: string
  readonly version: string
  /** The personal licence this grant was shared from. 该共享来源的个人授权。 */
  readonly sourceLicenseId: string
  /** The person who shared it. 发起共享的人。 */
  readonly grantedBy: string
  readonly status: 'active' | 'revoked'
  readonly createTime: number
  readonly updateTime: number
}

/** One current studio membership row. 一行当前工作室成员关系。 */
export interface StudioMembership {
  readonly studioId: string
  readonly personId: string
}

/** One licence a member may use through a studio, with its provenance. 成员可经工作室使用的一份授权及其来源。 */
export interface EffectiveStudioLicense {
  readonly offerName: string
  readonly version: string
  readonly sharedFrom: SharedLicenseOrigin
}

/**
 * The active studio grants one person may use, deduplicated by offer and version.
 * A grant counts only when it is active and the person currently belongs to its studio;
 * leaving the studio therefore removes it from the next run immediately.
 * 一个人可使用的、仍生效的工作室授权，按商品与版本去重。授权必须仍为 active 且此人当前属于该工作室；
 * 因此离开工作室会让它立即从下一次运行中消失。
 * @param personId - the person whose runs need the licences. 需要这些授权的人物。
 * @param memberships - the current membership rows. 当前成员关系行。
 * @param grants - every studio grant row. 全部工作室授权行。
 * @returns the effective shared licences in a stable order. 按稳定顺序排列的生效共享授权。
 */
export function effectiveStudioGrants(
  personId: string, memberships: readonly StudioMembership[], grants: readonly StudioLicenseGrant[],
): readonly EffectiveStudioLicense[] {
  const studios = new Set(memberships.filter(row => row.personId === personId).map(row => row.studioId))
  const seen = new Set<string>()
  const effective: EffectiveStudioLicense[] = []
  for (const grant of [...grants].sort(compareGrants)) {
    if (grant.status !== 'active' || !studios.has(grant.studioId)) continue
    const key = `${grant.offerName}@${grant.version}`
    if (seen.has(key)) continue
    seen.add(key)
    effective.push({
      offerName: grant.offerName, version: grant.version,
      sharedFrom: { studioId: grant.studioId, grantId: grant.id, sourceLicenseId: grant.sourceLicenseId },
    })
  }
  return effective
}

/** Order grants by studio then id, so deduplication always keeps the same one. 按工作室再按 id 排序，使去重总保留同一条。 */
function compareGrants(left: StudioLicenseGrant, right: StudioLicenseGrant): number {
  if (left.studioId !== right.studioId) return left.studioId < right.studioId ? -1 : 1
  if (left.id === right.id) return 0
  return left.id < right.id ? -1 : 1
}
