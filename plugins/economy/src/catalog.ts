/**
 * Catalog: discovery and the honest price reference.
 *
 * Search answers what a buyer can actually use — visible listings, filtered by
 * asset kind and text. The price reference excludes related trades, because a
 * controller buying from itself must never be able to set the market's idea of a
 * fair price; that exclusion is measured, not assumed.
 *
 * 目录：发现与诚实的价格参考。
 *
 * 搜索回答买方真正能用什么——可见条目，按资产种类与文本筛选。价格参考排除关联交易，因为一个
 * 控制主体向自己购买绝不应该能决定市场对公允价的看法；排除是**被测量**的，不是假设的。
 *
 * @module @veren/economy/catalog
 */

import { economyError } from '@veren/economy-domain'
import type { EconomyListingEntity } from '@veren/economy-store'
import type { EconomyRuntime } from './runtime.ts'

/** One search request. 一次搜索请求。 */
export interface ListingQuery {
  readonly kind?: 'tool' | 'skill' | undefined
  readonly text?: string | undefined
}

/**
 * Find visible listings by kind and text.
 * @param runtime - the runtime.
 * @param query - the filter.
 * @returns matching listings.
 */
export async function searchListings(runtime: EconomyRuntime, query: ListingQuery): Promise<readonly EconomyListingEntity[]> {
  const rows = await runtime.repos.listings.findBy({ status: 'visible' })
  const text = query.text?.trim().toLowerCase()
  return rows.filter(row => {
    if (query.kind !== undefined && row.kind !== query.kind) return false
    if (text === undefined || text === '') return true
    return row.title.toLowerCase().includes(text) || row.summary.toLowerCase().includes(text)
  })
}

/** The measured price reference of one listing. 一条目录条目的实测价格参考。 */
export interface PriceReference {
  /** How many unrelated granted orders the median is computed over. 中位数所依据的无关成交数。 */
  readonly samples: number
  /** The median price of unrelated granted orders, or null with no sample. 无关成交的价格中位数；无样本时为 null。 */
  readonly median: number | null
  /** How many related orders were excluded. 被排除的关联成交数。 */
  readonly relatedExcluded: number
}

/**
 * Compute one listing's price reference from granted, unrelated orders only.
 * @param runtime - the runtime.
 * @param listingId - the listing.
 * @returns the reference.
 */
export async function priceReferenceOf(runtime: EconomyRuntime, listingId: string): Promise<PriceReference> {
  const listing = await runtime.repos.listings.findOneBy({ id: listingId })
  if (listing === undefined) throw economyError('notFound', `no listing ${listingId}`, {})
  const orders = await runtime.repos.orders.findBy({ listing_id: listingId })
  const granted = orders.filter(order => order.status === 'granted')
  const unrelated = granted.filter(order => order.buyer_controller !== listing.author_controller)
  const prices = unrelated.map(order => order.price).sort((left, right) => left - right)
  return {
    samples: prices.length,
    median: medianOf(prices),
    relatedExcluded: granted.length - prices.length,
  }
}

/**
 * The median of a sorted list, or null when empty.
 * @param sorted - ascending prices.
 * @returns the median.
 */
function medianOf(sorted: readonly number[]): number | null {
  if (sorted.length === 0) return null
  const middle = Math.floor(sorted.length / 2)
  if (sorted.length % 2 === 1) return sorted[middle] as number
  return Math.round(((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2)
}
