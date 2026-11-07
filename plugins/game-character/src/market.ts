/**
 * The player market: materials move out of the seller's stock into an open
 * listing, a buyer pays the seller through the wallet, and only then does the
 * buyer's stock grow. Cancelling returns the goods; a sold listing never sells
 * twice.
 *
 * 玩家市场：材料从卖家库存转入开放挂单，买家经钱包向卖家付款后才拿到货；取消挂单退还货物；
 * 已售挂单绝不会二次成交。
 *
 * @module @veren/game-character/market
 */

import { randomUUID } from 'node:crypto'
import type { DataSource } from '@veren/orm'
import { InventorySchema, ListingSchema, type ListingEntity } from './entities.ts'
import { KeyedLock } from './lock.ts'
import { SYSTEM_ACCOUNTS, type GameWallet } from './wallet.ts'

/** The market fee in basis points charged to the seller on each sale. 市场向卖家收取的手续费（基点）。 */
export const MARKET_FEE_BPS = 500

/** One listing's public shape. 一条挂单的公开形状。 */
export interface ListingRow {
  readonly id: string
  readonly seller: string
  readonly itemKey: string
  readonly quantity: number
  readonly priceVc: number
  /** The platform fee the seller pays on this listing's price. 卖家为该挂单价格支付的手续费。 */
  readonly feeVc: number
  readonly status: 'open' | 'sold' | 'cancelled'
  readonly buyer: string
}

/** The market over one data source and wallet. 建在一个数据源与钱包上的市场。 */
export class GameMarket {
  private readonly locks = new KeyedLock()

  /**
   * @param source - the data source carrying inventory and listing tables.
   * @param wallet - the wallet used for payment.
   * @param now - the clock, injectable for tests.
   * @param newId - the id factory, injectable for tests.
   */
  constructor(
    readonly source: DataSource,
    readonly wallet: GameWallet,
    readonly now: () => number = Date.now,
    readonly newId: (prefix: string) => string = prefix => `${prefix}_${randomUUID()}`,
  ) {}

  /** List one material from the seller's stock, removing it into the listing. 把卖家库存里的一种材料挂单，货物移出库存。 */
  async list(seller: string, itemKey: string, quantity: number, priceVc: number): Promise<ListingRow> {
    return await this.locks.run(`stock:${seller}:${itemKey}`, async () => await this.listLocked(seller, itemKey, quantity, priceVc))
  }

  /** The list sequence, which only runs while this seller/item stock is locked. 仅在卖家/物品库存被锁定时执行的挂单序列。 */
  private async listLocked(seller: string, itemKey: string, quantity: number, priceVc: number): Promise<ListingRow> {
    if (!Number.isSafeInteger(quantity) || quantity <= 0) throw new Error('quantity must be a positive integer')
    if (!Number.isSafeInteger(priceVc) || priceVc <= 0) throw new Error('price must be a positive integer')
    await this.adjust(seller, itemKey, -quantity)
    const now = this.now()
    const row: ListingEntity = {
      id: this.newId('listing'), seller, item_key: itemKey, quantity, price_vc: priceVc,
      status: 'open', buyer: '', create_time: now, update_time: now,
    }
    await this.source.manager.getRepository(ListingSchema).save(row)
    return toListing(row)
  }

  /** Read every listing, newest first, optionally only one seller's. 列出全部挂单，新单在前，可只列某个卖家。 */
  async listAll(seller?: string): Promise<readonly ListingRow[]> {
    const rows = await this.source.manager.getRepository(ListingSchema).find()
    return rows.map(toListing)
      .filter(row => seller === undefined || seller === '' || row.seller === seller)
      .sort((left, right) => right.id.localeCompare(left.id))
  }

  /** Buy one open listing, paying the seller and moving the goods, once per request. 购买开放挂单，付款并交货，按请求幂等。 */
  async buy(buyer: string, listingId: string, requestId: string): Promise<ListingRow> {
    return await this.locks.run(`listing:${listingId}`, async () => await this.buyLocked(buyer, listingId, requestId))
  }

  /** The buy sequence, which only runs while this listing is locked. 仅在挂单被锁定时执行的购买序列。 */
  private async buyLocked(buyer: string, listingId: string, requestId: string): Promise<ListingRow> {
    const row = await this.required(listingId)
    if (row.status === 'sold' && row.buyer === buyer) return toListing(row)
    if (row.status !== 'open') throw new Error(`listing ${listingId} is ${row.status}`)
    if (row.seller === buyer) throw new Error('a seller cannot buy their own listing')
    const price = Number(row.price_vc)
    if ((await this.wallet.balanceOf(buyer)).available < price) throw new Error('insufficient funds')
    const paid = await this.wallet.payOnce(
      buyer, row.seller, Number(row.price_vc) - feeOf(Number(row.price_vc)),
      `listing:${listingId}:buy:${requestId}:seller`, listingId,
    )
    if (paid.applied) {
      const fee = feeOf(Number(row.price_vc))
      if (fee > 0) {
        await this.wallet.payOnce(
          buyer, SYSTEM_ACCOUNTS.recycle, fee, `listing:${listingId}:buy:${requestId}:fee`, listingId,
        )
      }
      await this.adjust(buyer, row.item_key, Number(row.quantity))
      const next: ListingEntity = { ...row, status: 'sold', buyer, update_time: this.now() }
      await this.source.manager.getRepository(ListingSchema).save(next)
      return toListing(next)
    }
    return toListing(row)
  }

  /** Cancel one open listing, returning the goods to the seller. 取消开放挂单，把货物退回卖家。 */
  async cancel(seller: string, listingId: string): Promise<ListingRow> {
    const row = await this.required(listingId)
    if (row.status !== 'open') throw new Error(`listing ${listingId} is ${row.status}`)
    if (row.seller !== seller) throw new Error('only the seller cancels the listing')
    await this.adjust(seller, row.item_key, Number(row.quantity))
    const next: ListingEntity = { ...row, status: 'cancelled', update_time: this.now() }
    await this.source.manager.getRepository(ListingSchema).save(next)
    return toListing(next)
  }

  /** Read a listing or refuse. 读一条挂单或拒绝。 */
  private async required(listingId: string): Promise<ListingEntity> {
    const row = await this.source.manager.getRepository(ListingSchema).findOneBy({ id: listingId })
    if (row === undefined) throw new Error(`no listing ${listingId}`)
    return row
  }

  /** Add or remove inventory, refusing a negative result. 增减库存，拒绝负库存。 */
  private async adjust(personId: string, itemKey: string, delta: number): Promise<void> {
    const repo = this.source.manager.getRepository(InventorySchema)
    const existing = await repo.findOneBy({ person_id: personId, item_key: itemKey })
    const current = existing === undefined ? 0 : Number(existing.amount)
    const next = current + delta
    if (next < 0) throw new Error(`not enough ${itemKey} in stock`)
    await repo.save({ person_id: personId, item_key: itemKey, amount: next })
  }
}

/** Map one listing row onto the public shape. 把挂单行映射为公开形状。 */
function toListing(row: ListingEntity): ListingRow {
  const priceVc = Number(row.price_vc)
  return {
    id: row.id, seller: row.seller, itemKey: row.item_key, quantity: Number(row.quantity),
    priceVc, feeVc: feeOf(priceVc), status: row.status as ListingRow['status'], buyer: row.buyer,
  }
}

/** The platform fee for one price. 一个价格对应的平台手续费。 */
export function feeOf(priceVc: number): number {
  return Math.floor(priceVc * MARKET_FEE_BPS / 10_000)
}
