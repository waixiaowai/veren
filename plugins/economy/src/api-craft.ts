/**
 * The production API: submit work, pay review, advance, review, delist.
 *
 * The review run is deliberately four calls rather than one: create a draft, pay
 * the non-refundable fee, run your own tests, submit for review. An economy that
 * lets a single call both submit and publish has no place for the review fee to
 * defend against junk supply.
 *
 * 生产 API：提交作品、支付审核、推进、审核、下架。
 *
 * 审核流程刻意是四个调用而不是一个：建草稿、付不可退的费用、自己跑测试、提交审核。一个允许
 * 单次调用既提交又发布的经济体，没有位置让审核费去对抗垃圾供给。
 *
 * @module @veren/economy/api-craft
 */

import type { EconomyCraftEntity, EconomyListingEntity } from '@veren/economy-store'
import { advanceCraft, createCraft, delistListing, fundCraft, reviewCraft } from './craft.ts'
import type { CraftInput } from './craft.ts'
import type { EconomyRuntime } from './runtime.ts'

/** The production API surface. 生产 API 面。 */
export interface CraftApi {
  /** Create one draft production order. 创建一张草稿生产单。 */
  create(input: CraftInput): Promise<EconomyCraftEntity>
  /** List one author's orders, newest first. 列某个作者的生产单，最新在前。 */
  list(input: { readonly authorId: string }): Promise<readonly EconomyCraftEntity[]>
  /** Pay the non-refundable review fee. 支付不可退的审核费。 */
  fund(input: Parameters<typeof fundCraft>[1]): Promise<EconomyCraftEntity>
  /** Advance the author's own order to testing or review. 把作者的生产单推进到测试或审核。 */
  advance(input: Parameters<typeof advanceCraft>[1]): Promise<EconomyCraftEntity>
  /** Review one order as an independent reviewer. 独立审核一张生产单。 */
  review(input: Parameters<typeof reviewCraft>[1]): Promise<EconomyCraftEntity>
  /** Delist one listing. 下架一条目录。 */
  delist(input: Parameters<typeof delistListing>[1]): Promise<EconomyListingEntity>
}

/**
 * Build the production API over one runtime.
 * @param runtime - the runtime.
 * @returns the API.
 */
export function craftApi(runtime: EconomyRuntime): CraftApi {
  return {
    create: async input => await createCraft(runtime, input),
    list: async input => (await runtime.repos.crafts.findBy({ author_id: input.authorId }))
      .sort((left, right) => right.create_time - left.create_time),
    fund: async input => await fundCraft(runtime, input),
    advance: async input => await advanceCraft(runtime, input),
    review: async input => await reviewCraft(runtime, input),
    delist: async input => await delistListing(runtime, input),
  }
}
