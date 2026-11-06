/**
 * Market, rights and mount acceptance: a purchase charges once and grants one
 * fixed-version license, a counted license consumes once per execution, a skill
 * refuses to mount without its tool, a stale quote is refused, related trades are
 * excluded from the price reference, and a half-done grant recovers without a
 * second charge.
 *
 * 市场、权利与装配验收：一次购买只扣一次并发放一份固定版本授权、次数型授权每次执行只消耗一次、
 * 缺道具的技能拒绝装配、过期报价被拒、关联交易被排除在价格参考外，半完成的授权恢复时不二次收费。
 */

import { describe, expect, it } from 'vitest'
import { searchListings } from '../src/catalog.ts'
import type { EconomyVersionEntity } from '@veren/economy-store'
import { balanceOf, boot, credit, errorCodeOf, party, sibling, type Harness } from './support/harness.ts'

/** One published tool listing plus its version. 一条已发布的道具目录及其版本。 */
interface Product {
  readonly listingId: string
  readonly versionId: string
}

/**
 * Drive one production order from draft to a published listing.
 * @param harness - the harness.
 * @param options - kind, title, price, dependency and idempotency key.
 * @returns the published product ids.
 */
async function publishProduct(harness: Harness, options: {
  readonly kind: 'tool' | 'skill'
  readonly title: string
  readonly price: number
  readonly licenseMode?: 'permanent' | 'uses'
  readonly licenseUses?: number
  readonly dependencies?: readonly string[]
  readonly testEvidence?: readonly string[]
  readonly key: string
}): Promise<Product> {
  const author = party('author')
  const craft = await harness.economy.crafts.create({
    author, kind: options.kind, title: options.title, artifactRef: `artifact://${options.title}`,
    dependencies: options.dependencies ?? [], testEvidence: options.testEvidence ?? ['spec passed'],
    price: options.price, licenseMode: options.licenseMode ?? 'permanent', licenseUses: options.licenseUses,
    idempotencyKey: options.key,
  })
  await harness.economy.crafts.fund({ craftId: craft.id, actor: author })
  await harness.economy.crafts.advance({ craftId: craft.id, actor: author, to: 'testing' })
  await harness.economy.crafts.advance({ craftId: craft.id, actor: author, to: 'review' })
  const published = await harness.economy.crafts.review({ craftId: craft.id, reviewer: party('reviewer'), verdict: 'approve' })
  const listing = (await harness.runtime.repos.listings.findBy({ author_id: author.personId }))
    .find(row => row.title === options.title)
  if (listing === undefined || published.version_id === null) throw new Error('product was not published')
  return { listingId: listing.id, versionId: published.version_id }
}

/**
 * Buy one product as one buyer.
 * @param harness - the harness.
 * @param who - the buyer.
 * @param product - the listing.
 * @param key - the idempotency key.
 * @returns the granted order.
 */
async function buy(harness: Harness, who: ReturnType<typeof party>, product: Product, key: string) {
  const quote = await harness.economy.market.quote({ listingId: product.listingId, buyerController: who.controllerId })
  return { quote, order: await harness.economy.market.buy({ quote, buyer: who, idempotencyKey: key }) }
}

describe('purchase and license', () => {
  it('charges price plus fee once and grants the snapshotted version', async () => {
    const harness = await boot()
    try {
      const author = party('author')
      const buyer = party('buyer')
      await credit(harness, author, 100)
      await credit(harness, buyer, 200)
      const product = await publishProduct(harness, { kind: 'tool', title: 'web-fetch-plus', price: 50, key: 'p1' })
      const { quote, order } = await buy(harness, buyer, product, 'o1')
      expect(quote.fee).toBe(1)
      expect(quote.total).toBe(51)
      expect(order.status).toBe('granted')
      expect(await balanceOf(harness, buyer)).toEqual({ available: 149, held: 0 })
      expect(await balanceOf(harness, author)).toEqual({ available: 130, held: 0 })
      const licenses = await harness.economy.rights.list({ ownerId: buyer.personId })
      expect(licenses).toHaveLength(1)
      expect(licenses[0]?.version_id).toBe(product.versionId)
      expect(licenses[0]?.mode).toBe('permanent')
    } finally {
      await harness.dispose()
    }
  })

  it('refuses a quote whose price or version changed and an expired quote', async () => {
    const harness = await boot()
    try {
      const author = party('author')
      const buyer = party('buyer')
      await credit(harness, author, 100)
      await credit(harness, buyer, 200)
      const product = await publishProduct(harness, { kind: 'tool', title: 'priced', price: 50, key: 'p2' })
      const { quote } = await buyUnused(harness, buyer, product)
      const listing = await harness.runtime.repos.listings.findOneBy({ id: product.listingId })
      await harness.runtime.repos.listings.save({ ...(listing as NonNullable<typeof listing>), price: 70 })
      expect(await errorCodeOf(harness.economy.market.buy({ quote, buyer, idempotencyKey: 'o2' }))).toBe('ECON_PRICE_STALE')
      const fresh = await harness.economy.market.quote({ listingId: product.listingId, buyerController: buyer.controllerId })
      expect(await errorCodeOf(harness.economy.market.buy({
        quote: { ...fresh, expiresAt: 0 }, buyer, idempotencyKey: 'o3',
      }))).toBe('ECON_PRICE_STALE')
    } finally {
      await harness.dispose()
    }
  })

  it('refuses a delisted listing', async () => {
    const harness = await boot()
    try {
      const author = party('author')
      await credit(harness, author, 100)
      const product = await publishProduct(harness, { kind: 'tool', title: 'gone', price: 10, key: 'p3' })
      await harness.economy.crafts.delist({ listingId: product.listingId, actor: author, reason: 'unsafe' })
      const visible = await searchListings(harness.runtime, {})
      expect(visible.map(row => row.id)).not.toContain(product.listingId)
      expect(await errorCodeOf(harness.economy.market.quote({
        listingId: product.listingId, buyerController: author.controllerId,
      }))).toBe('ECON_LICENSE_INACTIVE')
    } finally {
      await harness.dispose()
    }
  })
})

describe('counted licenses', () => {
  it('consumes once per execution and exhausts at zero', async () => {
    const harness = await boot()
    try {
      const author = party('author')
      const buyer = party('buyer')
      await credit(harness, author, 100)
      await credit(harness, buyer, 200)
      const product = await publishProduct(harness, {
        kind: 'tool', title: 'counted', price: 10, licenseMode: 'uses', licenseUses: 2, key: 'p4',
      })
      const { order } = await buy(harness, buyer, product, 'o4')
      const licenses = await harness.economy.rights.list({ ownerId: buyer.personId })
      const licenseId = licenses[0]?.id as string
      expect(licenses[0]?.remaining_uses).toBe(2)
      await harness.economy.rights.consume({ licenseId, executionId: `${order.id}:run-1` })
      await harness.economy.rights.consume({ licenseId, executionId: `${order.id}:run-1` })
      expect((await harness.economy.rights.list({ ownerId: buyer.personId }))[0]?.remaining_uses).toBe(1)
      await harness.economy.rights.consume({ licenseId, executionId: `${order.id}:run-2` })
      expect((await harness.economy.rights.list({ ownerId: buyer.personId }))[0]?.status).toBe('exhausted')
      expect(await errorCodeOf(harness.economy.rights.consume({ licenseId, executionId: `${order.id}:run-3` })))
        .toBe('ECON_LICENSE_INACTIVE')
    } finally {
      await harness.dispose()
    }
  })
})

describe('mounting', () => {
  it('mounts a tool and a skill whose dependency is held, and refuses the skill without it', async () => {
    const harness = await boot()
    try {
      const author = party('author')
      const buyer = party('buyer')
      const other = party('other')
      await credit(harness, author, 100)
      await credit(harness, buyer, 200)
      const tool = await publishProduct(harness, { kind: 'tool', title: 'base-tool', price: 10, key: 'p5' })
      const skill = await publishProduct(harness, {
        kind: 'skill', title: 'how-to-base', price: 5, dependencies: [tool.versionId], key: 'p6',
      })
      await buy(harness, buyer, tool, 'o5')
      await buy(harness, buyer, skill, 'o6')
      const mounted = await harness.economy.mounts.assemble({
        personId: buyer.personId, sessionId: 's1',
        toolVersionIds: [tool.versionId], skillVersionIds: [skill.versionId],
      })
      expect(mounted.rejected).toEqual([])
      expect(mounted.mounted.sort()).toEqual([tool.versionId, skill.versionId].sort())
      const refused = await harness.economy.mounts.assemble({
        personId: other.personId, sessionId: 's2', toolVersionIds: [], skillVersionIds: [skill.versionId],
      })
      expect(refused.rejected.map(entry => entry.code)).toEqual(['ECON_LICENSE_INACTIVE'])
    } finally {
      await harness.dispose()
    }
  })
})

describe('related trades', () => {
  it('flags a controller buying from itself and excludes it from the price reference', async () => {
    const harness = await boot()
    try {
      const author = party('author')
      const self = sibling('author-as-buyer', author)
      await credit(harness, author, 100)
      await credit(harness, self, 200)
      const product = await publishProduct(harness, { kind: 'tool', title: 'related', price: 50, key: 'p7' })
      const quote = await harness.economy.market.quote({ listingId: product.listingId, buyerController: self.controllerId })
      expect(quote.related).toBe(true)
      await harness.economy.market.buy({ quote, buyer: self, idempotencyKey: 'o7' })
      const reference = await harness.economy.market.priceReference({ listingId: product.listingId })
      expect(reference.samples).toBe(0)
      expect(reference.median).toBeNull()
      expect(reference.relatedExcluded).toBe(1)
    } finally {
      await harness.dispose()
    }
  })
})

describe('recovery', () => {
  it('parks an order whose license write failed and grants it without charging again', async () => {
    const harness = await boot()
    try {
      const author = party('author')
      const buyer = party('buyer')
      await credit(harness, author, 100)
      await credit(harness, buyer, 200)
      const product = await publishProduct(harness, { kind: 'tool', title: 'flaky', price: 50, key: 'p8' })
      const quote = await harness.economy.market.quote({ listingId: product.listingId, buyerController: buyer.controllerId })
      const original = harness.runtime.transaction.bind(harness.runtime)
      let calls = 0
      harness.runtime.transaction = async <T>(run: Parameters<typeof original<T>>[0]): Promise<T> => {
        calls += 1
        if (calls === 2) throw new Error('simulated license write failure')
        return await original(run)
      }
      const code = await errorCodeOf(harness.economy.market.buy({ quote, buyer, idempotencyKey: 'o8' }))
      expect(code).toBe('ECON_RECOVERY_REQUIRED')
      harness.runtime.transaction = original
      const parked = await harness.runtime.repos.orders.findOneBy({ idempotency_key: 'o8' })
      expect(parked?.status).toBe('recovery')
      expect(await balanceOf(harness, buyer)).toEqual({ available: 149, held: 0 })
      expect(await harness.economy.rights.list({ ownerId: buyer.personId })).toHaveLength(0)
      const recovered = await harness.economy.market.recover({ orderId: parked?.id as string })
      expect(recovered.status).toBe('granted')
      expect(await balanceOf(harness, buyer)).toEqual({ available: 149, held: 0 })
      expect(await harness.economy.rights.list({ ownerId: buyer.personId })).toHaveLength(1)
    } finally {
      await harness.dispose()
    }
  })

  it('refunds a granted order in full and revokes its license', async () => {
    const harness = await boot()
    try {
      const author = party('author')
      const buyer = party('buyer')
      await credit(harness, author, 100)
      await credit(harness, buyer, 200)
      const product = await publishProduct(harness, { kind: 'tool', title: 'refundable', price: 50, key: 'p9' })
      const { order } = await buy(harness, buyer, product, 'o9')
      const refunded = await harness.economy.market.refund({ orderId: order.id, actor: buyer, reason: 'defective' })
      expect(refunded.status).toBe('refunded')
      expect(await balanceOf(harness, buyer)).toEqual({ available: 200, held: 0 })
      expect(await balanceOf(harness, author)).toEqual({ available: 80, held: 0 })
      expect((await harness.economy.rights.list({ ownerId: buyer.personId }))[0]?.status).toBe('revoked')
    } finally {
      await harness.dispose()
    }
  })
})

/**
 * Quote a product without buying it.
 * @param harness - the harness.
 * @param who - the buyer.
 * @param product - the listing.
 * @returns the quote.
 */
async function buyUnused(harness: Harness, who: ReturnType<typeof party>, product: Product) {
  const quote = await harness.economy.market.quote({ listingId: product.listingId, buyerController: who.controllerId })
  return { quote }
}

/** Keep the version entity type referenced for readers of this spec. 保留版本实体类型引用。 */
export type { EconomyVersionEntity }
