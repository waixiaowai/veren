/**
 * Author publishing: immutable version rows, the offer's price/trial/upgrade policy with its
 * publish validation, and delisting. A failed rule keeps the offer in draft; a delist stops
 * new sales but never revokes a license. Versions are append-only and the same version is
 * refused twice.
 *
 * 浣滆€呭彂甯冿細涓嶅彲鍙樼増鏈銆佸晢鍝佷环鏍?璇曠敤/鍗囩骇鏀跨瓥鍙婂叾鍙戝竷鏍￠獙銆佷互鍙婁笅鏋躲€傝鍒欏け璐ヨ鍟嗗搧鐣欏湪鑽夌锛涗笅鏋跺仠姝㈡柊閿€鍞紝
 * 浣嗙粷涓嶆挙閿€鎺堟潈銆傜増鏈彧杩藉姞锛屽悓涓€鐗堟湰浜屾鍙戝竷琚嫆缁濄€? *
 * @module @veren/game-character/plugin-publishing
 */

import type { EntityManager } from '@veren/orm'
import {
  PluginOfferSchema, PluginVersionSchema, type PluginOfferEntity,
} from './entities.ts'
import { refuse } from './errors.ts'
import { readOffer, readVersion, versionViewOf, type VersionView } from './plugin-drafts.ts'
import { requireVerifiedAuthor } from './plugin-claims.ts'
import type { PluginPermissionFact, PluginSkillFact, PluginToolFact } from './plugin-facts.ts'
import type { PluginSnapshotPort } from './plugin-snapshot-store.ts'
import { publishRuleProblems } from './plugin-publish-rules.ts'
import { compareSemver, type OfferPolicy } from './plugin-rules.ts'
import type { AtomicWriter } from './tx.ts'

/** The dependencies publishing commands need. 鍙戝竷鍛戒护鎵€闇€鐨勪緷璧栥€?*/
export interface PluginPublishingDeps {
  readonly writer: AtomicWriter
  readonly now: () => number
  /** The snapshot capture port; publishing must capture before it stores a version. 蹇収鎶撳彇绔彛锛涘彂甯冨繀椤诲厛鍦ㄥ瓨鍌ㄧ増鏈墠鎶撳彇銆?*/
  readonly snapshots?: PluginSnapshotPort
}

/** One offer as the author side reads it. 浣滆€呬晶璇诲埌鐨勫晢鍝併€?*/
export interface OfferView {
  readonly name: string
  readonly title: string
  readonly summary: string
  readonly authorPerson: string
  readonly status: string
  readonly priceVc: number
  readonly trialTokens: number
  readonly trialMinutes: number
  readonly upgradeNotes: string
  readonly currentVersion: string
}

/** Map one offer row onto its view. 鎶婂晢鍝佽鏄犲皠涓鸿鍥俱€?*/
export function offerViewOf(row: PluginOfferEntity): OfferView {
  return {
    name: row.name, title: row.title, summary: row.summary, authorPerson: row.author_person, status: row.status,
    priceVc: Number(row.price_vc), trialTokens: Number(row.trial_tokens), trialMinutes: Number(row.trial_minutes),
    upgradeNotes: row.upgrade_notes, currentVersion: row.current_version,
  }
}

/** What one version publication declares. 涓€娆＄増鏈彂甯冨０鏄庣殑鍐呭銆?*/
export interface VersionInput {
  readonly version: string
  readonly tools: readonly PluginToolFact[]
  readonly skills: readonly PluginSkillFact[]
  readonly permissions: PluginPermissionFact
  readonly compatibilityDsh: string
  readonly knownIssues: readonly string[]
  readonly changes: string
  readonly issues: readonly string[]
  readonly testEvidence: readonly string[]
  readonly tokenCost: number
  readonly upgradeAdvice: string
}

/**
 * Publish one new immutable version as the verified author; the same version is refused, and
 * the offer is untouched until an explicit publish.
 * 浣滀负宸茶璇佷綔鑰呭彂甯冧竴涓笉鍙彉鏂扮増鏈紱鍚屼竴鐗堟湰琚嫆缁濓紝涓斿晢鍝佸湪鏄惧紡鍙戝竷鍓嶄繚鎸佷笉鍙樸€? * @param deps - the writer and clock.
 * @param actor - the verified author.
 * @param packageName - the offer.
 * @param requestId - the idempotency key.
 * @param input - the declared version.
 * @returns the stored version view.
 */
export async function publishVersion(
  deps: PluginPublishingDeps, actor: string, packageName: string, requestId: string, input: VersionInput,
): Promise<VersionView> {
  if (input.version.trim() === '') throw refuse('GAME_INVALID_INPUT', 'a version needs a version string')
  const contentHash = await captureForPublish(deps, actor, packageName, input.version)
  const result = await deps.writer.run({
    businessKey: requestId, kind: 'plugin-version',
    parts: [packageName, input.version, input.changes, input.tokenCost === 0 ? '0' : 'cost'], scope: `person:${actor}`,
  }, async manager => await versionCore(deps, manager, actor, packageName, input, contentHash))
  return result.value
}

/**
 * Capture the immutable snapshot before the version row exists; a capture failure is a
 * publication failure, so no sold version can point at bytes nobody saved.
 * 鍦ㄧ増鏈瀛樺湪涔嬪墠鎶撳彇涓嶅彲鍙樺揩鐓э紱鎶撳彇澶辫触鍗冲彂甯冨け璐ワ紝鍥犳宸插敭鐗堟湰缁濅笉浼氭寚鍚戞病浜轰繚瀛樿繃鐨勫瓧鑺傘€? */
async function captureForPublish(
  deps: PluginPublishingDeps, actor: string, packageName: string, version: string,
): Promise<string> {
  const snapshots = deps.snapshots
  if (snapshots === undefined) {
    throw refuse('GAME_SNAPSHOT_UNAVAILABLE', `publishing ${packageName}@${version} needs a snapshot port`, {
      packageName, version, reason: 'snapshot-port-unwired',
    })
  }
  await requireVerifiedAuthor(deps.writer.source.manager, packageName, actor)
  return (await snapshots.ensureSnapshot(packageName, version, actor)).contentHash
}

/** The transaction body of one version publication. 涓€娆＄増鏈彂甯冪殑浜嬪姟浣撱€?*/
async function versionCore(
  deps: PluginPublishingDeps, manager: EntityManager, actor: string, packageName: string, input: VersionInput,
  contentHash: string,
): Promise<VersionView> {
  await requireVerifiedAuthor(manager, packageName, actor)
  if (await readVersion(manager, packageName, input.version) !== undefined) {
    throw refuse('GAME_CONFLICT', `version ${input.version} of ${packageName} already exists`, { packageName, version: input.version })
  }
  const row = versionRowOf(deps, packageName, actor, input)
  try {
    await manager.getRepository(PluginVersionSchema).insert({ ...row })
  } catch (error: unknown) {
    if (error instanceof Error && /UNIQUE constraint failed/i.test(error.message)) {
      throw refuse('GAME_CONFLICT', `version ${input.version} of ${packageName} already exists`, { packageName, version: input.version })
    }
    throw error
  }
  await advanceCurrentVersion(deps, manager, packageName, input.version)
  return versionViewOf(row, contentHash)
}

/**
 * Move the offer's storefront version forward when the just-published version is higher. The
 * comparison matches the domain's `upgradeOptions` SemVer rule, so equal or lower versions never
 * downgrade what buyers see, and an empty current version takes the first published one.
 * 鏂板彂甯冪増鏈洿楂樻椂鎶婂晢鍝佺殑鍦ㄥ敭鐗堟湰鍓嶇Щ銆傛瘮杈冭鍒欎笌 domain `upgradeOptions` 鐨?SemVer 涓€鑷达紝鍥犳鐩哥瓑鎴栨洿浣庣増鏈? * 缁濅笉闄嶄綆涔板鐪嬪埌鐨勭増鏈紱涓虹┖鐨勫湪鍞増鏈彇绗竴涓彂甯冪増鏈€? */
async function advanceCurrentVersion(
  deps: PluginPublishingDeps, manager: EntityManager, packageName: string, version: string,
): Promise<void> {
  const offer = await readOffer(manager, packageName)
  if (offer === undefined) throw refuse('GAME_NOT_FOUND', `no offer ${packageName}`, { packageName })
  const current = offer.current_version.trim()
  if (current !== '' && compareSemver(version, current) <= 0) return
  await manager.getRepository(PluginOfferSchema).save({ ...offer, current_version: version, update_time: deps.now() })
}

/** Build the stored version row from one declaration. 浠庝竴浠藉０鏄庢瀯閫犲叆搴撶増鏈銆?*/
function versionRowOf(deps: PluginPublishingDeps, packageName: string, actor: string, input: VersionInput) {
  return {
    offer_name: packageName, version: input.version,
    tools_json: JSON.stringify(input.tools), skills_json: JSON.stringify(input.skills),
    permissions_json: JSON.stringify(input.permissions), compatibility_json: JSON.stringify({ dsh: input.compatibilityDsh }),
    known_issues_json: JSON.stringify(input.knownIssues), changes: input.changes,
    issues_json: JSON.stringify(input.issues), test_evidence_json: JSON.stringify(input.testEvidence),
    token_cost: input.tokenCost, published_by: actor, upgrade_advice: input.upgradeAdvice, create_time: deps.now(),
  }
}

/**
 * Publish one offer with its price/trial/upgrade policy. Every rule failure is one 422
 * refusal and leaves the offer in draft; only a clean version goes public.
 * 浠ヤ环鏍?璇曠敤/鍗囩骇鏀跨瓥鍙戝竷鍟嗗搧銆備换涓€瑙勫垯澶辫触鍗充竴涓?422 鎷掔粷骞惰鍟嗗搧鍋滅暀鍦ㄨ崏绋匡紱鍙湁骞插噣鐨勭増鏈墠鍏紑銆? * @param deps - the writer and clock.
 * @param actor - the verified author.
 * @param packageName - the offer.
 * @param version - the version to put on sale; empty means the author's latest.
 * @param requestId - the idempotency key.
 * @param policy - the price and trial terms.
 * @returns the published offer view.
 */
export async function publishOffer(
  deps: PluginPublishingDeps, actor: string, packageName: string, version: string, requestId: string, policy: OfferPolicy,
): Promise<OfferView> {
  const manager = deps.writer.source.manager
  await requireVerifiedAuthor(manager, packageName, actor)
  const offer = await readOffer(manager, packageName)
  if (offer === undefined) throw refuse('GAME_NOT_FOUND', `no offer ${packageName}; refresh drafts first`, { packageName })
  const chosen = version.trim() === '' ? await latestVersion(manager, packageName) : version.trim()
  if (chosen === '') throw refuse('GAME_RULE_REFUSED', `plugin ${packageName} has no version to publish`, { packageName, reasons: 'version-missing' })
  const versionRow = await readVersion(manager, packageName, chosen)
  if (versionRow === undefined) throw refuse('GAME_RULE_REFUSED', `version ${chosen} of ${packageName} does not exist`, { packageName, reasons: 'version-missing' })
  const problems = await publishRuleProblems(manager, packageName, versionRow, policy)
  if (problems.length > 0) throw refuse('GAME_RULE_REFUSED', `offer ${packageName} cannot go public`, { packageName, reasons: problems.join(',') })
  const published = await deps.writer.run({
    businessKey: requestId, kind: 'plugin-publish',
    parts: [packageName, chosen, String(policy.priceVc), String(policy.trialTokens), String(policy.trialMinutes), policy.upgradeNotes],
    scope: `person:${actor}`,
  }, async transaction => await publishCore(deps, transaction, packageName, chosen, policy))
  return offerViewOf(published.value)
}

/** The transaction body of one offer publication. 涓€娆″晢鍝佸彂甯冪殑浜嬪姟浣撱€?*/
async function publishCore(
  deps: PluginPublishingDeps, manager: EntityManager, packageName: string, version: string, policy: OfferPolicy,
): Promise<PluginOfferEntity> {
  const offer = await readOffer(manager, packageName)
  if (offer === undefined) throw refuse('GAME_NOT_FOUND', `no offer ${packageName}`, { packageName })
  const next: PluginOfferEntity = {
    ...offer, status: 'public', price_vc: policy.priceVc, trial_tokens: policy.trialTokens,
    trial_minutes: policy.trialMinutes, upgrade_notes: policy.upgradeNotes,
    current_version: offer.current_version.trim() !== '' && compareSemver(version, offer.current_version) <= 0
      ? offer.current_version : version,
    update_time: deps.now(),
  }
  await manager.getRepository(PluginOfferSchema).save(next)
  return next
}

/** The version one trial or test-case run must preview: the offer's current storefront version. 涓€娆¤瘯鐢ㄦ垨娴嬭瘯妗堜緥杩愯蹇呴』棰勮鐨勭増鏈細鍟嗗搧鐨勫湪鍞綋鍓嶇増鏈€?*/
export interface CurrentVersion {
  readonly offer: PluginOfferEntity
  readonly version: string
}

/**
 * Resolve the exact version a trial or test-case run previews. It is always the offer's
 * `current_version` (falling back to the caller's declared version only when the storefront is
 * empty), and that version must really exist: a storefront pointing at a missing version row is
 * a 422, never a run against a different version. Holding a different or higher license does not
 * change this 鈥?a trial previews what is on sale now.
 * 瑙ｆ瀽涓€娆¤瘯鐢ㄦ垨娴嬭瘯妗堜緥杩愯瑕侀瑙堢殑绮剧‘鐗堟湰銆傚畠濮嬬粓鏄晢鍝佺殑 `current_version`锛堜粎褰撳湪鍞増鏈负绌烘椂鎵嶅洖閫€鍒? * 璋冪敤鏂瑰０鏄庣殑鐗堟湰锛夛紝涓旇鐗堟湰蹇呴』鐪熷疄瀛樺湪锛氬湪鍞増鏈寚鍚戠己澶辩増鏈鏄?422锛岀粷涓嶆嬁鍒殑鐗堟湰鍘昏窇銆傛寔鏈夊叾浠栨垨鏇撮珮
 * 鎺堟潈涓嶆敼鍙樿繖涓€鐐光€斺€旇瘯鐢ㄩ瑙堢殑鏄綋鍓嶅湪鍞増鏈€? * @param manager - the transaction/manager carrying the offer tables.
 * @param offerName - the offer.
 * @param declared - the caller's declared version, used only when current_version is empty.
 * @returns the offer and the exact version to run.
 */
export async function currentVersionWithin(
  manager: EntityManager, offerName: string, declared = '',
): Promise<CurrentVersion> {
  const offer = await readOffer(manager, offerName)
  if (offer === undefined) throw refuse('GAME_NOT_FOUND', `no plugin offer ${offerName}`, { offerName })
  const version = offer.current_version.trim() !== '' ? offer.current_version : declared.trim()
  if (version === '') throw refuse('GAME_RULE_REFUSED', `offer ${offerName} has no current version to run`, { offerName })
  if (await readVersion(manager, offerName, version) === undefined) {
    throw refuse('GAME_RULE_REFUSED', `offer ${offerName} current version ${version} has no version row`, { offerName, version })
  }
  return { offer, version }
}

/** The author's latest declared version, or '' when none exists. 浣滆€呮渶鏂板０鏄庣殑鐗堟湰锛涙病鏈夊垯涓虹┖銆?*/
async function latestVersion(manager: EntityManager, packageName: string): Promise<string> {
  const rows = await manager.getRepository(PluginVersionSchema).findBy({ offer_name: packageName })
  return rows.sort((left, right) => Number(right.create_time) - Number(left.create_time))[0]?.version ?? ''
}

/**
 * Delist one offer: new sales stop, every existing license survives.
 * 涓嬫灦涓€涓晢鍝侊細鍋滄鏂伴攢鍞紝鍏ㄩ儴瀛橀噺鎺堟潈淇濈暀銆? * @param deps - the writer and clock.
 * @param actor - the verified author.
 * @param packageName - the offer.
 * @param requestId - the idempotency key.
 * @returns the delisted offer view.
 */
export async function delistOffer(
  deps: PluginPublishingDeps, actor: string, packageName: string, requestId: string,
): Promise<OfferView> {
  const result = await deps.writer.run({
    businessKey: requestId, kind: 'plugin-delist', parts: [packageName, actor], scope: `person:${actor}`,
  }, async manager => await delistCore(deps, manager, actor, packageName))
  return offerViewOf(result.value)
}

/** The transaction body of one delisting. 涓€娆′笅鏋剁殑浜嬪姟浣撱€?*/
async function delistCore(deps: PluginPublishingDeps, manager: EntityManager, actor: string, packageName: string): Promise<PluginOfferEntity> {
  await requireVerifiedAuthor(manager, packageName, actor)
  const offer = await readOffer(manager, packageName)
  if (offer === undefined) throw refuse('GAME_NOT_FOUND', `no offer ${packageName}`, { packageName })
  if (offer.status === 'delisted') return offer
  if (offer.status !== 'public') throw refuse('GAME_CONFLICT', `offer ${packageName} is ${offer.status}, not on sale`, { packageName })
  const next: PluginOfferEntity = { ...offer, status: 'delisted', update_time: deps.now() }
  await manager.getRepository(PluginOfferSchema).save(next)
  return next
}

/** Whether one offer is currently on sale; used by orders. 鏌愪釜鍟嗗搧褰撳墠鏄惁鍦ㄥ敭锛涜鍗曚娇鐢ㄣ€?*/
export function onSale(row: PluginOfferEntity): boolean {
  return row.status === 'public' && row.current_version !== ''
}

/** Read one offer policy snapshot from an offer row. 浠庡晢鍝佽璇讳竴濂楁斂绛栧揩鐓с€?*/
export function policyOfOfferRow(row: PluginOfferEntity): OfferPolicy {
  return {
    priceVc: Number(row.price_vc), trialTokens: Number(row.trial_tokens),
    trialMinutes: Number(row.trial_minutes), upgradeNotes: row.upgrade_notes,
  }
}
