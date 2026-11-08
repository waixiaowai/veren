/**
 * Author claims: an explicit declaration by one person plus an operator verification is the
 * only way a plugin gets an author. Installation, the installer and any manifest author text
 * never count. Until verification the offer stays `pending-owner` and cannot be sold.
 *
 * 作者声明：一个人显式声明，再由 operator 认证，是插件获得作者的唯一途径。安装行为、安装者以及任何包清单的
 * author 文本都不算。认证之前商品保持 `pending-owner`，不可销售。
 *
 * @module @veren/game-character/plugin-claims
 */

import type { EntityManager } from '@veren/orm'
import { AuthorClaimSchema, PluginObservationSchema, PluginOfferSchema, type AuthorClaimEntity, type PluginOfferEntity } from './entities.ts'
import { refuse } from './errors.ts'
import { readClaim, readOffer } from './plugin-drafts.ts'
import { isSellablePackageName } from './plugin-rules.ts'
import type { AtomicWriter } from './tx.ts'

/** The dependencies claim commands need. 声明命令所需的依赖。 */
export interface PluginClaimDeps {
  readonly writer: AtomicWriter
  readonly now: () => number
}

/** One author claim as callers read it. 调用方读到的作者声明。 */
export interface ClaimView {
  readonly packageName: string
  readonly personId: string
  readonly status: string
  readonly evidence: string
  readonly verifiedBy: string
  readonly verifiedAt: number
}

/** Map one claim row onto its view. 把声明行映射为视图。 */
export function claimViewOf(row: AuthorClaimEntity): ClaimView {
  return {
    packageName: row.package_name, personId: row.person_id, status: row.status, evidence: row.evidence,
    verifiedBy: row.verified_by, verifiedAt: Number(row.verified_at),
  }
}

/** Require the package to be installed (observed) before anybody may claim it. 任何人认领前要求该包已安装（已观察）。 */
async function requireObserved(manager: EntityManager, packageName: string): Promise<void> {
  const observed = await manager.getRepository(PluginObservationSchema).findOneBy({ package_name: packageName })
  if (observed === undefined) throw refuse('GAME_NOT_FOUND', `plugin ${packageName} is not installed`, { packageName })
}

/** Require one person to be the verified author of one offer. 要求某人是某个商品的已认证作者。 */
export async function requireVerifiedAuthor(manager: EntityManager, packageName: string, actor: string): Promise<AuthorClaimEntity> {
  const claim = await readClaim(manager, packageName)
  if (claim === undefined || claim.status !== 'verified') {
    throw refuse('GAME_NOT_OWNER', `plugin ${packageName} has no verified author`, { packageName, actor })
  }
  if (claim.person_id !== actor) throw refuse('GAME_NOT_OWNER', `${actor} is not the verified author of ${packageName}`, { packageName, actor })
  return claim
}

/**
 * Declare one author claim. A repeated declaration by the same person replays; another
 * person claiming a verified package is refused; claiming an uninstalled package is 404.
 * 声明一次作者认领。同一人重复声明重放；他人认领已认证包被拒绝；认领未安装包为 404。
 * @param deps - the writer and clock.
 * @param actor - the person declaring authorship.
 * @param packageName - the installed package.
 * @param requestId - the idempotency key.
 * @param evidence - why the host should believe this person authored it.
 * @returns the claim view after the call.
 */
export async function declareClaim(
  deps: PluginClaimDeps, actor: string, packageName: string, requestId: string, evidence: string,
): Promise<ClaimView> {
  if (!isSellablePackageName(packageName)) throw refuse('GAME_INVALID_INPUT', `plugin ${packageName} cannot have an author claim`, { packageName })
  await requireObserved(deps.writer.source.manager, packageName)
  const result = await deps.writer.run({
    businessKey: requestId, kind: 'plugin-claim', parts: [packageName, actor, evidence], scope: `person:${actor}`,
  }, async manager => await claimCore(deps, manager, actor, packageName, evidence))
  return result.value
}

/** The transaction body of one author declaration. 一次作者声明的事务体。 */
async function claimCore(
  deps: PluginClaimDeps, manager: EntityManager, actor: string, packageName: string, evidence: string,
): Promise<ClaimView> {
  await requireObserved(manager, packageName)
  const existing = await readClaim(manager, packageName)
  const now = deps.now()
  if (existing !== undefined) {
    if (existing.person_id !== actor) throw refuse('GAME_CONFLICT', `plugin ${packageName} already has a claimant`, { packageName })
    if (existing.status === 'verified') return claimViewOf(existing)
    const updated: AuthorClaimEntity = { ...existing, evidence, update_time: now }
    await manager.getRepository(AuthorClaimSchema).save(updated)
    return claimViewOf(updated)
  }
  const row: AuthorClaimEntity = {
    package_name: packageName, person_id: actor, status: 'pending', evidence,
    verified_by: '', verified_at: 0, create_time: now, update_time: now,
  }
  try {
    await manager.getRepository(AuthorClaimSchema).insert({ ...row })
  } catch (error: unknown) {
    if (error instanceof Error && /UNIQUE constraint failed/i.test(error.message)) {
      throw refuse('GAME_CONFLICT', `plugin ${packageName} was claimed by another person`, { packageName })
    }
    throw error
  }
  return claimViewOf(row)
}

/**
 * Verify one pending claim as the operator; only this call turns a claimant into the author
 * and promotes a `pending-owner` offer to `draft`.
 * 以 operator 身份认证一条待认证声明；只有这次调用把声明者变成作者，并把 `pending-owner` 商品提升为 `draft`。
 * @param deps - the writer and clock.
 * @param operator - the operator person id (may be empty for a token principal).
 * @param packageName - the claimed package.
 * @param requestId - the idempotency key.
 * @returns the verified claim view and the offer status after promotion.
 */
export async function verifyClaim(
  deps: PluginClaimDeps, operator: string, packageName: string, requestId: string,
): Promise<{ readonly claim: ClaimView; readonly offerStatus: string }> {
  const result = await deps.writer.run({
    businessKey: requestId, kind: 'plugin-claim-verify', parts: [packageName, operator], scope: `operator:${operator}`,
  }, async manager => await verifyCore(deps, manager, operator, packageName))
  return result.value
}

/** The transaction body of one claim verification. 一次声明认证的事务体。 */
async function verifyCore(
  deps: PluginClaimDeps, manager: EntityManager, operator: string, packageName: string,
): Promise<{ readonly claim: ClaimView; readonly offerStatus: string }> {
  const claim = await readClaim(manager, packageName)
  if (claim === undefined) throw refuse('GAME_NOT_FOUND', `no author claim for ${packageName}`, { packageName })
  const now = deps.now()
  if (claim.status !== 'verified') {
    const verified: AuthorClaimEntity = {
      ...claim, status: 'verified', verified_by: operator === '' ? 'operator' : operator, verified_at: now, update_time: now,
    }
    await manager.getRepository(AuthorClaimSchema).save(verified)
    return { claim: claimViewOf(verified), offerStatus: (await promoteOffer(manager, claim.person_id, packageName, now)).status }
  }
  return { claim: claimViewOf(claim), offerStatus: (await promoteOffer(manager, claim.person_id, packageName, now)).status }
}

/** Promote one pending-owner offer to draft with its verified author. 把待归属商品连同已认证作者提升为草稿。 */
async function promoteOffer(manager: EntityManager, author: string, packageName: string, now: number): Promise<PluginOfferEntity> {
  const offer = await readOffer(manager, packageName)
  if (offer === undefined) throw refuse('GAME_NOT_FOUND', `no offer ${packageName}; refresh drafts first`, { packageName })
  if (offer.status === 'public' || offer.status === 'delisted') return offer
  const next: PluginOfferEntity = { ...offer, author_person: author, status: 'draft', update_time: now }
  await manager.getRepository(PluginOfferSchema).save(next)
  return next
}
