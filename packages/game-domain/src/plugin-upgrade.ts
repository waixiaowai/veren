/**
 * The upgrade rules of the plugin-author economy: which newer version a licence
 * holder may move to, whether that move is free (a same-major maintenance update)
 * or paid (a major change), and that a delisting never revokes an existing
 * licence. The SemVer comparison is local and integer-based, so no dependency and
 * no locale can change the answer.
 *
 * 插件作者经济的升级规则：授权持有者可迁移到哪个更新版本、该迁移免费（同主版本维护更新）还是付费（跨主版本
 * 变更），以及下架绝不收回存量授权。SemVer 比较本地实现、整数化，因此不依赖第三方包，也不受语言环境影响。
 *
 * @module @veren/game-domain/plugin-upgrade
 */

import type { LicenseGrant, OfferVersionSpec, UpgradeOption } from './plugin-economy.ts'

/**
 * List every newer version each licence holder may move to, why that move exists
 * (a free same-major move, a paid major change, or a version already licensed) and
 * that a delisting never revokes an existing licence.
 * 列出每个授权持有者可迁移到的所有更新版本、该迁移的依据（同主版本免费迁移、跨主版本付费变更，或该版本已获
 * 授权），并说明下架绝不收回存量授权。
 * @param licenses - the person's licences. 人物的授权。
 * @param versions - the offer versions to compare; a version carrying `offer` is matched by name. 用于比较的商品版本；带 `offer` 的按名称匹配。
 * @returns the options, ordered by offer then target version. 升级选项，按商品再按目标版本排序。
 */
export function upgradeOptions(
  licenses: readonly LicenseGrant[], versions: readonly OfferVersionSpec[],
): readonly UpgradeOption[] {
  const owned = ownedKeys(licenses)
  const options: UpgradeOption[] = []
  for (const license of licenses) {
    for (const version of versions) {
      if (version.offer !== undefined && version.offer !== license.offerName) continue
      if (compareVersions(version.version, license.version) <= 0) continue
      options.push(upgradeOptionOf(license, version, owned))
    }
  }
  return options.sort(compareOptions)
}

/** Project one licence-and-version pair onto one upgrade option. 把一对授权与版本投影为一个升级选项。 */
function upgradeOptionOf(
  license: LicenseGrant, version: OfferVersionSpec, owned: ReadonlySet<string>,
): UpgradeOption {
  const sameMajor = majorOf(version.version) === majorOf(license.version)
  const alreadyOwned = owned.has(licenseKey(license.offerName, version.version))
  return {
    offerName: license.offerName,
    fromVersion: license.version,
    toVersion: version.version,
    free: !alreadyOwned && sameMajor,
    advice: version.upgradeAdvice,
    reason: reasonOf(alreadyOwned, sameMajor),
    delistedKeepsLicense: true,
  }
}

/** The decision basis of one upgrade option. 一个升级选项的判定依据。 */
function reasonOf(alreadyOwned: boolean, sameMajor: boolean): UpgradeOption['reason'] {
  if (alreadyOwned) return 'already-owned'
  return sameMajor ? 'same-major' : 'major-change'
}

/** The (offer, version) pairs the person already holds. 人物已持有的（商品, 版本）对。 */
function ownedKeys(licenses: readonly LicenseGrant[]): ReadonlySet<string> {
  return new Set(licenses.map(license => licenseKey(license.offerName, license.version)))
}

/** The identity of one licensed version. 一个已授权版本的标识。 */
function licenseKey(offerName: string, version: string): string {
  return `${offerName}@${version}`
}

/** Order upgrade options by offer name, then by target version. 升级选项排序：先商品名，再目标版本。 */
function compareOptions(left: UpgradeOption, right: UpgradeOption): number {
  if (left.offerName !== right.offerName) return left.offerName < right.offerName ? -1 : 1
  return compareVersions(left.toVersion, right.toVersion)
}

/** The major number of a semantic version, 0 when it is not one. 语义化版本的主版本号；非版本号时为 0。 */
function majorOf(version: string): number {
  return parseVersion(version)?.[0] ?? 0
}

/** Compare two semantic versions by their numeric triple; a non-version sorts lowest. 按数字三元组比较两个语义化版本；非版本号排最前。 */
function compareVersions(left: string, right: string): number {
  const first = parseVersion(left) ?? [0, 0, 0]
  const second = parseVersion(right) ?? [0, 0, 0]
  for (let index = 0; index < 3; index += 1) {
    const delta = (first[index] ?? 0) - (second[index] ?? 0)
    if (delta !== 0) return delta
  }
  return 0
}

/** Parse the numeric triple of a semantic version, ignoring any pre-release suffix. 解析语义化版本的数字三元组，忽略预发布后缀。 */
function parseVersion(version: string): readonly [number, number, number] | undefined {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version.trim())
  if (match === null) return undefined
  const [, major = '0', minor = '0', patch = '0'] = match
  return [Number(major), Number(minor), Number(patch)]
}
