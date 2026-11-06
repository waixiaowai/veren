/**
 * The market: quote one listing, buy it, refund it, and recover a half-done grant.
 *
 * An order snapshots the version, price and fee it charged, so a later price
 * change cannot rewrite history. Payment and license are two committed steps on
 * purpose: if the license write fails, the order parks in `recovery` and the
 * recovery path grants it without charging again — the buyer is never asked to
 * pay twice for the plugin's own fault.
 *
 * 市场：报价一条目录、购买、退款，以及恢复半完成的授权。
 *
 * 订单快照其版本、价格与手续费，因此之后的改价无法改写历史。付款与授权刻意分成两个已提交步骤：
 * 若授权写入失败，订单停在 `recovery`，恢复路径在不再次收费的情况下补发授权——绝不会因为插件
 * 自身的故障要求买方付两次。
 *
 * @module @veren/economy/market
 */

import { chargeOf, economyError, type Party } from '@veren/economy-domain'
import type { EconomyOrderEntity } from '@veren/economy-store'
import { ensureAccountIn, postIn } from './ledger.ts'
import { payIn } from './holds.ts'
import { economicIds } from './ids.ts'
import { guardSpend } from './patron.ts'
import { parametersOf } from './policy.ts'
import { repositoriesOf, type EconomyRuntime } from './runtime.ts'
import { grantLicenseIn, revokeLicenseIn } from './rights.ts'

/** How long a quote stays valid before the buyer must confirm a new price. 报价有效期。 */
export const QUOTE_TTL_MS = 5 * 60 * 1000

/** One accepted quote. 一份被接受的报价。 */
export interface Quote {
  readonly listingId: string
  readonly versionId: string
  readonly price: number
  readonly fee: number
  readonly total: number
  readonly expiresAt: number
  /** Whether buyer and author share a controller; related trades never inform the market price. 买卖双方是否同一控制主体。 */
  readonly related: boolean
}

/**
 * Quote one visible listing for one buyer.
 * @param runtime - the runtime.
 * @param input - the listing and the buyer's controller.
 * @returns the quote, including the fee actually charged.
 */
export async function quoteListing(runtime: EconomyRuntime, input: {
  readonly listingId: string
  readonly buyerController: string
}): Promise<Quote> {
  const listing = await runtime.repos.listings.findOneBy({ id: input.listingId })
  if (listing === undefined) throw economyError('notFound', `no listing ${input.listingId}`, {})
  if (listing.status !== 'visible' || listing.current_version_id === null) {
    throw economyError('licenseInactive', `listing ${listing.id} is ${listing.status}`, {})
  }
  const parameters = await parametersOf(runtime)
  const charge = chargeOf(listing.price, parameters.market_fee_bps)
  return {
    listingId: listing.id, versionId: listing.current_version_id, price: charge.price, fee: charge.fee,
    total: charge.total, expiresAt: runtime.now() + QUOTE_TTL_MS,
    related: input.buyerController === listing.author_controller,
  }
}

/**
 * Buy one quoted listing, or return the order the key already created.
 * @param runtime - the runtime.
 * @param input - the quote, the buyer and the idempotency key.
 * @returns the granted order.
 */
export async function purchase(runtime: EconomyRuntime, input: {
  readonly quote: Quote
  readonly buyer: Party
  readonly idempotencyKey: string
}): Promise<EconomyOrderEntity> {
  const existing = await runtime.repos.orders.findOneBy({ idempotency_key: input.idempotencyKey })
  if (existing !== undefined) return existing
  await assertQuoteFresh(runtime, input.quote)
  await guardSpend(runtime, input.buyer.personId, input.quote.total, `order:${input.idempotencyKey}`)
  const orderId = await chargeOnce(runtime, input)
  return await grantOrPark(runtime, orderId)
}

/**
 * Refuse a quote whose version, price, fee or time no longer holds.
 * @param runtime - the runtime.
 * @param quote - the quote.
 */
async function assertQuoteFresh(runtime: EconomyRuntime, quote: Quote): Promise<void> {
  if (quote.expiresAt <= runtime.now()) throw economyError('priceStale', 'the quote expired', { field: 'quote' })
  const listing = await runtime.repos.listings.findOneBy({ id: quote.listingId })
  if (listing === undefined) throw economyError('priceStale', 'the listing no longer exists', { field: 'listingId' })
  const parameters = await parametersOf(runtime)
  const charge = chargeOf(listing.price, parameters.market_fee_bps)
  const versionChanged = listing.current_version_id !== quote.versionId
  if (versionChanged || charge.price !== quote.price || charge.fee !== quote.fee) {
    throw economyError('priceStale', 'the listing changed; confirm the new quote', { field: 'quote' })
  }
  if (listing.status !== 'visible') throw economyError('licenseInactive', `listing ${listing.id} is ${listing.status}`, {})
}

/**
 * Charge one buyer and record the order in the paid state.
 * @param runtime - the runtime.
 * @param input - the quote, buyer and key.
 * @returns the order id.
 */
async function chargeOnce(runtime: EconomyRuntime, input: {
  readonly quote: Quote
  readonly buyer: Party
  readonly idempotencyKey: string
}): Promise<string> {
  const listing = await runtime.repos.listings.findOneBy({ id: input.quote.listingId })
  if (listing === undefined) throw economyError('priceStale', 'the listing no longer exists', { field: 'listingId' })
  const buyer = await ensureAccountIn(runtime.repos, runtime, {
    ownerKind: 'person', ownerId: input.buyer.personId, controllerId: input.buyer.controllerId,
  })
  const author = await ensureAccountIn(runtime.repos, runtime, {
    ownerKind: 'person', ownerId: listing.author_id, controllerId: listing.author_controller,
  })
  const orderId = runtime.newId('order')
  await runtime.transaction(async manager => {
    await payIn(manager, runtime, {
      from: economicIds.account(buyer.id), to: economicIds.account(author.id), amount: input.quote.price,
      fee: input.quote.fee, businessKey: `order:${input.idempotencyKey}:pay`, kind: 'purchase', referenceId: orderId,
    })
    const now = runtime.now()
    await repositoriesOf(manager).orders.save({
      id: orderId, buyer_id: input.buyer.personId, buyer_controller: input.buyer.controllerId,
      listing_id: input.quote.listingId, version_id: input.quote.versionId, price: input.quote.price,
      fee: input.quote.fee, total: input.quote.total, status: 'paid',
      idempotency_key: input.idempotencyKey, transaction_id: null, create_time: now, update_time: now,
    })
  })
  return orderId
}

/**
 * Grant the license, parking the order in recovery when that write fails.
 * @param runtime - the runtime.
 * @param orderId - the paid order.
 * @returns the granted order.
 */
async function grantOrPark(runtime: EconomyRuntime, orderId: string): Promise<EconomyOrderEntity> {
  try {
    return await runtime.transaction(async manager => {
      const repos = repositoriesOf(manager)
      const order = await repos.orders.findOneBy({ id: orderId })
      if (order === undefined) throw economyError('notFound', `no order ${orderId}`, {})
      const listing = await repos.listings.findOneBy({ id: order.listing_id })
      if (listing === undefined) throw economyError('notFound', `no listing ${order.listing_id}`, {})
      await grantLicenseIn(manager, runtime, {
        orderId: order.id, ownerId: order.buyer_id, ownerController: order.buyer_controller,
        kind: listing.kind as 'tool' | 'skill', listingId: listing.id, versionId: order.version_id,
        mode: listing.license_mode, uses: listing.license_uses,
      })
      const granted: EconomyOrderEntity = { ...order, status: 'granted', update_time: runtime.now() }
      await repos.orders.save(granted)
      return granted
    })
  } catch (error: unknown) {
    await runtime.repos.orders.save({
      ...(await runtime.repos.orders.findOneBy({ id: orderId })) as EconomyOrderEntity,
      status: 'recovery', update_time: runtime.now(),
    })
    throw economyError('recoveryRequired', `order ${orderId} paid but not granted: ${String(error)}`, {})
  }
}

/**
 * Finish a parked order without charging again.
 * @param runtime - the runtime.
 * @param orderId - the parked order.
 * @returns the granted order.
 */
export async function recoverOrder(runtime: EconomyRuntime, orderId: string): Promise<EconomyOrderEntity> {
  const order = await runtime.repos.orders.findOneBy({ id: orderId })
  if (order === undefined) throw economyError('notFound', `no order ${orderId}`, {})
  if (order.status === 'granted') return order
  if (order.status !== 'recovery') throw economyError('stateConflict', `order ${orderId} is ${order.status}`, {})
  const listing = await runtime.repos.listings.findOneBy({ id: order.listing_id })
  if (listing === undefined) throw economyError('notFound', `no listing ${order.listing_id}`, {})
  return await runtime.transaction(async manager => {
    const repos = repositoriesOf(manager)
    await grantLicenseIn(manager, runtime, {
      orderId: order.id, ownerId: order.buyer_id, ownerController: order.buyer_controller,
      kind: listing.kind as 'tool' | 'skill', listingId: listing.id, versionId: order.version_id,
      mode: listing.license_mode, uses: listing.license_uses,
    })
    const granted: EconomyOrderEntity = { ...order, status: 'granted', update_time: runtime.now() }
    await repos.orders.save(granted)
    return granted
  })
}

/**
 * Refund one granted order in full: the author and the platform return what they
 * received and the license is revoked. A party that already spent the money
 * cannot be refunded, which fails loudly instead of minting the difference.
 * @param runtime - the runtime.
 * @param input - the order, the caller and the reason.
 * @returns the refunded order.
 */
export async function refundOrder(runtime: EconomyRuntime, input: {
  readonly orderId: string
  readonly actor: Party
  readonly reason: string
}): Promise<EconomyOrderEntity> {
  if (input.reason.trim() === '') throw economyError('reasonRequired', 'a refund needs a reason', { field: 'reason' })
  return await runtime.transaction(async manager => {
    const repos = repositoriesOf(manager)
    const order = await repos.orders.findOneBy({ id: input.orderId })
    if (order === undefined) throw economyError('notFound', `no order ${input.orderId}`, {})
    if (order.status === 'refunded') return order
    if (order.status !== 'granted') throw economyError('stateConflict', `order ${order.id} is ${order.status}`, {})
    const listing = await repos.listings.findOneBy({ id: order.listing_id })
    if (listing === undefined) throw economyError('notFound', `no listing ${order.listing_id}`, {})
    const buyer = await ensureAccountIn(repos, runtime, {
      ownerKind: 'person', ownerId: order.buyer_id, controllerId: order.buyer_controller,
    })
    const author = await ensureAccountIn(repos, runtime, {
      ownerKind: 'person', ownerId: listing.author_id, controllerId: listing.author_controller,
    })
    const legs = [
      { accountId: economicIds.account(author.id), bucket: 'available' as const, direction: 'debit' as const, amount: order.price },
      { accountId: runtime.recycle(), bucket: 'available' as const, direction: 'debit' as const, amount: order.fee },
      { accountId: economicIds.account(buyer.id), bucket: 'available' as const, direction: 'credit' as const, amount: order.total },
    ]
    await postIn(manager, runtime, {
      businessKey: `order:${order.id}:refund`, kind: 'refund', referenceId: order.id, legs,
    })
    const license = await repos.licenses.findOneBy({ order_id: order.id })
    if (license !== undefined) await revokeLicenseIn(manager, runtime, license.id, 'order-refunded')
    const refunded: EconomyOrderEntity = { ...order, status: 'refunded', update_time: runtime.now() }
    await repos.orders.save(refunded)
    return refunded
  })
}
