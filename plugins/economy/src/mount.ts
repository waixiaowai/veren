/**
 * Mount: whether a license becomes a capability, and why not when it does not.
 *
 * Buying something is not the same as being able to use it. A version that was
 * delisted, a license that was revoked or exhausted, a skill whose tool
 * dependency the owner never obtained — each is a named refusal rather than a
 * silent omission, because "already equipped" must never be a lie.
 *
 * 装配：授权是否变成能力，以及不能时为什么。
 *
 * 买到某物与能使用它是两件事。已下架的版本、被撤销或用完的授权、作者从未取得其道具依赖的技能——
 * 每一个都是点名的拒绝而不是静默省略，因为「已装备」永远不能是谎话。
 *
 * @module @veren/economy/mount
 */

import { canMountSkill, licenseUsable, type LicenseMode } from '@veren/economy-domain'
import type { EconomyLicenseEntity } from '@veren/economy-store'
import { economicIds } from './ids.ts'
import type { EconomyRuntime } from './runtime.ts'

/** One assembly request. 一次装配请求。 */
export interface MountPlan {
  readonly personId: string
  readonly sessionId: string
  readonly toolVersionIds: readonly string[]
  readonly skillVersionIds: readonly string[]
}

/** One refused version. 一个被拒绝的版本。 */
export interface MountRejection {
  readonly versionId: string
  /** The stable refusal code. 稳定拒绝码。 */
  readonly code: string
}

/** What one assembly reports. 一次装配报告的内容。 */
export interface MountResult {
  readonly sessionId: string
  readonly mounted: readonly string[]
  readonly rejected: readonly MountRejection[]
}

/**
 * Assemble a caller's requested versions, reporting every refusal by code.
 * @param runtime - the runtime.
 * @param plan - the requested versions for one session.
 * @returns what mounted and what did not.
 */
export async function assemble(runtime: EconomyRuntime, plan: MountPlan): Promise<MountResult> {
  const mounted: string[] = []
  const rejected: MountRejection[] = []
  const tools = new Set<string>()
  for (const versionId of plan.toolVersionIds) {
    const outcome = await mountTool(runtime, plan.personId, versionId)
    if (outcome.code === undefined) tools.add(versionId)
    record(versionId, outcome.code, mounted, rejected)
  }
  for (const versionId of plan.skillVersionIds) {
    const outcome = await mountSkill(runtime, plan.personId, versionId, tools)
    record(versionId, outcome.code, mounted, rejected)
  }
  return { sessionId: plan.sessionId, mounted, rejected }
}

/**
 * Decide one tool version.
 * @param runtime - the runtime.
 * @param personId - the owner.
 * @param versionId - the version.
 * @returns the refusal code, or `undefined` when it mounts.
 */
async function mountTool(runtime: EconomyRuntime, personId: string, versionId: string): Promise<{ code?: string }> {
  const version = await runtime.repos.versions.findOneBy({ id: versionId })
  if (version === undefined) return { code: 'ECON_DEPENDENCY_MISSING' }
  const listing = await runtime.repos.listings.findOneBy({ id: version.listing_id })
  if (listing === undefined || listing.status === 'delisted') return { code: 'ECON_LICENSE_INACTIVE' }
  const license = await usableLicense(runtime, personId, versionId)
  return license === undefined ? { code: 'ECON_LICENSE_INACTIVE' } : {}
}

/**
 * Decide one skill version, including whether its tool dependencies are held.
 * @param runtime - the runtime.
 * @param personId - the owner.
 * @param versionId - the version.
 * @param tools - the tool versions that mounted in this plan.
 * @returns the refusal code, or `undefined` when it mounts.
 */
async function mountSkill(
  runtime: EconomyRuntime, personId: string, versionId: string, tools: ReadonlySet<string>,
): Promise<{ code?: string }> {
  const version = await runtime.repos.versions.findOneBy({ id: versionId })
  if (version === undefined) return { code: 'ECON_DEPENDENCY_MISSING' }
  const listing = await runtime.repos.listings.findOneBy({ id: version.listing_id })
  if (listing === undefined || listing.status === 'delisted') return { code: 'ECON_LICENSE_INACTIVE' }
  const license = await usableLicense(runtime, personId, versionId)
  if (license === undefined) return { code: 'ECON_LICENSE_INACTIVE' }
  const dependenciesHeld = await everyDependencyHeld(runtime, personId, listing.dependencies, tools)
  const usable = canMountSkill({
    status: 'active', mode: license.mode as LicenseMode,
    remainingUses: license.remaining_uses ?? undefined, expiresAt: license.expires_at ?? undefined,
  }, dependenciesHeld, runtime.now())
  return usable ? {} : { code: 'ECON_DEPENDENCY_MISSING' }
}

/**
 * Find one active license for the owner and version.
 * @param runtime - the runtime.
 * @param personId - the owner.
 * @param versionId - the version.
 * @returns the license row, or `undefined`.
 */
async function usableLicense(
  runtime: EconomyRuntime, personId: string, versionId: string,
): Promise<EconomyLicenseEntity | undefined> {
  const rows = await runtime.repos.licenses.findBy({ owner_id: personId, version_id: versionId })
  return rows.find(row => licenseUsable({
    status: row.status as 'active' | 'exhausted' | 'revoked', mode: row.mode as LicenseMode,
    remainingUses: row.remaining_uses ?? undefined, expiresAt: row.expires_at ?? undefined,
  }, runtime.now()))
}

/**
 * Whether every declared tool dependency is mounted in this plan or already licensed.
 * @param runtime - the runtime.
 * @param personId - the owner.
 * @param dependencies - the declared tool versions.
 * @param tools - the tool versions mounted in this plan.
 * @returns true when every dependency is available.
 */
async function everyDependencyHeld(
  runtime: EconomyRuntime, personId: string, dependencies: readonly string[], tools: ReadonlySet<string>,
): Promise<boolean> {
  for (const dependency of dependencies) {
    if (tools.has(dependency)) continue
    if (await usableLicense(runtime, personId, dependency) === undefined) return false
  }
  return true
}

/**
 * Record one outcome in the caller's two lists.
 * @param versionId - the version.
 * @param code - the refusal code, when refused.
 * @param mounted - the mounted list to extend.
 * @param rejected - the rejected list to extend.
 */
function record(versionId: string, code: string | undefined, mounted: string[], rejected: MountRejection[]): void {
  if (code === undefined) mounted.push(versionId)
  else rejected.push({ versionId, code })
}

/**
 * The branded id of one license, for callers that report mounted ids.
 * @param row - the license row.
 * @returns its id.
 */
export function licenseIdIn(row: EconomyLicenseEntity) {
  return economicIds.license(row.id)
}
