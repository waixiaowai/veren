/**
 * Orders, licenses and upgrades: one purchase writes the order snapshot, pays the author and
 * grants one exact version in one transaction; the journal key makes retries replay instead of
 * charging twice, and a second request for an owned version returns the existing license.
 *
 * 订单、授权与升级：一次购买在同一事务内写订单快照、支付作者并授予一个精确版本；日志键让重试重放而不是二次
 * 扣费，对已拥有版本的第二个请求返回已有授权。
 *
 * @module @veren/game-character/plugin-orders
 */

import { fingerprintOf, type SharedLicenseOrigin } from '@veren/game-domain'
import type { EntityManager } from '@veren/orm'
import { PluginLicenseSchema, PluginOfferSchema, PluginOrderSchema, type PluginLicenseEntity, type PluginOrderEntity } from './entities.ts'
import { refuse } from './errors.ts'
import { readOffer, readVersion } from './plugin-drafts.ts'
import { requireVerifiedAuthor } from './plugin-claims.ts'
import { onSale, policyOfOfferRow } from './plugin-publishing.ts'
import { policyJsonOf, upgradeIsFree } from './plugin-rules.ts'
import { sharedGrantsFor } from './studio-licenses.ts'
import { SYSTEM_ACCOUNTS } from './wallet.ts'
import type { AtomicWriter } from './tx.ts'

/** The wallet account that carries plugin revenue between buyer and author. 承载插件收入、连接买方与作者的账户。 */
export const PLUGIN_REVENUE_ACCOUNT = SYSTEM_ACCOUNTS.plugins

/** The dependencies orders need. 订单所需的依赖。 */
export interface PluginOrderDeps {
  readonly writer: AtomicWriter
  readonly now: () => number
  readonly newId: (prefix: string) => string
}
/** One order as callers read it. 调用方读到的订单。 */export interface OrderView {
  readonly id: string
  readonly buyer: string
  readonly offerName: string
  readonly version: string
  readonly priceVc: number
  readonly authorPerson: string
  readonly status: string
  readonly createTime: number
}
/** The granted scope of one license: the exact tools/skills of the licensed version. 一条授权的授予范围：被授权版本的精确工具/技能。 */
export interface LicenseScope {
  readonly tools: readonly { readonly name: string }[]
  readonly skills: readonly unknown[]
  readonly tokenCost: number
}
/** One effective license as the runner reads it; a delist never revokes a grant. 运行器读取的一条有效授权；下架绝不撤销授权。 */
export interface LicenseGrant {
  readonly licenseId: string
  readonly personId: string
  readonly offerName: string
  readonly version: string
  readonly scope: LicenseScope
  readonly orderId: string
  readonly createTime: number
  /** Where a studio-shared licence came from; absent on a personal grant. 工作室共享授权的来源；个人授权上没有。 */
  readonly sharedFrom?: SharedLicenseOrigin
}
/** What one purchase returned. 一次购买返回的内容。 */
export interface PluginPurchaseResult {
  readonly order: OrderView
  readonly license: LicenseGrant
  /** True when the buyer already owned this exact version; nothing was charged. 买方已拥有该精确版本时为真；未收费。 */
  readonly alreadyOwned: boolean
}
/** Map one order row onto its view. 把订单行映射为视图。 */
function orderViewOf(row: PluginOrderEntity): OrderView {
  return {
    id: row.id, buyer: row.buyer, offerName: row.offer_name, version: row.version,
    priceVc: Number(row.price_vc), authorPerson: row.author_person, status: row.status,
    createTime: Number(row.create_time),
  }
}
/** Map one license row onto its grant view, parsing the stored scope honestly. 把授权行映射为授予视图，诚实解析已存范围。 */
function licenseViewOf(row: PluginLicenseEntity): LicenseGrant {
  return {
    licenseId: row.id, personId: row.person_id, offerName: row.offer_name, version: row.version,
    scope: scopeOfJson(row.scope_json), orderId: row.order_id, createTime: Number(row.create_time),
  }
}
/** Parse one stored scope; malformed history reads as an empty grant instead of inventing tools. 解析已存范围；畸形历史读作空授予而不编造工具。 */
function scopeOfJson(json: string): LicenseScope {
  try {
    const parsed = JSON.parse(json) as { readonly tools?: unknown; readonly skills?: unknown; readonly tokenCost?: unknown }
    return {
      tools: Array.isArray(parsed.tools) ? parsed.tools.filter((tool): tool is { readonly name: string } =>
        typeof tool === 'object' && tool !== null && typeof (tool as { readonly name?: unknown }).name === 'string') : [],
      skills: Array.isArray(parsed.skills) ? parsed.skills : [],
      tokenCost: typeof parsed.tokenCost === 'number' ? parsed.tokenCost : 0,
    }
  } catch {
    return { tools: [], skills: [], tokenCost: 0 }
  }
}
/** Parse one stored JSON column, falling back instead of throwing. 解析一个已存 JSON 列，失败时回退而不抛错。 */
function parseJson<T>(text: string, fallback: T): T {
  try {
    return JSON.parse(text) as T
  } catch {
    return fallback
  }
}
/** The deterministic license id of one (person, offer, version): the unique index and this id agree. 某个（人、商品、版本）的确定授权 id：与唯一索引一致。 */
function licenseIdOf(personId: string, offerName: string, version: string): string {
  return `license_${fingerprintOf([personId, offerName, version])}`
}
/** Read one license row. 读一行授权。 */
async function licenseOf(manager: EntityManager, personId: string, offerName: string, version: string): Promise<PluginLicenseEntity | undefined> {
  return await manager.getRepository(PluginLicenseSchema).findOneBy({ person_id: personId, offer_name: offerName, version })
}
/** Read the order that granted one license, when it exists. 读授予某授权的订单（若存在）。 */
async function orderOfLicense(manager: EntityManager, license: PluginLicenseEntity): Promise<PluginOrderEntity | undefined> {
  if (license.order_id === '') return undefined
  return await manager.getRepository(PluginOrderSchema).findOneBy({ id: license.order_id })
}
/**
 * Buy one exact offer version as one person, atomically and idempotently.
 * 以一个人身份原子且幂等地购买某个精确商品版本。
 * @returns order, license and whether the buyer already owned it. 订单、授权以及买方是否已拥有。
 */
export async function purchase(
  deps: PluginOrderDeps, buyer: string, offerName: string, version: string, requestId: string,
): Promise<PluginPurchaseResult> {
  const manager = deps.writer.source.manager
  const offer = await requireBuyableOffer(manager, offerName, version)
  const businessKey = `${offerName}@${version}@${buyer}@${requestId}`
  const result = await deps.writer.run({
    businessKey, kind: 'plugin-order',
    parts: [offerName, version, buyer, String(offer.price_vc), offer.author_person], scope: `person:${buyer}`,
  }, async transaction => await purchaseCore(deps, transaction, offerName, version, buyer, businessKey))
  return result.value
}
/** Require one offer to be on sale and to contain the chosen version. 要求商品在售且包含所选版本。 */
async function requireBuyableOffer(manager: EntityManager, offerName: string, version: string) {
  const offer = await readOffer(manager, offerName)
  if (offer === undefined) throw refuse('GAME_NOT_FOUND', `no plugin offer ${offerName}`, { offerName })
  if (!onSale(offer)) throw refuse('GAME_CONFLICT', `plugin ${offerName} is not on sale`, { offerName, status: offer.status })
  if (await readVersion(manager, offerName, version) === undefined) {
    throw refuse('GAME_NOT_FOUND', `plugin ${offerName} has no version ${version}`, { offerName, version })
  }
  await requireVerifiedAuthor(manager, offerName, offer.author_person)
  return offer
}
/** The transaction body of one purchase: order snapshot, payment, income and license. 一次购买的事务体：订单快照、付款、收入与授权。 */
async function purchaseCore(
  deps: PluginOrderDeps, manager: EntityManager, offerName: string, version: string, buyer: string, businessKey: string,
): Promise<PluginPurchaseResult> {
  const existing = await licenseOf(manager, buyer, offerName, version)
  if (existing !== undefined) return { order: await existingOrderView(manager, existing), license: licenseViewOf(existing), alreadyOwned: true }
  const offer = await requireBuyableOffer(manager, offerName, version)
  const now = deps.now()
  const policy = policyOfOfferRow(offer)
  const order: PluginOrderEntity = {
    id: deps.newId('order'), business_key: businessKey, buyer, offer_name: offerName, version,
    price_vc: policy.priceVc, author_person: offer.author_person, policy_json: policyJsonOf(policy),
    status: 'paid', create_time: now,
  }
  await manager.getRepository(PluginOrderSchema).insert({ ...order })
  await deps.writer.wallet.transferWithin(manager, {
    businessKey: `${businessKey}:pay`, kind: 'pay', referenceId: order.id,
    amount: policy.priceVc, from: buyer, to: PLUGIN_REVENUE_ACCOUNT,
  })
  await deps.writer.wallet.transferWithin(manager, {
    businessKey: `${businessKey}:income`, kind: 'pay', referenceId: order.id,
    amount: policy.priceVc, from: PLUGIN_REVENUE_ACCOUNT, to: offer.author_person,
  })
  const licensed = await grantLicense(manager, buyer, offerName, version, order.id, now)
  return { order: orderViewOf(order), license: licensed, alreadyOwned: false }
}
/** Grant one exact-version license; the deterministic id makes the unique index the last guard. 授予精确版本授权；确定 id 让唯一索引成为最后一道防线。 */
async function grantLicense(
  manager: EntityManager, personId: string, offerName: string, version: string, orderId: string, now: number,
): Promise<LicenseGrant> {
  const versionRow = await readVersion(manager, offerName, version)
  const scope = versionRow === undefined
    ? '{}'
    : JSON.stringify({
      tools: parseJson(versionRow.tools_json, []), skills: parseJson(versionRow.skills_json, []),
      tokenCost: Number(versionRow.token_cost),
    })
  const row: PluginLicenseEntity = {
    id: licenseIdOf(personId, offerName, version), person_id: personId, offer_name: offerName,
    version, order_id: orderId, scope_json: scope, create_time: now,
  }
  try {
    await manager.getRepository(PluginLicenseSchema).insert({ ...row })
  } catch (error: unknown) {
    if (error instanceof Error && /UNIQUE constraint failed/i.test(error.message)) {
      const raced = await licenseOf(manager, personId, offerName, version)
      if (raced !== undefined) return licenseViewOf(raced)
    }
    throw error
  }
  return licenseViewOf(row)
}
/** Read the order behind an existing license, or an empty order view when a free grant has none. 读已有授权背后的订单；免费授予没有订单时返回空视图。 */
async function existingOrderView(manager: EntityManager, license: PluginLicenseEntity): Promise<OrderView> {
  const order = await orderOfLicense(manager, license)
  if (order !== undefined) return orderViewOf(order)
  return {
    id: '', buyer: license.person_id, offerName: license.offer_name, version: license.version,
    priceVc: 0, authorPerson: '', status: 'granted', createTime: Number(license.create_time),
  }
}
/** List one person's effective licenses, newest first: a suspended offer is isolated and not granted to runs, a delisted one still is. The list also carries the active studio grants of every studio the person currently belongs to, each with its provenance; a combination the person already owns personally is not repeated. 列出某人的有效授权，新的在前：已隔离商品不参与运行，已下架商品仍然有效。列表还带上此人当前所属各工作室的 active 共享（含来源）；个人已拥有的同一组合不重复出现。 */
export async function licensesOf(deps: PluginOrderDeps, personId: string): Promise<readonly LicenseGrant[]> {
  const manager = deps.writer.source.manager
  const rows = await manager.getRepository(PluginLicenseSchema).findBy({ person_id: personId })
  const grants: LicenseGrant[] = []
  for (const row of rows) {
    const offer = await readOffer(manager, row.offer_name)
    if (offer !== undefined && offer.status === 'suspended') continue
    grants.push(licenseViewOf(row))
  }
  const owned = new Set(grants.map(grant => `${grant.offerName}@${grant.version}`))
  for (const { grant, source } of await sharedGrantsFor(deps.writer, personId)) {
    const key = `${grant.offer_name}@${grant.version}`
    if (owned.has(key)) continue
    owned.add(key)
    grants.push({
      ...licenseViewOf(source), personId, createTime: Number(grant.create_time),
      sharedFrom: { studioId: grant.studio_id, grantId: grant.id, sourceLicenseId: grant.source_license_id },
    })
  }
  return grants.sort((left, right) => right.createTime - left.createTime)
}
/** List one person's orders, newest first. 列出某人的订单，新的在前。 */
export async function ordersOf(deps: PluginOrderDeps, buyer: string): Promise<readonly OrderView[]> {
  const rows = await deps.writer.source.manager.getRepository(PluginOrderSchema).findBy({ buyer })
  return rows.map(orderViewOf).sort((left, right) => right.createTime - left.createTime)
}
/** What one upgrade did. 一次升级做了什么。 */
export interface UpgradeResult {
  readonly license: LicenseGrant
  readonly paid: boolean
  readonly alreadyOwned: boolean
}
/**
 * Upgrade one bought plugin to another version: same-major upgrades are free, a new major
 * goes through the order flow, and the old license always survives.
 * 把一个已购插件升级到另一版本：同 major 免费，新 major 走订单，旧授权永远保留。
 * @returns the license result and whether this upgrade was paid. 授权结果以及本次升级是否付费。
 */
export async function upgrade(
  deps: PluginOrderDeps, buyer: string, offerName: string, targetVersion: string, requestId: string,
): Promise<UpgradeResult> {
  const manager = deps.writer.source.manager
  const licenses = await licensesOf(deps, buyer)
  const owned = licenses.filter(license => license.offerName === offerName)
  if (owned.length === 0) throw refuse('GAME_NOT_OWNER', `${buyer} owns no license of ${offerName}`, { offerName })
  const current = owned[0]
  if (current === undefined) throw refuse('GAME_NOT_OWNER', `${buyer} owns no license of ${offerName}`, { offerName })
  const existing = await licenseOf(manager, buyer, offerName, targetVersion)
  if (existing !== undefined) return { license: licenseViewOf(existing), paid: false, alreadyOwned: true }
  const offer = await readOffer(manager, offerName)
  if (offer === undefined) throw refuse('GAME_NOT_FOUND', `no plugin offer ${offerName}`, { offerName })
  if (await readVersion(manager, offerName, targetVersion) === undefined) {
    throw refuse('GAME_NOT_FOUND', `plugin ${offerName} has no version ${targetVersion}`, { offerName, version: targetVersion })
  }
  if (!upgradeIsFree(current.version, targetVersion)) return await paidUpgrade(deps, buyer, offerName, targetVersion, requestId)
  if (offer.status === 'delisted' || offer.status === 'suspended') {
    throw refuse('GAME_CONFLICT', `plugin ${offerName} is ${offer.status}; no free upgrade is issued while it is off sale`, { offerName })
  }
  const result = await deps.writer.run({
    businessKey: requestId, kind: 'plugin-upgrade', parts: [offerName, targetVersion, buyer, current.version], scope: `person:${buyer}`,
  }, async transaction => await freeUpgradeCore(deps, transaction, buyer, offer, targetVersion))
  return { license: result.value, paid: false, alreadyOwned: false }
}
/** A new major version is bought through the ordinary order flow at the current price. 新 major 版本按当前价格走普通订单。 */
async function paidUpgrade(
  deps: PluginOrderDeps, buyer: string, offerName: string, targetVersion: string, requestId: string,
): Promise<UpgradeResult> {
  const bought = await purchase(deps, buyer, offerName, targetVersion, requestId)
  return { license: bought.license, paid: !bought.alreadyOwned, alreadyOwned: bought.alreadyOwned }
}
/** The transaction body of one free upgrade: a zero-price audit order and the new license, old license untouched. 一次免费升级的事务体：零价审计订单与新授权，旧授权不动。 */
async function freeUpgradeCore(
  deps: PluginOrderDeps, manager: EntityManager, buyer: string, offer: { readonly name: string; readonly author_person: string; readonly price_vc: number }, targetVersion: string,
): Promise<LicenseGrant> {
  const now = deps.now()
  const order: PluginOrderEntity = {
    id: deps.newId('order'), business_key: `${offer.name}@${targetVersion}@${buyer}:upgrade`, buyer,
    offer_name: offer.name, version: targetVersion, price_vc: 0, author_person: offer.author_person,
    policy_json: policyJsonOf({ priceVc: 0, trialTokens: 0, trialMinutes: 0, upgradeNotes: 'free maintenance upgrade' }),
    status: 'paid', create_time: now,
  }
  await manager.getRepository(PluginOrderSchema).insert({ ...order })
  return await grantLicense(manager, buyer, offer.name, targetVersion, order.id, now)
}
/** Read one public offer with its current version, used by the trial and feedback flows. 读一个公开商品及其当前版本，供试用与反馈流程使用。 */
export async function publicOfferOf(manager: EntityManager, offerName: string) {
  const offer = await manager.getRepository(PluginOfferSchema).findOneBy({ name: offerName })
  if (offer === undefined || offer.status !== 'public') throw refuse('GAME_NOT_FOUND', `no public plugin ${offerName}`, { offerName })
  return offer
}
