/**
 * Rights: what one owner may use, at which fixed version, and how many times.
 *
 * A license is granted by an order and never by a page. It names the version the
 * buyer actually paid for, so a later release cannot silently swap the content
 * under a sold license. Consumption is idempotent by execution id: a retried
 * tool call consumes one use, not two.
 *
 * 权利：某个所有者可以使用什么、在哪个固定版本、多少次。
 *
 * 授权由订单发放，绝不由页面发放。它点名买方实际付费的版本，因此之后的发布无法悄悄换掉已售
 * 授权下的内容。使用按执行 id 幂等：重试的工具调用只消耗一次，不是两次。
 *
 * @module @veren/economy/rights
 */

import type { EntityManager } from '@veren/orm'
import { economyError, licenseUsable, type LicenseMode } from '@veren/economy-domain'
import type { EconomyLicenseEntity } from '@veren/economy-store'
import { economicIds } from './ids.ts'
import { repositoriesOf, type EconomyRuntime } from './runtime.ts'

/** One license grant request. 一次授权发放请求。 */
export interface GrantInput {
  readonly orderId: string
  readonly ownerId: string
  readonly ownerController: string
  readonly kind: 'tool' | 'skill'
  readonly listingId: string
  readonly versionId: string
  readonly mode: string
  /** The use count for a counted license. 次数型授权的次数。 */
  readonly uses?: number | null
}

/**
 * Grant one license inside an existing transaction; a repeated grant returns the
 * license that already exists for the same order and version.
 * @param manager - the transaction manager.
 * @param runtime - the runtime.
 * @param input - the grant request.
 * @returns the license row.
 */
export async function grantLicenseIn(
  manager: EntityManager, runtime: EconomyRuntime, input: GrantInput,
): Promise<EconomyLicenseEntity> {
  const repos = repositoriesOf(manager)
  const existing = await repos.licenses.findOneBy({ order_id: input.orderId, version_id: input.versionId })
  if (existing !== undefined) return existing
  const mode = parseMode(input.mode)
  if (mode === 'uses' && (input.uses ?? 0) <= 0) {
    throw economyError('licenseInactive', 'a counted license needs a positive use count', { field: 'uses' })
  }
  const now = runtime.now()
  const row: EconomyLicenseEntity = {
    id: runtime.newId('license'), owner_id: input.ownerId, owner_controller: input.ownerController,
    kind: input.kind, listing_id: input.listingId, version_id: input.versionId, order_id: input.orderId,
    mode, remaining_uses: mode === 'uses' ? input.uses as number : null, expires_at: null,
    status: 'active', create_time: now, update_time: now,
  }
  await repos.licenses.save(row)
  return row
}

/**
 * Narrow a stored mode string to the domain's closed set.
 * @param mode - the stored mode.
 * @returns the mode.
 */
function parseMode(mode: string): LicenseMode {
  if (mode === 'permanent' || mode === 'uses' || mode === 'duration') return mode
  throw economyError('licenseInactive', `unknown license mode ${mode}`, { field: 'mode' })
}

/**
 * Every license one owner holds, newest first.
 * @param runtime - the runtime.
 * @param ownerId - the owner.
 * @returns the rows.
 */
export async function licensesOf(runtime: EconomyRuntime, ownerId: string): Promise<readonly EconomyLicenseEntity[]> {
  const rows = await runtime.repos.licenses.findBy({ owner_id: ownerId })
  return rows.sort((left, right) => right.create_time - left.create_time)
}

/**
 * The active license one owner holds for one version, if any.
 * @param runtime - the runtime.
 * @param ownerId - the owner.
 * @param versionId - the version.
 * @returns the row, or `undefined`.
 */
export async function activeLicenseOf(
  runtime: EconomyRuntime, ownerId: string, versionId: string,
): Promise<EconomyLicenseEntity | undefined> {
  const rows = await runtime.repos.licenses.findBy({ owner_id: ownerId, version_id: versionId })
  return rows.find(row => row.status === 'active')
}

/**
 * Consume one use of a counted license, idempotent by execution id.
 * @param runtime - the runtime.
 * @param input - the license and the execution.
 * @returns the license after the use.
 */
export async function consumeLicense(runtime: EconomyRuntime, input: {
  readonly licenseId: string
  readonly executionId: string
}): Promise<EconomyLicenseEntity> {
  return await runtime.transaction(async manager => {
    const repos = repositoriesOf(manager)
    const license = await repos.licenses.findOneBy({ id: input.licenseId })
    if (license === undefined) throw economyError('notFound', `no license ${input.licenseId}`, {})
    const previous = await repos.consumptions.findOneBy({ execution_id: input.executionId })
    if (previous !== undefined) return license
    if (!licenseUsable({
      status: license.status as 'active' | 'exhausted' | 'revoked', mode: license.mode as LicenseMode,
      remainingUses: license.remaining_uses ?? undefined, expiresAt: license.expires_at ?? undefined,
    }, runtime.now())) {
      throw economyError('licenseInactive', `license ${license.id} is ${license.status}`, {})
    }
    const remaining = license.remaining_uses
    if (license.mode === 'uses' && (remaining === null || remaining <= 0)) {
      throw economyError('usesExhausted', `license ${license.id} has no uses left`, {})
    }
    await repos.consumptions.save({
      id: runtime.newId('use'), license_id: license.id, execution_id: input.executionId, create_time: runtime.now(),
    })
    if (license.mode !== 'uses') return license
    const next: EconomyLicenseEntity = {
      ...license, remaining_uses: (remaining as number) - 1,
      status: (remaining as number) - 1 === 0 ? 'exhausted' : 'active', update_time: runtime.now(),
    }
    await repos.licenses.save(next)
    return next
  })
}

/**
 * Revoke one license inside an existing transaction.
 * @param manager - the transaction manager.
 * @param runtime - the runtime.
 * @param licenseId - the license.
 * @param reason - the auditable reason.
 * @returns the license after revocation.
 */
export async function revokeLicenseIn(
  manager: EntityManager, runtime: EconomyRuntime, licenseId: string, reason: string,
): Promise<EconomyLicenseEntity> {
  const repos = repositoriesOf(manager)
  const license = await repos.licenses.findOneBy({ id: licenseId })
  if (license === undefined) throw economyError('notFound', `no license ${licenseId}`, {})
  if (license.status !== 'active') return license
  void reason
  const next: EconomyLicenseEntity = { ...license, status: 'revoked', update_time: runtime.now() }
  await repos.licenses.save(next)
  return next
}

/**
 * Revoke one license by itself.
 * @param runtime - the runtime.
 * @param input - the license and an auditable reason.
 * @returns the license after revocation.
 */
export async function revokeLicense(runtime: EconomyRuntime, input: {
  readonly licenseId: string
  readonly reason: string
}): Promise<EconomyLicenseEntity> {
  return await runtime.transaction(async manager => revokeLicenseIn(manager, runtime, input.licenseId, input.reason))
}

/**
 * The branded id of one stored license.
 * @param row - the row.
 * @returns its id.
 */
export function licenseIdOf(row: EconomyLicenseEntity) {
  return economicIds.license(row.id)
}
