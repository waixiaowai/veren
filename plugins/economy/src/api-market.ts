/**
 * The market, rights and mount API: quote, buy, refund, license, assemble.
 *
 * Buying, judging a license and turning it into a mounted capability are three
 * separate calls on purpose: the design keeps ownership and runtime ability
 * apart, and this surface makes that separation visible instead of hiding it
 * behind one "equip" button.
 *
 * 市场、权利与装配 API：报价、购买、退款、授权、装配。
 *
 * 购买、判断授权、把授权变成已装配能力刻意是三个独立调用：设计让所有权与运行时能力分开，
 * 本门面把这份分离显性化，而不是藏在一个「装备」按钮后面。
 *
 * @module @veren/economy/api-market
 */

import type { EconomyLicenseEntity, EconomyListingEntity, EconomyOrderEntity } from '@veren/economy-store'
import { priceReferenceOf, searchListings } from './catalog.ts'
import type { ListingQuery, PriceReference } from './catalog.ts'
import { quoteListing, purchase, recoverOrder, refundOrder } from './market.ts'
import type { Quote } from './market.ts'
import { assemble } from './mount.ts'
import type { MountPlan, MountResult } from './mount.ts'
import { consumeLicense, licensesOf, revokeLicense } from './rights.ts'
import type { EconomyRuntime } from './runtime.ts'

/** The market API surface. 市场 API 面。 */
export interface MarketApi {
  /** Search visible listings. 搜索可见目录。 */
  search(input: ListingQuery): Promise<readonly EconomyListingEntity[]>
  /** Quote one listing for one buyer controller. 为某个买方控制主体报价。 */
  quote(input: Parameters<typeof quoteListing>[1]): Promise<Quote>
  /** Buy one quoted listing. 购买一份报价。 */
  buy(input: Parameters<typeof purchase>[1]): Promise<EconomyOrderEntity>
  /** Finish a parked order without charging again. 在不再次收费的情况下完成待恢复订单。 */
  recover(input: { readonly orderId: string }): Promise<EconomyOrderEntity>
  /** Refund one granted order. 退款一笔已授权订单。 */
  refund(input: Parameters<typeof refundOrder>[1]): Promise<EconomyOrderEntity>
  /** The measured price reference of one listing. 一条目录的实测价格参考。 */
  priceReference(input: { readonly listingId: string }): Promise<PriceReference>
}

/** The rights API surface. 权利 API 面。 */
export interface RightsApi {
  /** Every license one owner holds. 一个所有者持有的全部授权。 */
  list(input: { readonly ownerId: string }): Promise<readonly EconomyLicenseEntity[]>
  /** Consume one use of a counted license. 消耗次数型授权的一次使用。 */
  consume(input: Parameters<typeof consumeLicense>[1]): Promise<EconomyLicenseEntity>
  /** Revoke one license. 撤销一份授权。 */
  revoke(input: Parameters<typeof revokeLicense>[1]): Promise<EconomyLicenseEntity>
}

/** The mount API surface. 装配 API 面。 */
export interface MountApi {
  /** Assemble one session's requested versions. 装配一个会话请求的版本。 */
  assemble(input: MountPlan): Promise<MountResult>
}

/**
 * Build the market API over one runtime.
 * @param runtime - the runtime.
 * @returns the API.
 */
export function marketApi(runtime: EconomyRuntime): MarketApi {
  return {
    search: async input => await searchListings(runtime, input),
    quote: async input => await quoteListing(runtime, input),
    buy: async input => await purchase(runtime, input),
    recover: async input => await recoverOrder(runtime, input.orderId),
    refund: async input => await refundOrder(runtime, input),
    priceReference: async input => await priceReferenceOf(runtime, input.listingId),
  }
}

/**
 * Build the rights API over one runtime.
 * @param runtime - the runtime.
 * @returns the API.
 */
export function rightsApi(runtime: EconomyRuntime): RightsApi {
  return {
    list: async input => await licensesOf(runtime, input.ownerId),
    consume: async input => await consumeLicense(runtime, input),
    revoke: async input => await revokeLicense(runtime, input),
  }
}

/**
 * Build the mount API over one runtime.
 * @param runtime - the runtime.
 * @returns the API.
 */
export function mountApi(runtime: EconomyRuntime): MountApi {
  return {
    assemble: async input => await assemble(runtime, input),
  }
}
