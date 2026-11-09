/**
 * Draft projection and store reads: the host snapshot becomes observations, and every
 * sellable package becomes one offer that stays `pending-owner` until an operator has
 * verified an author, then `draft` until that author publishes it. Base host capability
 * packages never become offers, and neither status may leak into the public store.
 *
 * 草稿投影与商店读取：宿主快照变成观察行，每个可售包变成一个商品——在 operator 认证作者前保持 `pending-owner`，
 * 认证后由作者发布前保持 `draft`。宿主基础能力包永不成为商品，两种状态都不得泄漏到公开商店。
 *
 * @module @veren/game-character/plugin-drafts
 */

import type { EntityManager } from '@veren/orm'
import {
  AuthorClaimSchema, CharacterSchema, PluginFeedbackSchema, PluginObservationSchema, PluginOfferSchema,
  PluginTestCaseSchema, PluginVersionSchema, type PluginOfferEntity,
} from './entities.ts'
import { refuse } from './errors.ts'
import type { PluginFactsEntry, PluginFactsPort } from './plugin-facts.ts'
import { contentHashesOf } from './plugin-snapshot-store.ts'
import { isBaseHostPackage, isPubliclyListable, statusForUnclaimedOffer, type OfferPolicy } from './plugin-rules.ts'
import type { AtomicWriter } from './tx.ts'

/** The dependencies the draft projection and store reads need. 草稿投影与商店读取所需的依赖。 */
export interface PluginDraftDeps {
  readonly writer: AtomicWriter
  readonly facts: PluginFactsPort
  readonly now: () => number
}

/** What one refresh did; every field is a count or an explicit fact. 一次刷新做了什么；每个字段都是计数或明确事实。 */
export interface RefreshReport {
  readonly observed: number
  /** Packages skipped because they are host base capability. 因属宿主基础能力而跳过的包。 */
  readonly skippedBase: readonly string[]
  /** New offer rows created by this refresh. 本次刷新新建的商品行数。 */
  readonly draftsCreated: number
  /** Existing draft/pending offers this refresh changed (author promotion etc.). 本次刷新改动过的草稿/待归属商品数。 */
  readonly draftsUpdated: number
  /** Offers still waiting for a verified author; they can never be sold. 仍在等待认证作者的商品；它们永不可售。 */
  readonly pendingOwner: readonly string[]
  readonly unknown: Readonly<Record<string, string>>
}

/** Read one author claim row. 读一行作者声明。 */
export async function readClaim(manager: EntityManager, packageName: string) {
  return await manager.getRepository(AuthorClaimSchema).findOneBy({ package_name: packageName })
}

/** Read one offer row. 读一行商品。 */
export async function readOffer(manager: EntityManager, name: string) {
  return await manager.getRepository(PluginOfferSchema).findOneBy({ name })
}

/** Read one stored version row. 读一行已存版本。 */
export async function readVersion(manager: EntityManager, offerName: string, version: string) {
  return await manager.getRepository(PluginVersionSchema).findOneBy({ offer_name: offerName, version })
}

/** Upsert one observation row from host facts. 用宿主事实 upsert 一行观察。 */
async function observe(manager: EntityManager, entry: PluginFactsEntry, now: number): Promise<void> {
  await manager.getRepository(PluginObservationSchema).save({
    package_name: entry.packageName, module_name: entry.moduleName, detected_version: entry.version,
    enabled: entry.enabled ? 1 : 0, fiber_phase: entry.fiberPhase,
    facts_json: JSON.stringify(entry), last_seen: now,
  })
}

/**
 * Project one host facts entry onto an offer row, idempotently: a published or delisted
 * offer is never downgraded by a refresh, and an offer without a verified author never
 * gets one from installation alone.
 * 把一条宿主事实幂等投影成商品行：已公开或已下架商品绝不被刷新降级；没有认证作者的商品也绝不因安装本身获得作者。
 * @returns what happened to this one package.
 */
async function projectOffer(
  deps: PluginDraftDeps, entry: PluginFactsEntry,
): Promise<{ readonly created: boolean; readonly updated: boolean; readonly status: string }> {
  const manager = deps.writer.source.manager
  const now = deps.now()
  const existing = await readOffer(manager, entry.packageName)
  const claim = await readClaim(manager, entry.packageName)
  const authorVerified = claim !== undefined && claim.status === 'verified'
  const author = authorVerified ? claim.person_id : ''
  if (existing !== undefined) {
    if (existing.status === 'public' || existing.status === 'delisted' || existing.status === 'suspended') {
      return { created: false, updated: false, status: existing.status }
    }
    if (authorVerified && existing.author_person !== author) {
      await manager.getRepository(PluginOfferSchema).save({ ...existing, author_person: author, status: 'draft', update_time: now })
      return { created: false, updated: true, status: 'draft' }
    }
    return { created: false, updated: false, status: existing.status }
  }
  const status = statusForUnclaimedOffer(authorVerified)
  const firstLine = entry.description.split('\n')[0]?.trim() ?? ''
  await insertOffer(deps, entry, author, status, firstLine, now)
  return { created: true, updated: false, status }
}

/** Insert one fresh offer, tolerating a concurrent projector that won the same package. 插入一个新商品，容忍并发投影者抢先写入同一包。 */
async function insertOffer(
  deps: PluginDraftDeps, entry: PluginFactsEntry, author: string, status: string, title: string, now: number,
): Promise<void> {
  try {
    await deps.writer.source.manager.getRepository(PluginOfferSchema).insert({
      name: entry.packageName, title: title === '' ? entry.packageName : title.slice(0, 200),
      summary: entry.description, author_person: author, status,
      price_vc: 0, trial_tokens: 0, trial_minutes: 0, upgrade_notes: '', current_version: '',
      create_time: now, update_time: now,
    })
  } catch (error: unknown) {
    if (error instanceof Error && /UNIQUE constraint failed/i.test(error.message)) return
    throw error
  }
}

/**
 * Read the host facts once and project every sellable package onto the offer table.
 * @param deps - the writer, the facts port and the clock.
 * @returns what the refresh observed, created and promoted.
 */
export async function refreshDrafts(deps: PluginDraftDeps): Promise<RefreshReport> {
  const snapshot = await deps.facts.snapshot()
  const pendingOwner: string[] = []
  const skippedBase: string[] = []
  const now = deps.now()
  let observed = 0
  let draftsCreated = 0
  let draftsUpdated = 0
  for (const entry of snapshot.entries) {
    if (entry.packageName.trim() === '') continue
    if (isBaseHostPackage(entry.packageName)) { skippedBase.push(entry.packageName); continue }
    await observe(deps.writer.source.manager, entry, now)
    observed += 1
    const projected = await projectOffer(deps, entry)
    if (projected.created) draftsCreated += 1
    if (projected.updated) draftsUpdated += 1
    if (projected.status === 'pending-owner') pendingOwner.push(entry.packageName)
  }
  return { observed, skippedBase, draftsCreated, draftsUpdated, pendingOwner, unknown: snapshot.unknown }
}

/** One public store card. 一张公开商店卡片。 */
export interface PluginCard {
  readonly name: string
  readonly title: string
  readonly summary: string
  readonly authorPerson: string
  readonly authorCredit: number
  readonly priceVc: number
  readonly trialTokens: number
  readonly trialMinutes: number
  readonly upgradeNotes: string
  readonly currentVersion: string
  readonly versionCount: number
}

/** Map one offer row onto a store card, joining author credit and published versions. 把商品行映射为商店卡片，并连接作者信用与已发布版本。 */
async function cardOf(deps: PluginDraftDeps, row: PluginOfferEntity): Promise<PluginCard> {
  const manager = deps.writer.source.manager
  const versions = await manager.getRepository(PluginVersionSchema).findBy({ offer_name: row.name })
  const author = row.author_person === '' ? undefined : await manager.getRepository(CharacterSchema).findOneBy({ person_id: row.author_person })
  return {
    name: row.name, title: row.title, summary: row.summary, authorPerson: row.author_person,
    authorCredit: author === undefined ? 0 : Number(author.credit),
    priceVc: Number(row.price_vc), trialTokens: Number(row.trial_tokens), trialMinutes: Number(row.trial_minutes),
    upgradeNotes: row.upgrade_notes, currentVersion: row.current_version, versionCount: versions.length,
  }
}

/** List every public offer, cheapest first. 列出全部公开商品，便宜在前。 */
export async function publicOffers(deps: PluginDraftDeps): Promise<readonly PluginCard[]> {
  const rows = await deps.writer.source.manager.getRepository(PluginOfferSchema).findBy({ status: 'public' })
  const cards: PluginCard[] = []
  for (const row of rows) cards.push(await cardOf(deps, row))
  return cards.sort((left, right) => left.priceVc - right.priceVc || left.name.localeCompare(right.name))
}

/** One parsed version declaration. 一份解析后的版本声明。 */
export interface VersionView {
  readonly version: string
  readonly tools: readonly { readonly name: string }[]
  readonly skills: readonly unknown[]
  readonly permissions: Readonly<Record<string, unknown>>
  readonly compatibility: Readonly<Record<string, unknown>>
  readonly knownIssues: readonly string[]
  readonly changes: string
  readonly issues: readonly string[]
  readonly testEvidence: readonly string[]
  readonly tokenCost: number
  readonly publishedBy: string
  readonly upgradeAdvice: string
  /** The immutable content hash of this version's snapshot; empty when it was never captured. 该版本快照的不可变内容哈希；从未抓取时为空。 */
  readonly contentHash: string
}

/** Parse one stored version row into its public view. 把一行已存版本解析为公开视图。 */
export function versionViewOf(row: {
  readonly version: string; readonly tools_json: string; readonly skills_json: string; readonly permissions_json: string
  readonly compatibility_json: string; readonly known_issues_json: string; readonly changes: string
  readonly issues_json: string; readonly test_evidence_json: string; readonly token_cost: number
  readonly published_by: string; readonly upgrade_advice: string
}, contentHash = ''): VersionView {
  return {
    version: row.version, tools: jsonOf(row.tools_json, []), skills: jsonOf(row.skills_json, []),
    permissions: jsonOf(row.permissions_json, {}), compatibility: jsonOf(row.compatibility_json, {}),
    knownIssues: jsonOf(row.known_issues_json, []), changes: row.changes, issues: jsonOf(row.issues_json, []),
    testEvidence: jsonOf(row.test_evidence_json, []), tokenCost: Number(row.token_cost),
    publishedBy: row.published_by, upgradeAdvice: row.upgrade_advice, contentHash,
  }
}

/** Parse one JSON column, falling back to a empty value instead of throwing. 解析一个 JSON 列，失败时回退到空值而不抛错。 */
function jsonOf<T>(text: string, fallback: T): T {
  try {
    return JSON.parse(text) as T
  } catch {
    return fallback
  }
}

/** One offer detail: card plus version history and the maintenance evidence. 一个商品详情：卡片加版本历史与维护证据。 */
export interface PluginDetail extends PluginCard {
  readonly knownIssues: readonly string[]
  readonly versions: readonly VersionView[]
  readonly feedbackCount: number
  readonly passingTests: number
}

/** Read one public offer detail, refusing anything that is not publicly listable. 读一个公开商品详情，拒绝任何不可公开的状态。 */
export async function offerDetail(deps: PluginDraftDeps, name: string): Promise<PluginDetail> {
  const manager = deps.writer.source.manager
  const row = await readOffer(manager, name)
  if (row === undefined || !isPubliclyListable(row.status)) throw refuse('GAME_NOT_FOUND', `no public plugin ${name}`, { name })
  const card = await cardOf(deps, row)
  const hashes = await contentHashesOf(manager, [name])
  const versions = (await manager.getRepository(PluginVersionSchema).findBy({ offer_name: name }))
    .sort((left, right) => right.version.localeCompare(left.version))
    .map(version => versionViewOf(version, hashes.get(`${name}@${version.version}`) ?? ''))
  const feedback = await manager.getRepository(PluginFeedbackSchema).findBy({ offer_name: name, visibility: 'public' })
  const tests = await manager.getRepository(PluginTestCaseSchema).findBy({ offer_name: name, status: 'pass' })
  const current = versions.find(version => version.version === row.current_version)
  return {
    ...card, versions, knownIssues: current?.knownIssues ?? [],
    feedbackCount: feedback.length, passingTests: tests.length,
  }
}

/** List the drafts one principal may manage: the operator sees all, a person sees own or claimed. 列出主体可管理的草稿：operator 看全部，人物看自己的或自己声明的。 */
export async function draftsFor(deps: PluginDraftDeps, principal: { readonly personId: string; readonly canActForAny: boolean }): Promise<readonly PluginCard[]> {
  const manager = deps.writer.source.manager
  const rows = (await manager.getRepository(PluginOfferSchema).find())
    .filter(row => row.status === 'pending-owner' || row.status === 'draft')
  const cards: PluginCard[] = []
  for (const row of rows) {
    if (principal.canActForAny || row.author_person === principal.personId) { cards.push(await cardOf(deps, row)); continue }
    const claim = await readClaim(manager, row.name)
    if (claim !== undefined && claim.person_id === principal.personId) cards.push(await cardOf(deps, row))
  }
  return cards.sort((left, right) => left.name.localeCompare(right.name))
}

/** Read one observation row, used by publish validation to compare declared tools with host-registered ones. 读一行观察，用于发布校验把声明工具与宿主已注册工具对照。 */
export async function observationFactOf(deps: PluginDraftDeps, packageName: string): Promise<PluginFactsEntry | undefined> {
  const row = await deps.writer.source.manager.getRepository(PluginObservationSchema).findOneBy({ package_name: packageName })
  if (row === undefined) return undefined
  return jsonOf<PluginFactsEntry | undefined>(row.facts_json, undefined)
}

/** Read the offer policy of one row. 读一行的商品政策。 */
export function policyOfOffer(row: {
  readonly price_vc: number; readonly trial_tokens: number; readonly trial_minutes: number; readonly upgrade_notes: string
}): OfferPolicy {
  return {
    priceVc: Number(row.price_vc), trialTokens: Number(row.trial_tokens),
    trialMinutes: Number(row.trial_minutes), upgradeNotes: row.upgrade_notes,
  }
}
