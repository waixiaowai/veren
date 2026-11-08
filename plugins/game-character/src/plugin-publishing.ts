/**
 * Author publishing: immutable version rows, the offer's price/trial/upgrade policy with its
 * publish validation, and delisting. A failed rule keeps the offer in draft; a delist stops
 * new sales but never revokes a license. Versions are append-only and the same version is
 * refused twice.
 *
 * 作者发布：不可变版本行、商品价格/试用/升级政策及其发布校验、以及下架。规则失败让商品留在草稿；下架停止新销售，
 * 但绝不撤销授权。版本只追加，同一版本二次发布被拒绝。
 *
 * @module @veren/game-character/plugin-publishing
 */

import type { EntityManager } from '@veren/orm'
import {
  PluginObservationSchema, PluginOfferSchema, PluginVersionSchema, type PluginOfferEntity,
} from './entities.ts'
import { refuse } from './errors.ts'
import { readOffer, readVersion, versionViewOf, type VersionView } from './plugin-drafts.ts'
import { requireVerifiedAuthor } from './plugin-claims.ts'
import { factsEntryOf, type PluginPermissionFact, type PluginSkillFact, type PluginToolFact } from './plugin-facts.ts'
import { compareSemver, observationProblems, publishProblems, type OfferPolicy } from './plugin-rules.ts'
import type { AtomicWriter } from './tx.ts'

/** The dependencies publishing commands need. 发布命令所需的依赖。 */
export interface PluginPublishingDeps {
  readonly writer: AtomicWriter
  readonly now: () => number
}

/** One offer as the author side reads it. 作者侧读到的商品。 */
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

/** Map one offer row onto its view. 把商品行映射为视图。 */
export function offerViewOf(row: PluginOfferEntity): OfferView {
  return {
    name: row.name, title: row.title, summary: row.summary, authorPerson: row.author_person, status: row.status,
    priceVc: Number(row.price_vc), trialTokens: Number(row.trial_tokens), trialMinutes: Number(row.trial_minutes),
    upgradeNotes: row.upgrade_notes, currentVersion: row.current_version,
  }
}

/** What one version publication declares. 一次版本发布声明的内容。 */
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
 * 作为已认证作者发布一个不可变新版本；同一版本被拒绝，且商品在显式发布前保持不变。
 * @param deps - the writer and clock.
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
  const result = await deps.writer.run({
    businessKey: requestId, kind: 'plugin-version',
    parts: [packageName, input.version, input.changes, input.tokenCost === 0 ? '0' : 'cost'], scope: `person:${actor}`,
  }, async manager => await versionCore(deps, manager, actor, packageName, input))
  return result.value
}

/** The transaction body of one version publication. 一次版本发布的事务体。 */
async function versionCore(
  deps: PluginPublishingDeps, manager: EntityManager, actor: string, packageName: string, input: VersionInput,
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
  return versionViewOf(row)
}

/**
 * Move the offer's storefront version forward when the just-published version is higher. The
 * comparison matches the domain's `upgradeOptions` SemVer rule, so equal or lower versions never
 * downgrade what buyers see, and an empty current version takes the first published one.
 * 新发布版本更高时把商品的在售版本前移。比较规则与 domain `upgradeOptions` 的 SemVer 一致，因此相等或更低版本
 * 绝不降低买家看到的版本；为空的在售版本取第一个发布版本。
 */
async function advanceCurrentVersion(
  deps: PluginPublishingDeps, manager: EntityManager, packageName: string, version: string,
): Promise<void> {
  const offer = await readOffer(manager, packageName)
  if (offer === undefined) throw refuse('GAME_NOT_FOUND', `no offer ${packageName}`, { packageName })
  const current = offer.current_version.trim()
  if (current !== '' && compareSemver(version, current) <= 0) return
  await manager.getRepository(PluginOfferSchema).save({ ...offer, current_version: version, update_time: deps.now() })
}

/** Build the stored version row from one declaration. 从一份声明构造入库版本行。 */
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
 * 以价格/试用/升级政策发布商品。任一规则失败即一个 422 拒绝并让商品停留在草稿；只有干净的版本才公开。
 * @param deps - the writer and clock.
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

/** The transaction body of one offer publication. 一次商品发布的事务体。 */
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

/** The version one trial or test-case run must preview: the offer's current storefront version. 一次试用或测试案例运行必须预览的版本：商品的在售当前版本。 */
export interface CurrentVersion {
  readonly offer: PluginOfferEntity
  readonly version: string
}

/**
 * Resolve the exact version a trial or test-case run previews. It is always the offer's
 * `current_version` (falling back to the caller's declared version only when the storefront is
 * empty), and that version must really exist: a storefront pointing at a missing version row is
 * a 422, never a run against a different version. Holding a different or higher license does not
 * change this — a trial previews what is on sale now.
 * 解析一次试用或测试案例运行要预览的精确版本。它始终是商品的 `current_version`（仅当在售版本为空时才回退到
 * 调用方声明的版本），且该版本必须真实存在：在售版本指向缺失版本行是 422，绝不拿别的版本去跑。持有其他或更高
 * 授权不改变这一点——试用预览的是当前在售版本。
 * @param manager - the transaction/manager carrying the offer tables.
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

/** The author's latest declared version, or '' when none exists. 作者最新声明的版本；没有则为空。 */
async function latestVersion(manager: EntityManager, packageName: string): Promise<string> {
  const rows = await manager.getRepository(PluginVersionSchema).findBy({ offer_name: packageName })
  return rows.sort((left, right) => Number(right.create_time) - Number(left.create_time))[0]?.version ?? ''
}

/** All publish-time problems for one offer version, including host tool agreement. 一个商品版本的全部发布期问题，含宿主工具一致性。 */
async function publishRuleProblems(
  manager: EntityManager, packageName: string,
  versionRow: { readonly tools_json: string; readonly permissions_json: string; readonly compatibility_json: string },
  policy: OfferPolicy,
): Promise<readonly string[]> {
  const observation = await manager.getRepository(PluginObservationSchema).findOneBy({ package_name: packageName })
  const hostEntry = observation === undefined ? factsEntryOf({ packageName }) : parseEntry(observation.facts_json, packageName)
  const declared = parseVersion(versionRow)
  const problems = publishProblems({
    authorVerified: true, versionExists: true, versionTools: declared.tools, hostTools: hostEntry.tools.map(tool => tool.name),
    permissions: declared.permissions, compatibilityDsh: declared.compatibilityDsh, policy,
  })
  return [...problems, ...observationProblems(hostEntry)]
}

/** Parse the observation facts JSON back into a facts entry, with honest defaults. 把观察事实 JSON 解析回事实条目，缺失即诚实默认。 */
function parseEntry(json: string, packageName: string): ReturnType<typeof factsEntryOf> {
  try {
    return { ...factsEntryOf({ packageName }), ...(JSON.parse(json) as Partial<ReturnType<typeof factsEntryOf>>) }
  } catch {
    return factsEntryOf({ packageName })
  }
}

/** Parse the version columns the publish rules compare. 解析发布规则要比较的版本列。 */
function parseVersion(row: { readonly tools_json: string; readonly permissions_json: string; readonly compatibility_json: string }): {
  readonly tools: readonly PluginToolFact[]
  readonly permissions: PluginPermissionFact
  readonly compatibilityDsh: string
} {
  const parse = <T>(text: string, fallback: T): T => {
    try {
      return JSON.parse(text) as T
    } catch {
      return fallback
    }
  }
  const compatibility = parse<{ readonly dsh?: unknown }>(row.compatibility_json, {})
  return {
    tools: parse<readonly PluginToolFact[]>(row.tools_json, []),
    permissions: parse<PluginPermissionFact>(row.permissions_json, {
      writesOutsideWorkspace: false, credentials: [], network: [], externalWrites: false, declared: false,
    }),
    compatibilityDsh: typeof compatibility.dsh === 'string' ? compatibility.dsh : '',
  }
}

/**
 * Delist one offer: new sales stop, every existing license survives.
 * 下架一个商品：停止新销售，全部存量授权保留。
 * @param deps - the writer and clock.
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

/** The transaction body of one delisting. 一次下架的事务体。 */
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

/** Whether one offer is currently on sale; used by orders. 某个商品当前是否在售；订单使用。 */
export function onSale(row: PluginOfferEntity): boolean {
  return row.status === 'public' && row.current_version !== ''
}

/** Read one offer policy snapshot from an offer row. 从商品行读一套政策快照。 */
export function policyOfOfferRow(row: PluginOfferEntity): OfferPolicy {
  return {
    priceVc: Number(row.price_vc), trialTokens: Number(row.trial_tokens),
    trialMinutes: Number(row.trial_minutes), upgradeNotes: row.upgrade_notes,
  }
}
