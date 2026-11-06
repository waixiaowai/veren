/**
 * Craft: the life-profession production line that turns submitted work into an
 * immutable, reviewable product.
 *
 * Three rules make it an economy rather than a form. The review fee is charged
 * when the order is funded and is never returned by a rejection, because the
 * review resource was spent. A rejection keeps the draft and its evidence, so the
 * author can fix it. Publishing writes an immutable version, so a later change is
 * a new version and never a silent replacement under sold licenses.
 *
 * 生产：把提交的工作变成不可变、可审核产品的生活职业生产线。
 *
 * 三条规则使它成为经济而不是一张表单。审核费在资助时收取，被拒也不退，因为审核资源已消耗。
 * 拒绝保留草稿与证据，作者可修复。发布写入不可变版本，因此之后的更改是新版本，而不是在已售授权
 * 下悄悄替换。
 *
 * @module @veren/economy/craft
 */

import { economyError, type Party } from '@veren/economy-domain'
import type { EconomyCraftEntity, EconomyListingEntity, EconomyVersionEntity } from '@veren/economy-store'
import { pay } from './holds.ts'
import { accountOf } from './ledger.ts'
import { economicIds } from './ids.ts'
import { guardSpend } from './patron.ts'
import { parametersOf } from './policy.ts'
import { repositoriesOf, type EconomyRuntime } from './runtime.ts'

/** Which asset a production order creates. 生产单创建的资产种类。 */
export type CraftKind = 'tool' | 'skill'

/** One production request. 一次生产请求。 */
export interface CraftInput {
  readonly author: Party
  readonly kind: CraftKind
  readonly title: string
  /** Where the submitted artifact lives. 提交产物的位置。 */
  readonly artifactRef: string
  /** The tool versions a skill depends on. 技能依赖的道具版本。 */
  readonly dependencies: readonly string[]
  /** Test and permission evidence; required before publishing. 测试与权限证据；发布前必需。 */
  readonly testEvidence: readonly string[]
  /** The price the author will sell at. 作者的售价。 */
  readonly price: number
  /** The license terms the buyer receives. 买方获得的授权方式。 */
  readonly licenseMode?: 'permanent' | 'uses'
  /** The use count of a counted license. 次数型授权的次数。 */
  readonly licenseUses?: number | undefined
  readonly idempotencyKey: string
}

/**
 * Validate a production request's missing pieces.
 * @param input - the request.
 */
function validateCraft(input: CraftInput): void {
  if (input.title.trim() === '') throw economyError('craftInvalid', 'a production order needs a title', { field: 'title' })
  if (input.artifactRef.trim() === '') throw economyError('craftInvalid', 'a production order needs an artifact reference', { field: 'artifactRef' })
  if (!Number.isSafeInteger(input.price) || input.price <= 0) {
    throw economyError('craftInvalid', 'a production order needs a positive price', { field: 'price' })
  }
  if (input.kind === 'skill' && input.dependencies.length === 0) {
    throw economyError('craftInvalid', 'a skill must declare the tools it depends on', { field: 'dependencies' })
  }
}

/**
 * Create one production order in `draft`, or return the order the key already created.
 * @param runtime - the runtime.
 * @param input - the request.
 * @returns the draft row.
 */
export async function createCraft(runtime: EconomyRuntime, input: CraftInput): Promise<EconomyCraftEntity> {
  const existing = await runtime.repos.crafts.findOneBy({ idempotency_key: input.idempotencyKey })
  if (existing !== undefined) return existing
  validateCraft(input)
  const now = runtime.now()
  const row: EconomyCraftEntity = {
    id: runtime.newId('craft'), author_id: input.author.personId, author_controller: input.author.controllerId,
    kind: input.kind, title: input.title.trim(), artifact_ref: input.artifactRef,
    dependencies: input.dependencies, test_evidence: input.testEvidence, status: 'draft',
    review_fee: 0, price: input.price, license_mode: input.licenseMode ?? 'permanent',
    license_uses: input.licenseUses ?? null, transaction_id: null, reviewer_id: null, version_id: null,
    reject_reason: null, idempotency_key: input.idempotencyKey, create_time: now, update_time: now,
  }
  await runtime.repos.crafts.save(row)
  return row
}

/**
 * Pay the non-refundable review fee and move the order to `funded`.
 * @param runtime - the runtime.
 * @param input - the order and the author.
 * @returns the funded row.
 */
export async function fundCraft(runtime: EconomyRuntime, input: {
  readonly craftId: string
  readonly actor: Party
}): Promise<EconomyCraftEntity> {
  const row = await requireCraft(runtime, input.craftId)
  if (row.author_id !== input.actor.personId) throw economyError('forbidden', 'only the author may fund its order', {})
  if (row.status !== 'draft') throw economyError('stateConflict', `craft ${row.id} is ${row.status}`, {})
  const parameters = await parametersOf(runtime)
  const fee = parameters.craft_review_fee
  if (fee > 0) {
    await guardSpend(runtime, row.author_id, fee, `craft:${row.id}`)
    const author = await accountOf(runtime, {
      ownerKind: 'person', ownerId: row.author_id, controllerId: row.author_controller,
    })
    await pay(runtime, {
      from: author, to: runtime.recycle(), amount: fee, fee: 0,
      businessKey: `craft:${row.id}:fee`, kind: 'craft', referenceId: row.id,
    })
  }
  const next: EconomyCraftEntity = { ...row, status: 'funded', review_fee: fee, update_time: runtime.now() }
  await runtime.repos.crafts.save(next)
  return next
}

/**
 * Move one funded order to testing, or a tested one to review; only the author may.
 * @param runtime - the runtime.
 * @param input - the order, the author and the target state.
 * @returns the next row.
 */
export async function advanceCraft(runtime: EconomyRuntime, input: {
  readonly craftId: string
  readonly actor: Party
  readonly to: 'testing' | 'review'
}): Promise<EconomyCraftEntity> {
  const row = await requireCraft(runtime, input.craftId)
  if (row.author_id !== input.actor.personId) throw economyError('forbidden', 'only the author may advance its order', {})
  const allowed = (row.status === 'funded' && input.to === 'testing') || (row.status === 'testing' && input.to === 'review')
  if (!allowed) throw economyError('stateConflict', `craft ${row.id} cannot move to ${input.to} from ${row.status}`, {})
  const next: EconomyCraftEntity = { ...row, status: input.to, update_time: runtime.now() }
  await runtime.repos.crafts.save(next)
  return next
}

/**
 * Review one order: publishing writes an immutable version and a visible listing;
 * a rejection keeps the draft and records the reason.
 * @param runtime - the runtime.
 * @param input - the order, the independent reviewer and the verdict.
 * @returns the reviewed row.
 */
export async function reviewCraft(runtime: EconomyRuntime, input: {
  readonly craftId: string
  readonly reviewer: Party
  readonly verdict: 'approve' | 'reject'
  readonly reason?: string | undefined
}): Promise<EconomyCraftEntity> {
  const row = await requireCraft(runtime, input.craftId)
  if (row.status !== 'review') throw economyError('stateConflict', `craft ${row.id} is ${row.status}, not in review`, {})
  if (input.reviewer.personId === row.author_id || input.reviewer.controllerId === row.author_controller) {
    throw economyError('conflictOfInterest', 'the reviewer is the author or shares its controller', {})
  }
  if (input.verdict === 'approve') return await publishCraft(runtime, row, input.reviewer)
  const next: EconomyCraftEntity = {
    ...row, status: 'rejected', reviewer_id: input.reviewer.personId,
    reject_reason: input.reason ?? 'rejected', update_time: runtime.now(),
  }
  await runtime.repos.crafts.save(next)
  return next
}

/**
 * Publish one reviewed order: verify its contract, then write the version and listing.
 * @param runtime - the runtime.
 * @param row - the craft in review.
 * @param reviewer - the independent reviewer.
 * @returns the published row.
 */
async function publishCraft(
  runtime: EconomyRuntime, row: EconomyCraftEntity, reviewer: Party,
): Promise<EconomyCraftEntity> {
  if (row.test_evidence.length === 0) {
    throw economyError('craftInvalid', 'publishing needs test evidence', { field: 'testEvidence' })
  }
  for (const versionId of row.dependencies) {
    const dependency = await runtime.repos.versions.findOneBy({ id: versionId })
    if (dependency === undefined) throw economyError('dependencyMissing', `dependency ${versionId} does not exist`, { field: 'dependencies' })
  }
  return await runtime.transaction(async manager => {
    const repos = repositoriesOf(manager)
    const now = runtime.now()
    const versionId = runtime.newId('version')
    const listingId = runtime.newId('listing')
    const version: EconomyVersionEntity = {
      id: versionId, listing_id: listingId, label: '1', artifact_ref: row.artifact_ref,
      content_hash: `${row.id}:1`, create_time: now,
    }
    await repos.versions.save(version)
    const listing: EconomyListingEntity = {
      id: listingId, kind: row.kind, author_id: row.author_id, author_controller: row.author_controller,
      title: row.title, summary: '', dependencies: row.dependencies, price: row.price,
      license_mode: row.license_mode, license_uses: row.license_uses, status: 'visible',
      current_version_id: versionId, create_time: now, update_time: now,
    }
    await repos.listings.save(listing)
    const next: EconomyCraftEntity = {
      ...row, status: 'published', reviewer_id: reviewer.personId, version_id: versionId, update_time: now,
    }
    await repos.crafts.save(next)
    return next
  })
}

/**
 * Read one production order or refuse with `ECON_NOT_FOUND`.
 * @param runtime - the runtime.
 * @param craftId - the order.
 * @returns the row.
 */
export async function requireCraft(runtime: EconomyRuntime, craftId: string): Promise<EconomyCraftEntity> {
  const row = await runtime.repos.crafts.findOneBy({ id: craftId })
  if (row === undefined) throw economyError('notFound', `no craft ${craftId}`, {})
  return row
}

/**
 * Delist one listing: new assemblies stop, history and sold licenses stay.
 * @param runtime - the runtime.
 * @param input - the listing, its author and the reason.
 * @returns the delisted listing.
 */
export async function delistListing(runtime: EconomyRuntime, input: {
  readonly listingId: string
  readonly actor: Party
  readonly reason: string
}): Promise<EconomyListingEntity> {
  if (input.reason.trim() === '') throw economyError('reasonRequired', 'delisting needs a reason', { field: 'reason' })
  const listing = await runtime.repos.listings.findOneBy({ id: input.listingId })
  if (listing === undefined) throw economyError('notFound', `no listing ${input.listingId}`, {})
  if (listing.author_id !== input.actor.personId) throw economyError('forbidden', 'only the author may delist', {})
  if (listing.status === 'delisted') return listing
  const next: EconomyListingEntity = { ...listing, status: 'delisted', update_time: runtime.now() }
  await runtime.repos.listings.save(next)
  return next
}

/**
 * The branded id of one listing row.
 * @param row - the row.
 * @returns its id.
 */
export function listingIdOf(row: EconomyListingEntity) {
  return economicIds.listing(row.id)
}
